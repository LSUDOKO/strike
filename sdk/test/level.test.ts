import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { levelMarketIdFor } from "../src/marketId.js";
import { levelOffsets, levelOpenBps, levelRoundProblem } from "../src/level.js";
import { levelRoundPda } from "../src/pdas.js";

const FEED = new Uint8Array(32).fill(0xef);
const END = 1_796_580_000;

describe("level rounds", () => {
  it("match the Rust vectors in programs/strike/src/oracle.rs", () => {
    expect(levelMarketIdFor(FEED, END, -50, 3n)).toBe(14_960_844_465_605_243_050n);
    expect(levelOpenBps(-50, 3000)).toBe(8199);
    expect(levelOpenBps(75, 7200)).toBe(1893);
    expect(levelOpenBps(-200, 86_400)).toBe(7541);
  });

  it("refuse what the program refuses", () => {
    const now = END - 3000;
    expect(levelRoundProblem(-50, END, now)).toBeNull();
    expect(levelRoundProblem(0, END, now)).toMatch(/non-zero/);
    expect(levelRoundProblem(-30, END, now)).toMatch(/multiple/);
    expect(levelRoundProblem(-50, END + 900, now)).toMatch(/hour/);
    expect(levelRoundProblem(-50, END, END - 200)).toMatch(/5 minutes/);
    expect(levelRoundProblem(-200, END, now)).toMatch(/Too far/);
  });

  it("offer wider levels for later ends", () => {
    const hour = levelOffsets(3600);
    const day = levelOffsets(86_400);
    expect(hour).toContain(-75);
    expect(hour).not.toContain(-100);
    expect(day.length).toBeGreaterThan(hour.length);
  });

  it("derive the level PDA with an i16 offset seed", () => {
    const a = levelRoundPda(FEED, END, -50);
    expect(a).toBeInstanceOf(PublicKey);
    expect(a.equals(levelRoundPda(FEED, END, 50))).toBe(false);
  });
});
