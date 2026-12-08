export interface Board {
  rounds: { symbol: string; t0: number; endTs: number; status: string; outcome: string | null; strike: number; settle: number | null; pUp: number | null; vol?: boolean; level?: number | null }[];
}

/** Band of a volatility round (VOL_BAND_BPS in the program), as a fraction. */
const BAND = 0.004;

const cdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
// Abramowitz and Stegun 7.1.26.
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

/** What an agent needs to judge each open round: odds from the pool and from the model. */
export function liveRounds(board: Board, prices: Record<string, { price: number }>, vols: Record<string, number | null>, now: number) {
  return board.rounds
    .filter((r) => r.status === "open" && r.t0 <= now && now < r.endTs)
    .map((r) => {
      const price = prices[r.symbol]?.price ?? null;
      const vol = vols[r.symbol];
      const secsLeft = r.endTs - now;
      // log(close / strike) ~ N(log(price / strike), vol * sqrt(hours left)).
      const m = price ? Math.log(price / r.strike) : 0;
      const sd = vol ? vol * Math.sqrt(secsLeft / 3600) : 0;
      const fair = !price || !vol ? null : r.vol
        ? 1 - cdf((Math.log(1 + BAND) - m) / sd) + cdf((Math.log(1 - BAND) - m) / sd)
        : cdf(m / sd);
      return {
        symbol: r.symbol,
        ...(r.level != null && { levelOffsetPct: r.level / 100 }),
        question: r.vol
          ? `Will ${r.symbol} close more than ${BAND * 100}% away from ${r.strike} at ${new Date(r.endTs * 1000).toISOString().slice(11, 16)} UTC?`
          : `Will ${r.symbol} close above ${r.strike} at ${new Date(r.endTs * 1000).toISOString().slice(r.level != null ? 5 : 11, 16).replace("T", " ")} UTC?`,
        strike: r.strike,
        price,
        secsLeft,
        poolUp: r.pUp,
        modelUp: fair === null ? null : Number(fair.toFixed(4)),
      };
    });
}
