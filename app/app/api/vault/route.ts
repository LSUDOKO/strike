import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import { StrikeClient, ata, shareMintPda } from "@strike/sdk";
import { loadBoard, rpcUrl } from "@/lib/server";

// The house vault: its value, and unsigned deposit and withdraw transactions for the wallet to sign.
const fail = (message: string, status = 400) => Response.json({ message }, { status });

/** GET ?owner=: the vault's value and share price, and the owner's shares. */
export async function GET(request: Request) {
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const [vault, board] = await Promise.all([client.fetchVault(), loadBoard()]);
  if (!vault) return Response.json({ open: false });
  const shareMint = shareMintPda();
  const supply = Number((await getMint(connection, shareMint)).supply) / 1e6;
  const idle = board.treasury.usdc;
  const deployed = vault.deployed.toNumber() / 1e6;
  const nav = idle + deployed;
  let shares: number | null = null;
  const owner = new URL(request.url).searchParams.get("owner");
  if (owner) {
    try {
      shares = await connection.getTokenAccountBalance(ata(new PublicKey(owner), shareMint)).then((b) => b.value.uiAmount ?? 0, () => 0);
    } catch {
      return fail("owner must be a Solana address");
    }
  }
  return Response.json({ open: true, idle, deployed, nav, supply, sharePrice: supply ? nav / supply : 1, since: vault.startTs.toNumber(), shares });
}

/** POST {account, action: "deposit" | "withdraw", amount}: amount is mUSDC to deposit or shares to burn. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { account?: string; action?: string; amount?: number };
  let user: PublicKey;
  try {
    user = new PublicKey(String(body.account));
  } catch {
    return fail("account must be a Solana address");
  }
  const amount = Number(body.amount);
  if (!(amount > 0) || (body.action !== "deposit" && body.action !== "withdraw")) return fail("action must be deposit or withdraw, with an amount above 0");
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const board = await loadBoard();
  if (body.action === "deposit") {
    const have = await connection.getTokenAccountBalance(ata(user, new PublicKey(board.collateralMint))).then((b) => b.value.uiAmount ?? 0, () => 0);
    if (have < amount) return fail(`The wallet has ${have} mUSDC; get test USDC first or deposit less.`);
  }
  const ixs = await client.vaultIxs(user, new PublicKey(board.collateralMint), BigInt(Math.round(amount * 1e6)), body.action === "deposit");
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  return Response.json({ transaction: Buffer.from(tx.serialize()).toString("base64") });
}
