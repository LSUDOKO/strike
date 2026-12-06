import { PublicKey } from "@solana/web3.js";
import { perpAsset, type PerpPosition } from "@strike/sdk/browser";

const PHOENIX = "https://perp-api.phoenix.trade/v1/view/trader";

// Reads a wallet's open Phoenix perp positions (Solana mainnet). A wallet with no Phoenix account is a 404 there.
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  try {
    new PublicKey(wallet);
  } catch {
    return Response.json({ error: "Enter a Solana wallet address" }, { status: 400 });
  }
  const res = await fetch(`${PHOENIX}/${wallet}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (res?.status === 404) return Response.json({ positions: [] });
  if (!res?.ok) return Response.json({ error: `Phoenix did not answer (${res?.status ?? "timeout"})` }, { status: 502 });
  const view = (await res.json()) as { positions?: { symbol: string; positionSize: string; entryPrice: string }[] };
  const positions: PerpPosition[] = (view.positions ?? [])
    .map((p) => ({ symbol: perpAsset(p.symbol), size: Number(p.positionSize), entryPrice: Number(p.entryPrice) }))
    .filter((p) => Number.isFinite(p.size) && p.size !== 0);
  return Response.json({ positions });
}
