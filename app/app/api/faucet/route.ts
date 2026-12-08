import { Connection, PublicKey } from "@solana/web3.js";
import { dripSol } from "@/lib/faucet";
import { rpcUrl } from "@/lib/server";

const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

// Devnet only: test USDC from the pm-AMM faucet, and devnet SOL for fees if the wallet has almost none,
// so a new wallet can trade without visiting another faucet.
export async function POST(request: Request) {
  const { wallet } = (await request.json().catch(() => ({}))) as { wallet?: string };
  let owner: PublicKey;
  try {
    owner = new PublicKey(String(wallet));
    if (!PublicKey.isOnCurve(owner.toBytes())) throw new Error();
  } catch {
    return Response.json({ error: "Connect a wallet first" }, { status: 400 });
  }
  const [usdc, sol] = await Promise.all([
    fetch(FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: owner.toBase58() }) }).then(
      async (res) => (res.ok ? { ok: true } : { ok: false, status: res.status }),
      () => ({ ok: false, status: 502 }),
    ),
    dripSol(new Connection(rpcUrl(), "confirmed"), owner).catch((err: Error) => ({ skipped: `the SOL transfer failed: ${err.message.slice(0, 80)}` })),
  ]);
  const parts = [
    usdc.ok ? "Test USDC is on its way." : usdc.status === 429 ? "The USDC faucet is busy (rate limited); try again in a few minutes." : `The USDC faucet returned ${usdc.status}.`,
    "signature" in sol && sol.signature ? "0.06 devnet SOL sent for fees." : `No SOL sent: ${sol.skipped}.`,
  ];
  const ok = usdc.ok || ("signature" in sol && !!sol.signature);
  return Response.json(ok ? { message: parts.join(" "), sol: "signature" in sol ? sol.signature : undefined } : { error: parts.join(" ") }, { status: ok ? 200 : usdc.status === 429 ? 429 : 502 });
}
