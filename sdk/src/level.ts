import { normalCdf } from "./pmAmm.js";
import { LEVEL_BPS_MAX, LEVEL_BPS_MIN, LEVEL_MAX_OFFSET_BPS, LEVEL_MAX_SECS, LEVEL_STEP_BPS, MIN_TRADING_SECS, OPEN_VOL } from "./constants.js";

/**
 * Fair P(close above spot * (1 + offset)) after `secs`, in basis points, as `oracle::level_open_bps`
 * prices it. The program refuses to open a level round whose price falls outside LEVEL_BPS_MIN..MAX.
 */
export function levelOpenBps(offsetBps: number, secs: number): number {
  if (secs <= 0) return 5000;
  const sigma = OPEN_VOL * Math.sqrt(secs / 3600);
  return Math.round(normalCdf(-Math.log(1 + offsetBps / 1e4) / sigma) * 1e4);
}

/** Why a level round could not open, or null if the program would accept it (at time `now`). */
export function levelRoundProblem(offsetBps: number, endTs: number, now: number, roundSecs = 3600): string | null {
  if (offsetBps === 0 || offsetBps % LEVEL_STEP_BPS !== 0 || Math.abs(offsetBps) > LEVEL_MAX_OFFSET_BPS)
    return "Level must be a non-zero multiple of 0.25% within 20% of the price";
  const secs = endTs - now;
  if (endTs % roundSecs !== 0 || secs <= MIN_TRADING_SECS || secs > LEVEL_MAX_SECS)
    return "End must be an hour boundary, more than 5 minutes and at most a day away";
  const bps = levelOpenBps(offsetBps, secs);
  if (bps < LEVEL_BPS_MIN || bps > LEVEL_BPS_MAX)
    return `Too far for this horizon: it would open at ${(bps / 100).toFixed(1)}%. Pick a closer level or a later end`;
  return null;
}

/** The levels (in bps from spot) the program accepts for a round ending `secs` from now. */
export function levelOffsets(secs: number): number[] {
  const out: number[] = [];
  for (let o = -LEVEL_MAX_OFFSET_BPS; o <= LEVEL_MAX_OFFSET_BPS; o += LEVEL_STEP_BPS) {
    if (o === 0) continue;
    const b = levelOpenBps(o, secs);
    if (b >= LEVEL_BPS_MIN && b <= LEVEL_BPS_MAX) out.push(o);
  }
  return out;
}
