import { describe, expect, it, vi } from "vitest";
import { withRetry } from "../src/retry.js";

describe("withRetry", () => {
  it("retries transient RPC failures", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("Transaction simulation failed: Blockhash not found")).mockResolvedValue("sig");
    await expect(withRetry(fn, 3, 1)).resolves.toBe("sig");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("does not retry program errors", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("custom program error: 0x1781"));
    await expect(withRetry(fn, 3, 1)).rejects.toThrow("0x1781");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last try", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("429 Too Many Requests"));
    await expect(withRetry(fn, 2, 1)).rejects.toThrow("429");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
