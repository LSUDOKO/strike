import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { claimIx, decodePmMarket, normalCdf, swapIxs, upProbability } from "../src/pmAmm.js";
import { PM_AMM_DAO } from "../src/constants.js";
import { ata, treasuryPda } from "../src/pdas.js";

const fx = (n: number) => BigInt(Math.round(n * 2 ** 48));

function marketBytes(o: { lZero: number; ry: number; rn: number; start: number; end: number; accrual: number; resolved?: boolean; side?: number }) {
  const b = new Uint8Array(420);
  const v = new DataView(b.buffer);
  const u128 = (off: number, x: bigint) => {
    v.setBigUint64(off, x & ((1n << 64n) - 1n), true);
    v.setBigUint64(off + 8, x >> 64n, true);
  };
  v.setBigUint64(40, 42n, true);
  v.setBigInt64(176, BigInt(o.start), true);
  v.setBigInt64(184, BigInt(o.end), true);
  u128(192, fx(o.lZero));
  u128(208, fx(o.ry));
  u128(224, fx(o.rn));
  v.setBigInt64(240, BigInt(o.accrual), true);
  b[312] = o.resolved ? 1 : 0;
  b[313] = o.side ?? 0;
  return b;
}

describe("pm-AMM market", () => {
  it("decodes the account layout", () => {
    const m = decodePmMarket(marketBytes({ lZero: 1.5, ry: 100.25, rn: 80, start: 10, end: 3610, accrual: 600 }));
    expect(m.marketId).toBe(42n);
    expect([m.startTs, m.endTs, m.lastAccrualTs]).toEqual([10, 3610, 600]);
    expect(m.lZero).toBeCloseTo(1.5, 10);
    expect(m.reserveYes).toBeCloseTo(100.25, 10);
  });

  it("prices equal reserves at 50%", () => {
    expect(upProbability(decodePmMarket(marketBytes({ lZero: 2, ry: 50, rn: 50, start: 0, end: 3600, accrual: 0 })))).toBeCloseTo(0.5, 6);
  });

  it("prices UP above 50% when the YES reserve is smaller", () => {
    // (y - x) / (L0 * sqrt(T - t)) = 60 / (1 * 60) = 1  =>  Φ(1) ≈ 0.8413
    const m = decodePmMarket(marketBytes({ lZero: 1, ry: 40, rn: 100, start: 0, end: 3600, accrual: 0 }));
    expect(upProbability(m)).toBeCloseTo(0.8413, 3);
  });

  it("reports the outcome once resolved", () => {
    const m = decodePmMarket(marketBytes({ lZero: 1, ry: 40, rn: 100, start: 0, end: 3600, accrual: 0, resolved: true, side: 2 }));
    expect(upProbability(m)).toBe(0);
  });

  it("normal CDF is symmetric", () => {
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96) + normalCdf(1.96)).toBeCloseTo(1, 6);
  });
});

describe("pm-AMM instructions", () => {
  const user = Keypair.generate().publicKey;
  const k = () => Keypair.generate().publicKey;
  const m = { market: k(), yesMint: k(), noMint: k(), vault: k(), collateralMint: k() };

  it("swap pays the fee share to the treasury and the DAO", () => {
    const ixs = swapIxs(user, m, "UsdcToNo", 5_000_000n, 1n);
    expect(ixs).toHaveLength(4);
    const swap = ixs[3];
    expect(swap.data.subarray(8)).toEqual(Buffer.from([1, 0x40, 0x4b, 0x4c, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
    expect(swap.keys[9].pubkey.equals(ata(PM_AMM_DAO, m.collateralMint))).toBe(true);
    expect(swap.keys[10].pubkey.equals(ata(treasuryPda(), m.collateralMint))).toBe(true);
    expect(swap.keys[0].isSigner).toBe(true);
  });

  it("claim sends the user's three token accounts", () => {
    const ix = claimIx(user, m);
    expect(ix.keys.map((x) => x.pubkey.toBase58()).slice(6, 9)).toEqual(
      [ata(user, m.yesMint), ata(user, m.noMint), ata(user, m.collateralMint)].map((p: PublicKey) => p.toBase58()),
    );
  });
});
