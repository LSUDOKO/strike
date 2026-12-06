export type Side = "up" | "down";

/** A perp position as Phoenix reports it: signed size in base units (positive is long). */
export interface PerpPosition {
  symbol: string;
  size: number;
  entryPrice: number;
}

export interface Hedge {
  side: Side;
  /** Price move against the position the hedge is sized for, as a fraction (0.01 is 1%). */
  move: number;
  /** What that move costs the position, in USD. */
  loss: number;
  /** USDC to spend so the winning tokens pay back `loss` (each pays 1 USDC), before slippage. */
  usdc: number;
}

/** Phoenix names markets "SOL" or "SOL-PERP"; Strike names assets "SOL". */
export function perpAsset(symbol: string): string {
  return symbol.toUpperCase().replace(/-PERP$/, "");
}

/**
 * A long loses when the price falls, so its hedge is Down; a short's is Up. The hedge pays only on
 * the close at the end of the hour, and only if the close is on the losing side of the strike.
 */
export function suggestHedge(pos: PerpPosition, markPrice: number, pUp: number, move = 0.01, fee = 0.02): Hedge | null {
  if (!pos.size || !(markPrice > 0) || !(pUp > 0 && pUp < 1)) return null;
  const side: Side = pos.size > 0 ? "down" : "up";
  const loss = Math.abs(pos.size) * markPrice * move;
  const price = side === "up" ? pUp : 1 - pUp;
  return { side, move, loss, usdc: Math.ceil(((loss * price) / (1 - fee)) * 100) / 100 };
}
