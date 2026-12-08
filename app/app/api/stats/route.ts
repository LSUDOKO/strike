import { loadStats } from "@/lib/server";

// Traction and the leaderboard, read from the chain and cached for 10 minutes.
export async function GET() {
  try {
    return Response.json(await loadStats());
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "could not read the chain" }, { status: 503 });
  }
}
