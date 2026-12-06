import { PublicKey } from "@solana/web3.js";

const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

// Devnet only: asks the pm-AMM faucet for test USDC for the connected wallet.
export async function POST(request: Request) {
  const { wallet } = (await request.json().catch(() => ({}))) as { wallet?: string };
  try {
    if (!wallet || !PublicKey.isOnCurve(new PublicKey(wallet))) throw new Error();
  } catch {
    return Response.json({ error: "Connect a wallet first" }, { status: 400 });
  }
  const res = await fetch(FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet }),
  });
  if (res.status === 429) return Response.json({ error: "The faucet allows one request per wallet at a time. Try again later." }, { status: 429 });
  if (!res.ok) return Response.json({ error: `The faucet returned ${res.status}` }, { status: 502 });
  return Response.json(await res.json());
}
