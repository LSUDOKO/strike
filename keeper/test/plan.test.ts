import { describe, expect, it } from "vitest";
import { OPEN_WINDOW_SECS, planActions, runActions, runwayHours, type Action, type PlanInput } from "../src/plan.js";

const H = 3600;
const T0 = 1_796_576_400; // an hour boundary
const SOL = "sol";
const BTC = "btc";

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    assets: [{ feedId: SOL, active: true }],
    rounds: [],
    now: T0 + 10,
    roundSecs: H,
    treasury: { lamports: 10_000_000_000, usdc: 10_000_000_000n },
    roundCost: { lamports: 40_000_000, usdc: 50_000_000n },
    ...over,
  };
}

const round = (feedId: string, t0: number, status: "open" | "settled" | "recycled") => ({
  feedId,
  t0,
  endTs: t0 + H,
  status,
});

describe("planActions", () => {
  it("settles level rounds after their end and recycles settled ones", () => {
    const end = T0 + 2 * H;
    const levels = [
      { feedId: SOL, endTs: T0, offsetBps: -50, status: "open" as const },
      { feedId: SOL, endTs: end, offsetBps: 25, status: "open" as const },
      { feedId: SOL, endTs: T0 - H, offsetBps: 100, status: "settled" as const },
      { feedId: SOL, endTs: T0 - 2 * H, offsetBps: 75, status: "recycled" as const },
    ];
    const actions = planActions(input({ now: T0 + 200, levels, rounds: [round(SOL, T0, "open")] }));
    expect(actions).toEqual([
      { kind: "settle", feedId: SOL, t0: T0, secs: 0, level: -50 },
      { kind: "recycle", feedId: SOL, t0: T0 - H, secs: 0, level: 100 },
    ]);
  });

  it("opens the current round when it is missing", () => {
    expect(planActions(input())).toEqual([{ kind: "open", feedId: SOL, t0: T0, secs: H }]);
  });

  it("does not open a round that exists", () => {
    expect(planActions(input({ rounds: [round(SOL, T0, "open")] }))).toEqual([]);
  });

  it("opens only inside the program's open window", () => {
    expect(planActions(input({ now: T0 + 2 }))).toEqual([]);
    expect(planActions(input({ now: T0 + OPEN_WINDOW_SECS }))).toEqual([{ kind: "open", feedId: SOL, t0: T0, secs: H }]);
    expect(planActions(input({ now: T0 + OPEN_WINDOW_SECS + 1 }))).toEqual([]);
    expect(planActions(input({ now: T0 + H - 400 }))).toEqual([]);
  });

  it("settles ended open rounds once Hermes has the closing update", () => {
    const prev = round(SOL, T0 - H, "open");
    expect(planActions(input({ now: T0 + 2, rounds: [prev] }))).toEqual([]);
    expect(planActions(input({ now: T0 + 10, rounds: [prev] }))).toContainEqual({ kind: "settle", feedId: SOL, t0: T0 - H, secs: H });
  });

  it("recycles settled rounds", () => {
    const rounds = [round(SOL, T0 - H, "settled"), round(SOL, T0, "open")];
    expect(planActions(input({ rounds }))).toEqual([{ kind: "recycle", feedId: SOL, t0: T0 - H, secs: H }]);
  });

  it("after 5 hours offline: one open per asset and every ended round settled", () => {
    const assets = [{ feedId: SOL, active: true }, { feedId: BTC, active: true }];
    const rounds = [round(SOL, T0 - 5 * H, "open"), round(BTC, T0 - 5 * H, "open"), round(SOL, T0 - 6 * H, "settled")];
    const actions = planActions(input({ assets, rounds, now: T0 + 60 }));
    expect(actions.filter((a) => a.kind === "open")).toEqual([
      { kind: "open", feedId: SOL, t0: T0, secs: H },
      { kind: "open", feedId: BTC, t0: T0, secs: H },
    ]);
    expect(actions.filter((a) => a.kind === "settle")).toHaveLength(2);
    expect(actions.filter((a) => a.kind === "recycle")).toEqual([{ kind: "recycle", feedId: SOL, t0: T0 - 6 * H, secs: H }]);
  });

  it("never opens a paused asset", () => {
    expect(planActions(input({ assets: [{ feedId: SOL, active: false }] }))).toEqual([]);
  });

  it("stops opening when the treasury cannot pay for another round", () => {
    const assets = [{ feedId: SOL, active: true }, { feedId: BTC, active: true }];
    const treasury = { lamports: 50_000_000, usdc: 10_000_000_000n };
    expect(planActions(input({ assets, treasury }))).toEqual([{ kind: "open", feedId: SOL, t0: T0, secs: H }]);
    expect(planActions(input({ assets, treasury: { lamports: 10_000_000_000, usdc: 60_000_000n } }))).toHaveLength(1);
    expect(planActions(input({ treasury: { lamports: 1, usdc: 10_000_000_000n } }))).toEqual([]);
  });

  it("settles and recycles even when the treasury is empty", () => {
    const rounds = [round(SOL, T0 - H, "open"), round(SOL, T0 - 2 * H, "settled")];
    const actions = planActions(input({ rounds, treasury: { lamports: 0, usdc: 0n } }));
    expect(actions.map((a) => a.kind).sort()).toEqual(["recycle", "settle"]);
  });

  it("opens a 15-minute round every quarter hour for assets marked short", () => {
    const assets = [{ feedId: SOL, active: true, short: true }, { feedId: BTC, active: true }];
    expect(planActions(input({ assets }))).toEqual([
      { kind: "open", feedId: SOL, t0: T0, secs: H },
      { kind: "open", feedId: BTC, t0: T0, secs: H },
      { kind: "open", feedId: SOL, t0: T0, secs: 900 },
    ]);
    const rounds = [round(SOL, T0, "open"), round(BTC, T0, "open")];
    expect(planActions(input({ assets, rounds, now: T0 + 900 + 10 }))).toEqual([
      { kind: "open", feedId: SOL, t0: T0 + 900, secs: 900 },
    ]);
  });

  it("settles a short round at its own end", () => {
    const short = { feedId: SOL, t0: T0 - 900, endTs: T0, status: "open" as const };
    expect(planActions(input({ rounds: [short, round(SOL, T0, "open")] }))).toEqual([
      { kind: "settle", feedId: SOL, t0: T0 - 900, secs: 900 },
    ]);
  });

  it("keeps a reserve for the hourly rounds before opening short ones", () => {
    const assets = [{ feedId: SOL, active: true, short: true }];
    // 6 hours of one hourly round = 240M lamports of reserve; this treasury pays the hourly open only.
    const treasury = { lamports: 200_000_000, usdc: 10_000_000_000n };
    expect(planActions(input({ assets, treasury }))).toEqual([{ kind: "open", feedId: SOL, t0: T0, secs: H }]);
  });

  it("opens an hourly volatility round beside the directional one, and settles it as one", () => {
    const assets = [{ feedId: SOL, active: true, vol: true }];
    expect(planActions(input({ assets }))).toEqual([
      { kind: "open", feedId: SOL, t0: T0, secs: H },
      { kind: "open", feedId: SOL, t0: T0, secs: H, vol: true },
    ]);
    const rounds = [round(SOL, T0, "open"), { ...round(SOL, T0, "open"), vol: true }];
    expect(planActions(input({ assets, rounds }))).toEqual([]);
    const ended = [{ ...round(SOL, T0 - H, "open"), vol: true }, ...rounds];
    expect(planActions(input({ assets, rounds: ended }))).toEqual([{ kind: "settle", feedId: SOL, t0: T0 - H, secs: H, vol: true }]);
  });

  it("advances a live parlay once its leg's round has settled, before recycling", () => {
    const parlays = [{ address: "p1", feedId: SOL, t0: T0 - H }];
    expect(planActions(input({ rounds: [round(SOL, T0 - H, "open"), round(SOL, T0, "open")], parlays, now: T0 + 2 }))).toEqual([]);
    const rounds = [round(SOL, T0 - H, "settled"), round(SOL, T0, "open")];
    expect(planActions(input({ rounds, parlays }))).toEqual([
      { kind: "advance", feedId: SOL, t0: T0 - H, secs: H, parlay: "p1" },
      { kind: "recycle", feedId: SOL, t0: T0 - H, secs: H },
    ]);
  });

  it("orders opens first: they are the only action with a deadline", () => {
    const rounds = [round(SOL, T0 - H, "open"), round(SOL, T0 - 2 * H, "settled")];
    expect(planActions(input({ rounds })).map((a) => a.kind)).toEqual(["open", "settle", "recycle"]);
  });
});

describe("runwayHours", () => {
  it("counts whole hours of rent for every active asset", () => {
    expect(runwayHours(1_537_759_700, 36_000_000, 3)).toBe(14);
    expect(runwayHours(100_000_000, 36_000_000, 3)).toBe(0);
  });

  it("is unlimited with no active assets", () => {
    expect(runwayHours(0, 36_000_000, 0)).toBe(Infinity);
  });
});

describe("runActions", () => {
  it("starts every open before any finishes, then runs the rest in turn", async () => {
    const events: string[] = [];
    const actions: Action[] = [
      { kind: "open", feedId: SOL, t0: T0, secs: H },
      { kind: "open", feedId: BTC, t0: T0, secs: H },
      { kind: "settle", feedId: SOL, t0: T0 - H, secs: H },
      { kind: "recycle", feedId: BTC, t0: T0 - 2 * H, secs: H },
    ];
    await runActions(actions, async (a) => {
      events.push(`start ${a.kind}`);
      await new Promise((r) => setTimeout(r, 5));
      events.push(`end ${a.kind}`);
    });
    expect(events).toEqual([
      "start open", "start open", "end open", "end open",
      "start settle", "end settle",
      "start recycle", "end recycle",
    ]);
  });
});
