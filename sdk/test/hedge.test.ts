import { describe, expect, it } from "vitest";
import { perpAsset, suggestHedge } from "../src/hedge.js";

describe("suggestHedge", () => {
  it("hedges a long with Down, sized to repay a 1% drop", () => {
    const h = suggestHedge({ symbol: "SOL", size: 10, entryPrice: 58 }, 60, 0.5);
    expect(h).toEqual({ side: "down", move: 0.01, loss: 6, usdc: 3.07 });
  });

  it("hedges a short with Up, priced at P(Up)", () => {
    const h = suggestHedge({ symbol: "BTC", size: -0.5, entryPrice: 45000 }, 44000, 0.25);
    expect(h?.side).toBe("up");
    expect(h?.loss).toBeCloseTo(220);
    expect(h?.usdc).toBe(56.13);
  });

  it("returns null for a flat position or a pool priced at 0 or 1", () => {
    expect(suggestHedge({ symbol: "SOL", size: 0, entryPrice: 60 }, 60, 0.5)).toBeNull();
    expect(suggestHedge({ symbol: "SOL", size: 1, entryPrice: 60 }, 60, 0)).toBeNull();
    expect(suggestHedge({ symbol: "SOL", size: 1, entryPrice: 60 }, 60, 1)).toBeNull();
  });

  it("maps Phoenix market symbols to Strike assets", () => {
    expect(perpAsset("SOL-PERP")).toBe("SOL");
    expect(perpAsset("eth")).toBe("ETH");
  });
});
