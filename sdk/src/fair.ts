import { normalCdf } from "./pmAmm.js";
import { VOL_BAND_BPS } from "./constants.js";

export type RoundOutcome = "up" | "down" | "moves" | "stays";

/**
 * Re-derives a round's outcome from its strike and close prices alone, mirroring the program
 * (`oracle.rs`): directional rounds pay Up only when the close is strictly above the strike
 * (a tie is Down); volatility rounds pay Moves only when the close moved strictly more than
 * the band either way. Anyone can recompute a result from the two Pyth prices on `/api/board`
 * and check it against the on-chain outcome — no trust in the app required.
 */
export function expectedOutcome(strike: number, settle: number, kind: "direction" | "volatility" = "direction"): RoundOutcome | null {
  if (!Number.isFinite(strike) || !Number.isFinite(settle) || !(strike > 0)) return null;
  // The program compares integers exactly; floats need an epsilon so an exactly-on-band
  // close (40.000000000004 bps in binary) still counts as Stays, as on-chain.
  if (kind === "volatility") return (Math.abs(settle - strike) / strike) * 10_000 > VOL_BAND_BPS + 1e-7 ? "moves" : "stays";
  return settle > strike ? "up" : "down";
}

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
