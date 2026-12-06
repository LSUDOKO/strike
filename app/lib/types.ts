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
  /** Pool's probability of UP; null when the market account is gone. */
  pUp: number | null;
  round: string;
  market: string;
  yesMint: string;
  noMint: string;
  vault: string;
}

export interface Board {
  roundSecs: number;
  collateralMint: string;
  treasury: { address: string; sol: number; usdc: number };
  assets: { symbol: string; feedId: string; active: boolean }[];
  rounds: RoundView[];
}

export type Prices = Record<string, { price: number; publishTime: number }>;
