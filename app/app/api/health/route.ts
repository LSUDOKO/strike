import { health } from "@/lib/health";
import { loadBoard } from "@/lib/server";

// For uptime monitors: 200 when this hour's rounds exist and the treasury has runway, 503 otherwise.
export async function GET() {
  try {
    const report = health(await loadBoard(), Math.floor(Date.now() / 1000));
    return Response.json(report, { status: report.ok ? 200 : 503 });
  } catch (err) {
    return Response.json({ ok: false, problems: [err instanceof Error ? err.message : "could not read the chain"] }, { status: 503 });
  }
}
