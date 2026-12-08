import * as anchorNs from "@anchor-lang/core";
import type { Program as ProgramT } from "@anchor-lang/core";
import {
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
} from "@solana/spl-token";
import idl from "./idl/strike.json" with { type: "json" };
import type { Strike } from "./idl/strike.js";
import { encodeSymbol } from "./bytes.js";
import { DEFAULT_ROUND_SECS, METAPLEX_PROGRAM_ID, OUTCOME, PM_AMM_DAO, PM_AMM_PROGRAM_ID, SHORT_ROUND_SECS, STRIKE_PROGRAM_ID } from "./constants.js";
import { levelMarketIdFor, marketIdFor } from "./marketId.js";
import { assetPda, ata, configPda, levelRoundPda, parlayAuthPda, parlayPda, pmAccounts, roundPda, shareMintPda, shortSeriesPda, treasuryPda, vaultPda, volSeriesPda } from "./pdas.js";

// Node loads Anchor's CJS build (exports under `default`); bundlers load its ESM build (named only).
const anchor = (Reflect.get(anchorNs, "default") ?? anchorNs) as typeof anchorNs;
const { AnchorProvider, BN, Program } = anchor;

export interface WalletLike {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

/** Read-only wallet for fetching accounts without a signer. */
export function readOnlyWallet(): WalletLike {
  return {
    publicKey: Keypair.generate().publicKey,
    signTransaction: () => Promise.reject(new Error("read-only wallet")),
    signAllTransactions: () => Promise.reject(new Error("read-only wallet")),
  };
}

export type ConfigAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["config"]["fetch"]>>;
export type AssetAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["asset"]["fetch"]>>;
export type RoundAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["round"]["fetch"]>>;
export type LevelRoundAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["levelRound"]["fetch"]>>;
export type VaultAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["vault"]["fetch"]>>;
export type ParlayAccount = Awaited<ReturnType<ProgramT<Strike>["account"]["parlay"]["fetch"]>>;
export interface ParlayLeg {
  feedId: Uint8Array;
  side: "up" | "down";
}

export class StrikeClient {
  readonly program: ProgramT<Strike>;
  readonly programId: PublicKey;
  readonly config: PublicKey;
  readonly treasury: PublicKey;

  constructor(
    readonly connection: Connection,
    wallet: WalletLike = readOnlyWallet(),
    programId: PublicKey = STRIKE_PROGRAM_ID,
  ) {
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    this.program = new Program<Strike>({ ...(idl as Strike), address: programId.toBase58() }, provider);
    this.programId = programId;
    this.config = configPda(programId);
    this.treasury = treasuryPda(programId);
  }

  fetchConfig(): Promise<ConfigAccount | null> {
    return this.program.account.config.fetchNullable(this.config);
  }

  async fetchAssets(): Promise<{ publicKey: PublicKey; account: AssetAccount }[]> {
    return this.program.account.asset.all();
  }

  async fetchRounds(): Promise<{ publicKey: PublicKey; account: RoundAccount }[]> {
    return this.program.account.round.all();
  }

  fetchRound(feedId: Uint8Array, t0: number, roundSecs = DEFAULT_ROUND_SECS, kind = 0): Promise<RoundAccount | null> {
    return this.program.account.round.fetchNullable(roundPda(feedId, t0, this.programId, roundSecs, kind));
  }

  /** Feed ids (hex) of the assets that run hourly volatility rounds. */
  async fetchVolFeeds(): Promise<string[]> {
    const all = await this.program.account.volSeries.all();
    return all.map((s) => Buffer.from(s.account.feedId).toString("hex"));
  }

