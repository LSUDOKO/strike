import { describe, expect, it, vi } from "vitest";
import { alertText, sendAlert } from "../src/alerts.js";

describe("alertText", () => {
  it("stays quiet for routine entries", () => {
    expect(alertText({ event: "heartbeat", runwayHours: 13 })).toBeNull();
    expect(alertText({ action: "open", symbol: "SOL", t0: 1, ok: true })).toBeNull();
  });

  it("speaks up for a low treasury, a failed action and a failed tick", () => {
    expect(alertText({ event: "heartbeat", warning: "treasury_low", runwayHours: 4, treasurySol: 0.5 })).toMatch(/4 h/);
    expect(alertText({ action: "settle", symbol: "BTC", t0: 7, ok: false, error: "boom" })).toMatch(/settle BTC 7 failed: boom/);
    expect(alertText({ event: "tick_failed", error: "rpc down" })).toMatch(/rpc down/);
  });
});

describe("sendAlert", () => {
  it("posts both webhook fields and swallows network errors", async () => {
    const ok = vi.fn().mockResolvedValue(new Response());
    await sendAlert("https://hook.example", "hello", ok);
    expect(JSON.parse(ok.mock.calls[0][1].body)).toEqual({ content: "hello", text: "hello" });
    await expect(sendAlert("https://hook.example", "x", vi.fn().mockRejectedValue(new Error("down")))).resolves.toBeUndefined();
  });
});
