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
import { DEFAULT_ROUND_SECS, METAPLEX_PROGRAM_ID, PM_AMM_PROGRAM_ID, SHORT_ROUND_SECS, STRIKE_PROGRAM_ID } from "./constants.js";
import { marketIdFor } from "./marketId.js";
import { assetPda, ata, configPda, pmAccounts, roundPda, shortSeriesPda, treasuryPda, volSeriesPda } from "./pdas.js";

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
      })
      .instruction();
    return [
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryYes, this.treasury, pm.yesMint),
      createAssociatedTokenAccountIdempotentInstruction(payer, treasuryNo, this.treasury, pm.noMint),
      recycle,
    ] as TransactionInstruction[];
  }
}
