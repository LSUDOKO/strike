import type { Board } from "./types";

/** Rent one round leaves in pm-AMM accounts, with margin; matches the keeper's figure. */
const ROUND_SOL = 0.036;

export interface Health {
  ok: boolean;
  problems: string[];
  activeAssets: number;
  liveRounds: number;
  treasurySol: number;
  runwayHours: number;
}

/**
 * Healthy means every active asset has a round for the current hour (after the two minutes the keeper
 * has to open them) and the treasury can pay for at least three more hours.
 */
export function health(board: Board, now: number): Health {
  const t0 = Math.floor(now / board.roundSecs) * board.roundSecs;
  const active = board.assets.filter((a) => a.active);
  const live = board.rounds.filter((r) => r.t0 === t0 && !r.vol && r.endTs - r.t0 === board.roundSecs);
  const runwayHours = active.length ? Math.floor(board.treasury.sol / (ROUND_SOL * active.length)) : Infinity;
  const problems: string[] = [];
  if (now - t0 > 150) {
    const missing = active.filter((a) => !live.some((r) => r.symbol === a.symbol)).map((a) => a.symbol);
    if (missing.length) problems.push(`no round this hour for ${missing.join(", ")}`);
  }
  if (runwayHours < 3) problems.push(`treasury pays for ${runwayHours} more hours`);
  return { ok: problems.length === 0, problems, activeAssets: active.length, liveRounds: live.length, treasurySol: board.treasury.sol, runwayHours };
}
