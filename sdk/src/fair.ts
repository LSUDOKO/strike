import { normalCdf } from "./pmAmm.js";

/** Standard deviation of hourly log returns from a series of hourly prices, oldest first. */
export function hourlyVol(prices: number[]): number | null {
  const r: number[] = [];
  for (let i = 1; i < prices.length; i++) if (prices[i - 1] > 0 && prices[i] > 0) r.push(Math.log(prices[i] / prices[i - 1]));
  if (r.length < 3) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1));
}

/**
 * Model probability that the price ends above the strike: a driftless lognormal walk gives
 * P = Φ(ln(S/K) / (σ·√τ)), with σ per hour and τ the hours left. It is the price of a cash-or-nothing
 * call with no drift, and the Gaussian score the pm-AMM is built around. A reference, not a quote.
 */
export function fairUpProbability(spot: number, strike: number, volPerHour: number, secsLeft: number): number | null {
  if (!(spot > 0) || !(strike > 0) || !(volPerHour > 0)) return null;
  if (secsLeft <= 0) return spot > strike ? 1 : 0;
  return normalCdf(Math.log(spot / strike) / (volPerHour * Math.sqrt(secsLeft / 3600)));
}
