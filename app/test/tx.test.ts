import { describe, expect, it } from "vitest";
import { explainError, tokenAmount } from "../lib/tx";

describe("tokenAmount", () => {
  it("reads the u64 amount at offset 64 of an SPL token account", () => {
    const data = new Uint8Array(165);
    new DataView(data.buffer).setBigUint64(64, 9_437_129n, true);
    expect(tokenAmount(data)).toBe(9_437_129n);
  });

  it("treats a missing account as zero", () => {
    expect(tokenAmount(null)).toBe(0n);
    expect(tokenAmount(new Uint8Array(10))).toBe(0n);
  });
});

describe("explainError", () => {
  it("maps pm-AMM program errors to what the trader can do", () => {
    expect(explainError(new Error('{"InstructionError":[3,{"Custom":6007}]}'))).toMatch(/price moved/);
    expect(explainError(new Error("custom program error: 0x1772"))).toMatch(/closed for trading/);
    expect(explainError(new Error('{"InstructionError":[1,{"Custom":6001}]}'))).toMatch(/not settled yet/);
  });

  it("recognises a cancelled wallet prompt and an empty wallet", () => {
    expect(explainError(new Error("User rejected the request."))).toMatch(/cancelled/);
    expect(explainError(new Error('{"InstructionError":[3,{"Custom":1}]}'))).toMatch(/Not enough mUSDC/);
  });

  it("truncates unknown errors", () => {
    expect(explainError("x".repeat(400)).length).toBe(161);
  });
});
