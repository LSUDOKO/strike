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
import { METAPLEX_PROGRAM_ID, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID } from "./constants.js";
import { marketIdFor } from "./marketId.js";
import { assetPda, ata, configPda, pmAccounts, roundPda, treasuryPda } from "./pdas.js";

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

  fetchRound(feedId: Uint8Array, t0: number): Promise<RoundAccount | null> {
    return this.program.account.round.fetchNullable(roundPda(feedId, t0, this.programId));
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
  ) {
    const pm = pmAccounts(marketIdFor(feedId, t0, salt), this.programId);
    return this.program.methods
      .openRound(new BN(t0), new BN(salt.toString()))
      .accountsStrict({
        payer,
        config: this.config,
        asset: assetPda(feedId, this.programId),
        round: roundPda(feedId, t0, this.programId),
        priceUpdate,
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
      })
      .instruction();
  }

  /** The pm-AMM accounts of an existing round, from the market id stored in it. */
  private async pmOfRound(feedId: Uint8Array, t0: number) {
    const round = await this.fetchRound(feedId, t0);
    if (!round) throw new Error(`No round at ${t0}`);
    return pmAccounts(BigInt(round.marketId.toString()), this.programId);
  }

  async settleRoundIx(feedId: Uint8Array, t0: number, priceUpdate: PublicKey) {
    const pm = await this.pmOfRound(feedId, t0);
    return this.program.methods
      .settleRound()
      .accountsStrict({
        config: this.config,
        round: roundPda(feedId, t0, this.programId),
        priceUpdate,
        treasury: this.treasury,
        pmMarket: pm.market,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
  }

  /** Creates the treasury's YES/NO accounts if needed, then recycles. */
  async recycleRoundIxs(payer: PublicKey, feedId: Uint8Array, t0: number, collateralMint: PublicKey) {
    const pm = await this.pmOfRound(feedId, t0);
    const treasuryYes = ata(this.treasury, pm.yesMint);
    const treasuryNo = ata(this.treasury, pm.noMint);
    const recycle = await this.program.methods
      .recycleRound()
      .accountsStrict({
        config: this.config,
        round: roundPda(feedId, t0, this.programId),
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