  async enableVolRoundsIx(admin: PublicKey, feedId: Uint8Array) {
    return this.program.methods
      .enableVolRounds()
      .accountsStrict({
        admin,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        volSeries: volSeriesPda(feedId, this.programId),
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  async disableVolRoundsIx(admin: PublicKey, feedId: Uint8Array) {
    return this.program.methods
      .disableVolRounds()
      .accountsStrict({ admin, config: this.config, volSeries: volSeriesPda(feedId, this.programId) })
      .instruction();
  }

  /** Feed ids (hex) of the assets that run 15-minute rounds. */
  async fetchShortFeeds(): Promise<string[]> {
    const all = await this.program.account.shortSeries.all();
    return all.map((s) => Buffer.from(s.account.feedId).toString("hex"));
  }

  async enableShortRoundsIx(admin: PublicKey, feedId: Uint8Array) {
    return this.program.methods
      .enableShortRounds()
      .accountsStrict({
        admin,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        shortSeries: shortSeriesPda(feedId, this.programId),
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  async disableShortRoundsIx(admin: PublicKey, feedId: Uint8Array) {
    return this.program.methods
      .disableShortRounds()
      .accountsStrict({ admin, config: this.config, shortSeries: shortSeriesPda(feedId, this.programId) })
      .instruction();
  }

  async initializeConfigIx(admin: PublicKey, collateralMint: PublicKey, seedUsdc: bigint, roundSecs: number) {
    return this.program.methods
      .initializeConfig(new BN(seedUsdc.toString()), new BN(roundSecs))
      .accountsStrict({
        admin,
        config: this.config,
        collateralMint,
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  async addAssetIx(admin: PublicKey, feedId: Uint8Array, symbol: string) {
    return this.program.methods
      .addAsset(Array.from(feedId), encodeSymbol(symbol))
      .accountsStrict({
        admin,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  async setAssetActiveIx(admin: PublicKey, feedId: Uint8Array, active: boolean) {
    return this.program.methods
      .setAssetActive(active)
      .accountsStrict({ admin, config: this.config, asset: assetPda(feedId, this.programId) })
      .instruction();
  }

  /** Admin only: moves treasury USDC to `destination` (a token account of the collateral mint). */
  async withdrawTreasuryIx(admin: PublicKey, collateralMint: PublicKey, destination: PublicKey, amount: bigint) {
    return this.program.methods
      .withdrawTreasury(new BN(amount.toString()))
      .accountsStrict({
        admin,
        config: this.config,
        collateralMint,
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        destination,
        tokenProgram: TOKEN_PROGRAM_ID,
        vault: vaultPda(this.programId),
      })
      .instruction();
  }

  /** `salt` picks the pm-AMM market id; retry with another one if that id is already taken. */
  /** With `spotUpdate` (a fresh update of the same feed) the pool opens at the fair price instead of 50%. */
  async openRoundIx(
    payer: PublicKey,
    feedId: Uint8Array,
    t0: number,
    priceUpdate: PublicKey,
    collateralMint: PublicKey,
    salt: bigint,
    spotUpdate: PublicKey | null = null,
    roundSecs = DEFAULT_ROUND_SECS,
    kind = 0,
  ) {
    const pm = pmAccounts(marketIdFor(feedId, t0, salt), this.programId);
    return this.program.methods
      .openRound(new BN(t0), new BN(salt.toString()), new BN(roundSecs), kind)
      .accountsStrict({
        payer,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        round: roundPda(feedId, t0, this.programId, roundSecs, kind),
        priceUpdate,
        shortSeries: roundSecs === SHORT_ROUND_SECS ? shortSeriesPda(feedId, this.programId) : null,
        spotUpdate,
        volSeries: kind === 1 ? volSeriesPda(feedId, this.programId) : null,
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        collateralMint,
        pmMarket: pm.market,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        yesMetadata: pm.yesMetadata,
        noMetadata: pm.noMetadata,
        lpPosition: pm.lpPosition,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenMetadataProgram: METAPLEX_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        rent: SYSVAR_RENT_PUBKEY,
        vault: vaultPda(this.programId),
      })
      .instruction();
  }

  /** The pm-AMM accounts of an existing round, from the market id stored in it. */
  private async pmOfRound(feedId: Uint8Array, t0: number, roundSecs: number, kind: number) {
    const round = await this.fetchRound(feedId, t0, roundSecs, kind);
    if (!round) throw new Error(`No round at ${t0}`);
    return pmAccounts(BigInt(round.marketId.toString()), this.programId);
  }

  async settleRoundIx(feedId: Uint8Array, t0: number, priceUpdate: PublicKey, roundSecs = DEFAULT_ROUND_SECS, kind = 0) {
    const pm = await this.pmOfRound(feedId, t0, roundSecs, kind);
    return this.program.methods
      .settleRound(kind)
      .accountsStrict({
        config: this.config,
        round: roundPda(feedId, t0, this.programId, roundSecs, kind),
        priceUpdate,
        treasury: this.treasury,
        pmMarket: pm.market,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
  }

  /** Creates the treasury's YES/NO accounts if needed, then recycles. */
  async recycleRoundIxs(
    payer: PublicKey,
    feedId: Uint8Array,
    t0: number,
    collateralMint: PublicKey,
    roundSecs = DEFAULT_ROUND_SECS,
    kind = 0,
  ) {
    const pm = await this.pmOfRound(feedId, t0, roundSecs, kind);
    const treasuryYes = ata(this.treasury, pm.yesMint);
    const treasuryNo = ata(this.treasury, pm.noMint);
    const recycle = await this.program.methods
      .recycleRound(kind)
      .accountsStrict({
        config: this.config,
        round: roundPda(feedId, t0, this.programId, roundSecs, kind),
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        treasuryYes,
        treasuryNo,
        pmMarket: pm.market,
        collateralMint,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        lpPosition: pm.lpPosition,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        vault: vaultPda(this.programId),
      })
      .instruction();
    return [
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryYes, this.treasury, pm.yesMint),
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryNo, this.treasury, pm.noMint),
      recycle,
    ] as TransactionInstruction[];
  }

  // ---------- level rounds ----------

  fetchLevelRounds(): Promise<{ publicKey: PublicKey; account: LevelRoundAccount }[]> {
    return this.program.account.levelRound.all();
  }

  fetchLevelRound(feedId: Uint8Array, endTs: number, offsetBps: number): Promise<LevelRoundAccount | null> {
    return this.program.account.levelRound.fetchNullable(levelRoundPda(feedId, endTs, offsetBps, this.programId));
  }

  /**
   * Anyone can open a level round: will the price close above spot * (1 + offset) at `endTs`?
   * `spotUpdate` is a fully verified Pyth update of the feed no older than 30 s. Check the level with
   * `levelRoundProblem` first; retry with another `salt` if its market id is taken.
   */
  async openLevelRoundIx(
    payer: PublicKey,
    feedId: Uint8Array,
    endTs: number,
    offsetBps: number,
    spotUpdate: PublicKey,
    collateralMint: PublicKey,
    salt: bigint,
  ) {
    const pm = pmAccounts(levelMarketIdFor(feedId, endTs, offsetBps, salt), this.programId);
    return this.program.methods
      .openLevelRound(new BN(endTs), offsetBps, new BN(salt.toString()))
      .accountsStrict({
        payer,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        levelRound: levelRoundPda(feedId, endTs, offsetBps, this.programId),
        spotUpdate,
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        collateralMint,
        pmMarket: pm.market,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        yesMetadata: pm.yesMetadata,
        noMetadata: pm.noMetadata,
        lpPosition: pm.lpPosition,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenMetadataProgram: METAPLEX_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        rent: SYSVAR_RENT_PUBKEY,
        vault: vaultPda(this.programId),
      })
      .instruction();
  }

  private async pmOfLevel(feedId: Uint8Array, endTs: number, offsetBps: number) {
    const round = await this.fetchLevelRound(feedId, endTs, offsetBps);
    if (!round) throw new Error(`No level round at ${endTs} ${offsetBps}`);
    return pmAccounts(BigInt(round.marketId.toString()), this.programId);
  }

  async settleLevelRoundIx(feedId: Uint8Array, endTs: number, offsetBps: number, priceUpdate: PublicKey) {
    const pm = await this.pmOfLevel(feedId, endTs, offsetBps);
    return this.program.methods
      .settleLevelRound()
      .accountsStrict({
        config: this.config,
        levelRound: levelRoundPda(feedId, endTs, offsetBps, this.programId),
        priceUpdate,
        treasury: this.treasury,
        pmMarket: pm.market,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
  }

  async recycleLevelRoundIxs(payer: PublicKey, feedId: Uint8Array, endTs: number, offsetBps: number, collateralMint: PublicKey) {
    const pm = await this.pmOfLevel(feedId, endTs, offsetBps);
    const treasuryYes = ata(this.treasury, pm.yesMint);
    const treasuryNo = ata(this.treasury, pm.noMint);
    const recycle = await this.program.methods
      .recycleLevelRound()
      .accountsStrict({
        config: this.config,
        levelRound: levelRoundPda(feedId, endTs, offsetBps, this.programId),
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        treasuryYes,
        treasuryNo,
        pmMarket: pm.market,
        collateralMint,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        lpPosition: pm.lpPosition,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        vault: vaultPda(this.programId),
      })
      .instruction();
    return [
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryYes, this.treasury, pm.yesMint),
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryNo, this.treasury, pm.noMint),
      recycle,
    ] as TransactionInstruction[];
  }

  // ---------- house vault ----------

  fetchVault(): Promise<VaultAccount | null> {
    return this.program.account.vault.fetchNullable(vaultPda(this.programId));
  }

  /** Admin, once: opens the vault and gives the admin a share per raw USDC in the treasury. */
  async initVaultIx(admin: PublicKey, collateralMint: PublicKey) {
    const shareMint = shareMintPda(this.programId);
    return this.program.methods
      .initVault()
      .accountsStrict({
        admin,
        config: this.config,
        vault: vaultPda(this.programId),
        shareMint,
        treasury: this.treasury,
        treasuryUsdc: ata(this.treasury, collateralMint),
        collateralMint,
        adminShares: ata(admin, shareMint),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  /** Deposit `amount` raw USDC for shares, or (deposit = false) burn `amount` shares for USDC. */
  async vaultIxs(user: PublicKey, collateralMint: PublicKey, amount: bigint, deposit: boolean) {
    const shareMint = shareMintPda(this.programId);
    const userShares = ata(user, shareMint);
    const accounts = {
      user,
      config: this.config,
      vault: vaultPda(this.programId),
      shareMint,
      treasury: this.treasury,
      treasuryUsdc: ata(this.treasury, collateralMint),
      collateralMint,
      userUsdc: ata(user, collateralMint),
      userShares,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
    const bn = new BN(amount.toString());
    const ix = await (deposit ? this.program.methods.vaultDeposit(bn) : this.program.methods.vaultWithdraw(bn))
      .accountsStrict(accounts)
      .instruction();
    return [createAssociatedTokenAccountIdempotentInstruction(user, userShares, user, shareMint), ix] as TransactionInstruction[];
  }

  // ---------- parlays ----------

  fetchParlays(owner?: PublicKey): Promise<{ publicKey: PublicKey; account: ParlayAccount }[]> {
    return this.program.account.parlay.all(owner ? [{ memcmp: { offset: 8, bytes: owner.toBase58() } }] : []);
  }

  /** Buys the first leg in the hourly round at `t0`; `minOut` should come from a simulated quote. */
  async createParlayIx(owner: PublicKey, nonce: bigint, legs: ParlayLeg[], t0: number, stake: bigint, minOut: bigint, collateralMint: PublicKey) {
    const parlay = parlayPda(owner, nonce, this.programId);
    const auth = parlayAuthPda(parlay, this.programId);
    const round = await this.fetchRound(legs[0].feedId, t0);
    if (!round) throw new Error(`No round at ${t0}`);
    const pm = pmAccounts(BigInt(round.marketId.toString()), this.programId);
    return this.program.methods
      .createParlay(
        new BN(nonce.toString()),
        legs.map((l) => Array.from(l.feedId)),
        Buffer.from(legs.map((l) => (l.side === "up" ? OUTCOME.up : OUTCOME.down))),
        new BN(t0),
        new BN(stake.toString()),
        new BN(minOut.toString()),
      )
      .accountsStrict({
        owner,
        config: this.config,
        parlay,
        auth,
        round: roundPda(legs[0].feedId, t0, this.programId),
        ownerUsdc: ata(owner, collateralMint),
        authUsdc: ata(auth, collateralMint),
        authYes: ata(auth, pm.yesMint),
        authNo: ata(auth, pm.noMint),
        pmMarket: pm.market,
        collateralMint,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        daoUsdc: ata(PM_AMM_DAO, collateralMint),
        treasuryUsdc: ata(this.treasury, collateralMint),
        treasury: this.treasury,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  /**
   * Permissionless. Claims the held leg and buys the next one, or ends the parlay. Creates the
   * parlay's accounts for the next round's mints first, paid by `payer`.
   */
  async advanceParlayIxs(payer: PublicKey, parlay: PublicKey, p: ParlayAccount, collateralMint: PublicKey) {
    const auth = parlayAuthPda(parlay, this.programId);
    const t0 = p.t0.toNumber();
    const feed = Uint8Array.from(p.feeds[p.leg]);
    const round = await this.fetchRound(feed, t0);
    if (!round) throw new Error(`No round at ${t0}`);
    const pm = pmAccounts(BigInt(round.marketId.toString()), this.programId);

    // The next leg's accounts. Unused when this is the last leg or the next round never opened, but
    // the instruction still takes them as writable, so fill with fresh addresses.
    const filler = () => Keypair.generate().publicKey;
    const config = (await this.fetchConfig())!;
    const nextT0 = t0 + config.roundSecs.toNumber();
    const last = p.leg + 1 >= p.legs;
    const nextFeed = last ? feed : Uint8Array.from(p.feeds[p.leg + 1]);
    const nextRoundKey = last ? filler() : roundPda(nextFeed, nextT0, this.programId);
    const nextRound = last ? null : await this.fetchRound(nextFeed, nextT0);
    const next = nextRound ? pmAccounts(BigInt(nextRound.marketId.toString()), this.programId) : null;
    const pre: TransactionInstruction[] = next
      ? [
          createAssociatedTokenAccountIdempotentInstruction(payer, ata(auth, next.yesMint), auth, next.yesMint),
          createAssociatedTokenAccountIdempotentInstruction(payer, ata(auth, next.noMint), auth, next.noMint),
        ]
      : [];

    const ix = await this.program.methods
      .advanceParlay()
      .accountsStrict({
        config: this.config,
        parlay,
        auth,
        round: roundPda(feed, t0, this.programId),
        authUsdc: ata(auth, collateralMint),
        authYes: ata(auth, pm.yesMint),
        authNo: ata(auth, pm.noMint),
        pmMarket: pm.market,
        collateralMint,
        yesMint: pm.yesMint,
        noMint: pm.noMint,
        pmVault: pm.vault,
        nextRound: nextRoundKey,
        nextMarket: next?.market ?? filler(),
        nextYesMint: next?.yesMint ?? filler(),
        nextNoMint: next?.noMint ?? filler(),
        nextVault: next?.vault ?? filler(),
        nextAuthYes: next ? ata(auth, next.yesMint) : filler(),
        nextAuthNo: next ? ata(auth, next.noMint) : filler(),
        daoUsdc: ata(PM_AMM_DAO, collateralMint),
        treasuryUsdc: ata(this.treasury, collateralMint),
        treasury: this.treasury,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    return [...pre, ix];
  }

  /** Owner only, once the parlay has ended. */
  async withdrawParlayIx(owner: PublicKey, parlay: PublicKey, collateralMint: PublicKey) {
    const auth = parlayAuthPda(parlay, this.programId);
    return this.program.methods
      .withdrawParlay()
      .accountsStrict({
        owner,
        config: this.config,
        parlay,
        auth,
        authUsdc: ata(auth, collateralMint),
        ownerUsdc: ata(owner, collateralMint),
        collateralMint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  }
}
