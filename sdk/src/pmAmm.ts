// pm-AMM market decoding, pricing and the swap/claim instructions Strike users send.
// Layout and math follow sparkfun-labs/pm-amm (state.rs, pm_math.rs); see idls/pm_amm.json.
import { ComputeBudgetProgram, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { PM_AMM_DAO, PM_AMM_PROGRAM_ID } from "./constants.js";
import { ata, treasuryPda } from "./pdas.js";

export interface PmMarket {
  authority: PublicKey;
  marketId: bigint;
  collateralMint: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  vault: PublicKey;
  startTs: number;
  endTs: number;
  /** I80F48 values as floats. */
  lZero: number;
  reserveYes: number;
  reserveNo: number;
  lastAccrualTs: number;
  resolved: boolean;
  /** 0 unresolved, 1 YES (Strike UP), 2 NO (Strike DOWN). */
  winningSide: number;
}

const i80f48 = (v: bigint) => Number(v >> 48n) + Number(v & ((1n << 48n) - 1n)) / 2 ** 48;

export function decodePmMarket(data: Uint8Array): PmMarket {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (o: number) => new PublicKey(data.subarray(o, o + 32));
  const u128 = (o: number) => view.getBigUint64(o, true) | (view.getBigUint64(o + 8, true) << 64n);
  const i64 = (o: number) => Number(view.getBigInt64(o, true));
  return {
    authority: key(8),
    marketId: view.getBigUint64(40, true),
    collateralMint: key(48),
    yesMint: key(80),
    noMint: key(112),
    vault: key(144),
    startTs: i64(176),
    endTs: i64(184),
    lZero: i80f48(u128(192)),
    reserveYes: i80f48(u128(208)),
    reserveNo: i80f48(u128(224)),
    lastAccrualTs: i64(240),
    resolved: data[312] === 1,
    winningSide: data[313],
  };
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26, as the pm-AMM SDK uses). */
export function normalCdf(z: number): number {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const erf =
    1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return 0.5 * (1 + Math.sign(z) * erf);
}

/**
 * Probability of UP (the YES price) implied by the pool: P = Φ((y − x) / L_eff),
 * L_eff = L_0·√(end − last_accrual). Reserves are stored as of the last accrual.
 */
export function upProbability(m: PmMarket): number {
  if (m.resolved) return m.winningSide === 1 ? 1 : 0;
  const remaining = m.endTs - m.lastAccrualTs;
  if (remaining <= 0 || m.lZero <= 0) return 0.5;
  return normalCdf((m.reserveNo - m.reserveYes) / (m.lZero * Math.sqrt(remaining)));
}

const SWAP = Uint8Array.from([248, 198, 158, 145, 225, 117, 135, 200]);
const CLAIM_WINNINGS = Uint8Array.from([161, 215, 24, 59, 14, 236, 242, 221]);
const DIRECTION = { UsdcToYes: 0, UsdcToNo: 1, YesToUsdc: 2, NoToUsdc: 3 } as const;
export type Direction = keyof typeof DIRECTION;

function u64le(n: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}

export interface MarketKeys {
  market: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  vault: PublicKey;
  collateralMint: PublicKey;
}

/** A pm-AMM swap measured 461K CU on devnet; the default 200K per instruction is not enough. */
export const SWAP_COMPUTE_UNITS = 600_000;

/**
 * Buys or sells UP/DOWN. Creates the user's UP/DOWN accounts if needed and always passes the
 * treasury as `creator_usdc`, so Strike collects its half of the 2% fee.
 */
export function swapIxs(
  user: PublicKey,
  m: MarketKeys,
  direction: Direction,
  amountIn: bigint,
  minOutput: bigint,
  strikeProgramId?: PublicKey,
): TransactionInstruction[] {
  const keys = [
    { pubkey: user, isSigner: true, isWritable: true },
    { pubkey: m.market, isSigner: false, isWritable: true },
    { pubkey: m.collateralMint, isSigner: false, isWritable: false },
    { pubkey: m.yesMint, isSigner: false, isWritable: true },
    { pubkey: m.noMint, isSigner: false, isWritable: true },
    { pubkey: m.vault, isSigner: false, isWritable: true },
    { pubkey: ata(user, m.collateralMint), isSigner: false, isWritable: true },
    { pubkey: ata(user, m.yesMint), isSigner: false, isWritable: true },
    { pubkey: ata(user, m.noMint), isSigner: false, isWritable: true },
    { pubkey: ata(PM_AMM_DAO, m.collateralMint), isSigner: false, isWritable: true },
    { pubkey: ata(treasuryPda(strikeProgramId), m.collateralMint), isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  const data = new Uint8Array(8 + 1 + 16);
  data.set(SWAP, 0);
  data[8] = DIRECTION[direction];
  data.set(u64le(amountIn), 9);
  data.set(u64le(minOutput), 17);
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: SWAP_COMPUTE_UNITS }),
    createAssociatedTokenAccountIdempotentInstruction(user, ata(user, m.yesMint), user, m.yesMint),
    createAssociatedTokenAccountIdempotentInstruction(user, ata(user, m.noMint), user, m.noMint),
    new TransactionInstruction({ programId: PM_AMM_PROGRAM_ID, keys, data: Buffer.from(data) }),
  ];
}

/** Redeems every winning token 1:1 for USDC and burns the losing side. */
export function claimIx(user: PublicKey, m: MarketKeys): TransactionInstruction {
  const keys = [
    { pubkey: user, isSigner: true, isWritable: true },
    { pubkey: m.market, isSigner: false, isWritable: false },
    { pubkey: m.collateralMint, isSigner: false, isWritable: false },
    { pubkey: m.yesMint, isSigner: false, isWritable: true },
    { pubkey: m.noMint, isSigner: false, isWritable: true },
    { pubkey: m.vault, isSigner: false, isWritable: true },
    { pubkey: ata(user, m.yesMint), isSigner: false, isWritable: true },
    { pubkey: ata(user, m.noMint), isSigner: false, isWritable: true },
    { pubkey: ata(user, m.collateralMint), isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  const data = new Uint8Array(16);
  data.set(CLAIM_WINNINGS, 0);
  return new TransactionInstruction({ programId: PM_AMM_PROGRAM_ID, keys, data: Buffer.from(data) });
}
