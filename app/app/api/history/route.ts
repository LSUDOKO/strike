import { pricesAt } from "@/lib/server";

const STEP = 120;
const POINTS = 31;
/** New Hermes reads per request: its historical endpoint rate-limits bursts hard. */
const BUDGET = 3;

// ponytail: per-instance memory on top of pricesAt's cache; a cold instance fills the hour over a few polls.
const known = new Map<number, Record<string, number>>();

// The last hour of Pyth prices for every asset, one point every two minutes, for the trade chart.
// The page also appends live prices, so gaps while this fills in only thin the older part of the line.
export async function GET() {
  const last = Math.floor((Date.now() / 1000 - 15) / STEP) * STEP;
  const times = Array.from({ length: POINTS }, (_, i) => last - (POINTS - 1 - i) * STEP);
  let budget = BUDGET;
  // Newest first: the running round's part of the line matters most.
  for (const t of [...times].reverse()) {
    if (known.has(t) || budget === 0) continue;
    budget--;
    const prices = await pricesAt(t).catch(() => null);
    if (!prices) break; // rate-limited: try again on the next poll
    known.set(t, prices);
  }
  for (const t of known.keys()) if (t < times[0]) known.delete(t);
  const out: Record<string, [number, number][]> = {};
  for (const t of times) for (const [symbol, price] of Object.entries(known.get(t) ?? {})) (out[symbol] ??= []).push([t, price]);
  return Response.json(out, { headers: { "cache-control": "no-store" } });
}
