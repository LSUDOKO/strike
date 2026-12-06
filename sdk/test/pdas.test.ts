import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { hexToBytes } from "../src/bytes.js";
import { FEEDS, PM_AMM_PROGRAM_ID } from "../src/constants.js";
import { marketIdFor } from "../src/marketId.js";
import { pmAccounts, roundKind, roundPda, treasuryPda } from "../src/pdas.js";

const enc = (s: string) => new TextEncoder().encode(s);

describe("pdas", () => {
  const sol = hexToBytes(FEEDS.SOL);
  const t0 = 1_796_576_400;

  it("derives the pm-AMM market from the round's market id", () => {
    const id = new Uint8Array(8);
    new DataView(id.buffer).setBigUint64(0, marketIdFor(sol, t0), true);
    const expected = PublicKey.findProgramAddressSync([enc("market"), id], PM_AMM_PROGRAM_ID)[0];
    expect(pmAccounts(marketIdFor(sol, t0)).market.equals(expected)).toBe(true);
  });

  it("derives the LP position owned by the treasury", () => {
    const pm = pmAccounts(marketIdFor(sol, t0));
    const expected = PublicKey.findProgramAddressSync(
      [enc("lp"), pm.market.toBytes(), treasuryPda().toBytes()],
      PM_AMM_PROGRAM_ID,
    )[0];
    expect(pm.lpPosition.equals(expected)).toBe(true);
  });

  it("gives each hour its own round account", () => {
    expect(roundPda(sol, t0).equals(roundPda(sol, t0 + 3600))).toBe(false);
  });

  it("keys a 15-minute round apart from the hourly round at the same t0", () => {
    const i64 = (n: number) => {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setBigInt64(0, BigInt(n), true);
      return b;
    };
    const expected = PublicKey.findProgramAddressSync(
      [enc("round"), sol, i64(t0), i64(900)],
      new PublicKey("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d"),
    )[0];
    expect(roundPda(sol, t0, undefined, 900).equals(expected)).toBe(true);
    expect(roundPda(sol, t0, undefined, 900).equals(roundPda(sol, t0))).toBe(false);
  });

  it("keys a volatility round by its kind byte and recognises it from its address", () => {
    const vol = roundPda(sol, t0, undefined, 3600, 1);
    const expected = PublicKey.findProgramAddressSync(
      [enc("round"), sol, new Uint8Array(new BigInt64Array([BigInt(t0)]).buffer), Uint8Array.of(1)],
      new PublicKey("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d"),
    )[0];
    expect(vol.equals(expected)).toBe(true);
    expect(roundKind(vol, sol, t0, 3600)).toBe(1);
    expect(roundKind(roundPda(sol, t0), sol, t0, 3600)).toBe(0);
  });
});
