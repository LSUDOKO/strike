import { loadBoard } from "@/lib/server";

export async function GET() {
  try {
    return Response.json(await loadBoard(), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Could not read Strike accounts" }, { status: 502 });
  }
}
