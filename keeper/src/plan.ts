/** Pure scheduling logic: what the keeper should do now. All instructions it plans are permissionless. */

export interface PlanAsset {
  feedId: string;
  active: boolean;
  /** The admin enabled 15-minute rounds for it. */
  short?: boolean;
}

export interface PlanRound {
  feedId: string;
  t0: number;
  endTs: number;
  status: "open" | "settled" | "recycled";
}

export interface PlanInput {
  assets: PlanAsset[];
  rounds: PlanRound[];
  now: number;
  roundSecs: number;
  /** Length of the optional short rounds. */
  shortSecs?: number;
  /** Treasury balances available for new rounds. */
  treasury: { lamports: number; usdc: bigint };
  /** What one new round takes from the treasury. */
  roundCost: { lamports: number; usdc: bigint };
}

/** `secs` is the round's length; it picks the round account. */
export type Action =
  | { kind: "open"; feedId: string; t0: number; secs: number }
  | { kind: "settle"; feedId: string; t0: number; secs: number }
  | { kind: "recycle"; feedId: string; t0: number; secs: number };

/** Short rounds only open while the treasury could still pay this many hours of the regular ones. */
export const SHORT_RESERVE_HOURS = 6;

/** Give Hermes a few seconds to serve the first update after a round boundary. */
export const HERMES_DELAY_SECS = 5;
/** The program refuses opens more than 120 s after t0 (MAX_OPEN_DELAY_SECS); keep 20 s for landing. */
export const OPEN_WINDOW_SECS = 100;

/**
 * Opens come first: they are the only action with a deadline, and a round that misses its window is
 * skipped for the hour. Then settles, then recycles. Missed hours are not backfilled.
 */
export function planActions(input: PlanInput): Action[] {
  const { assets, rounds, now, roundSecs, shortSecs = 900, roundCost } = input;
  const actions: Action[] = [];
  let { lamports, usdc } = input.treasury;
  const exists = (feedId: string, t0: number, secs: number) =>
    rounds.some((r) => r.feedId === feedId && r.t0 === t0 && r.endTs - r.t0 === secs);

  // Regular rounds first, then short ones, which must leave the regular ones a reserve.
  const active = assets.filter((a) => a.active);
  const reserve = roundCost.lamports * active.length * SHORT_RESERVE_HOURS;
  const lengths: [number, PlanAsset[], number][] = [
    [roundSecs, active, 0],
    [shortSecs, active.filter((a) => a.short), reserve],
  ];
  for (const [secs, list, keep] of lengths) {
    const t0 = Math.floor(now / secs) * secs;
    if (now < t0 + HERMES_DELAY_SECS || now > t0 + OPEN_WINDOW_SECS) continue;
    for (const a of list) {
      if (exists(a.feedId, t0, secs)) continue;
      if (lamports < roundCost.lamports + keep || usdc < roundCost.usdc) break;
      lamports -= roundCost.lamports;
      usdc -= roundCost.usdc;
      actions.push({ kind: "open", feedId: a.feedId, t0, secs });
    }
  }

  for (const r of rounds) {
    if (r.status === "open" && now >= r.endTs + HERMES_DELAY_SECS)
      actions.push({ kind: "settle", feedId: r.feedId, t0: r.t0, secs: r.endTs - r.t0 });
  }
  for (const r of rounds)
    if (r.status === "settled") actions.push({ kind: "recycle", feedId: r.feedId, t0: r.t0, secs: r.endTs - r.t0 });
  return actions;
}

/**
 * Runs a tick's actions: the opens together, because they race the program's 120 s window, then the
 * rest one at a time. `attempt` must not throw.
 */
export async function runActions(actions: Action[], attempt: (action: Action) => Promise<void>): Promise<void> {
  await Promise.all(actions.filter((a) => a.kind === "open").map(attempt));
  for (const action of actions) if (action.kind !== "open") await attempt(action);
}

/** Whole hours of rounds the treasury's SOL still pays for: pm-AMM rent is spent, the USDC seed mostly returns. */
export function runwayHours(treasuryLamports: number, roundLamports: number, activeAssets: number): number {
  if (activeAssets === 0) return Infinity;
  return Math.floor(treasuryLamports / (roundLamports * activeAssets));
}
