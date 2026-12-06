import { loadVols } from "@/lib/server";

// Hourly volatility per asset from the last 9 hourly Pyth prices. Feeds the model fair value.
export async function GET() {
  try {
    return Response.json(await loadVols(Math.floor(Date.now() / 3_600_000)));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Pyth Hermes did not answer" }, { status: 502 });
  }
}
