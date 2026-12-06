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

/** pm-AMM needs more than 300 s left; keep a minute for the transaction to land. */
export const MIN_OPEN_SECS = 300 + 60;
/** Give Hermes a few seconds to serve the first update after a round ends. */
export const SETTLE_DELAY_SECS = 5;

/**
 * Recycles first (they free treasury funds), then settles, then opens the current round per
 * active asset. Only the current round is ever opened: missed hours are skipped, not backfilled.
 */
export function planActions(input: PlanInput): Action[] {
  const { assets, rounds, now, roundSecs, roundCost } = input;
  const actions: Action[] = [];

  for (const r of rounds) if (r.status === "settled") actions.push({ kind: "recycle", feedId: r.feedId, t0: r.t0 });
  for (const r of rounds) {
    if (r.status === "open" && now >= r.endTs + SETTLE_DELAY_SECS) actions.push({ kind: "settle", feedId: r.feedId, t0: r.t0 });
  }

  const t0 = Math.floor(now / roundSecs) * roundSecs;
  if (t0 + roundSecs - now <= MIN_OPEN_SECS) return actions;
  let { lamports, usdc } = input.treasury;
  for (const a of assets) {
    if (!a.active || rounds.some((r) => r.feedId === a.feedId && r.t0 === t0)) continue;
    if (lamports < roundCost.lamports || usdc < roundCost.usdc) break;
    lamports -= roundCost.lamports;
    usdc -= roundCost.usdc;
    actions.push({ kind: "open", feedId: a.feedId, t0 });
  }
  return actions;
}
