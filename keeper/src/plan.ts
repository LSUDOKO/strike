/** Pure scheduling logic: what the keeper should do now. All instructions it plans are permissionless. */

export interface PlanAsset {
  feedId: string;
  active: boolean;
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
  /** Treasury balances available for new rounds. */
  treasury: { lamports: number; usdc: bigint };
  /** What one new round takes from the treasury. */
  roundCost: { lamports: number; usdc: bigint };
}

export type Action =
  | { kind: "open"; feedId: string; t0: number }
  | { kind: "settle"; feedId: string; t0: number }
  | { kind: "recycle"; feedId: string; t0: number };

/** Give Hermes a few seconds to serve the first update after a round boundary. */
export const HERMES_DELAY_SECS = 5;
/** The program refuses opens more than 120 s after t0 (MAX_OPEN_DELAY_SECS); keep 20 s for landing. */
export const OPEN_WINDOW_SECS = 100;

/**
 * Opens come first: they are the only action with a deadline, and a round that misses its window is
 * skipped for the hour. Then settles, then recycles. Missed hours are not backfilled.
 */
export function planActions(input: PlanInput): Action[] {
  const { assets, rounds, now, roundSecs, roundCost } = input;
  const actions: Action[] = [];

  const t0 = Math.floor(now / roundSecs) * roundSecs;
  if (now >= t0 + HERMES_DELAY_SECS && now <= t0 + OPEN_WINDOW_SECS) {
    let { lamports, usdc } = input.treasury;
    for (const a of assets) {
      if (!a.active || rounds.some((r) => r.feedId === a.feedId && r.t0 === t0)) continue;
      if (lamports < roundCost.lamports || usdc < roundCost.usdc) break;
      lamports -= roundCost.lamports;
      usdc -= roundCost.usdc;
      actions.push({ kind: "open", feedId: a.feedId, t0 });
    }
  }

  for (const r of rounds) {
    if (r.status === "open" && now >= r.endTs + HERMES_DELAY_SECS) actions.push({ kind: "settle", feedId: r.feedId, t0: r.t0 });
  }
  for (const r of rounds) if (r.status === "settled") actions.push({ kind: "recycle", feedId: r.feedId, t0: r.t0 });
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
