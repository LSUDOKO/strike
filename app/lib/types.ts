// Shapes the route handlers return to the browser.
export type RoundStatus = "open" | "settled" | "recycled";

export interface RoundView {
  symbol: string;
  feedId: string;
  t0: number;
  endTs: number;
  status: RoundStatus;
  outcome: "up" | "down" | null;
  strike: number;
  strikePublishTime: number;
  settle: number | null;
  settlePublishTime: number | null;
  /** A volatility round: Up (YES) pays if the close is over VOL_BAND_BPS from the strike, either way. */
  vol: boolean;
  /** A level round: the level's offset from the spot at opening, in bps (t0 is when it opened). */
  level: number | null;
  /** Pool's probability of UP; null when the market account is gone. */
  pUp: number | null;
  round: string;
  market: string;
  yesMint: string;
  noMint: string;
  vault: string;
}

/** The regular directional round: not a 15-minute round, not a volatility round. */
export const isHourly = (r: Pick<RoundView, "vol" | "t0" | "endTs"> & { level?: number | null }, roundSecs: number) =>
  !r.vol && r.level == null && r.endTs - r.t0 === roundSecs;

export interface Board {
  roundSecs: number;
  collateralMint: string;
  treasury: { address: string; sol: number; usdc: number };
  assets: { symbol: string; feedId: string; active: boolean }[];
  rounds: RoundView[];
}

export type Prices = Record<string, { price: number; publishTime: number }>;
