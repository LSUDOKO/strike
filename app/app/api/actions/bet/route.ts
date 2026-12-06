import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { ata, swapIxs, type MarketKeys } from "@strike/sdk";
import { loadBoard, rpcUrl } from "@/lib/server";
import { isHourly } from "@/lib/types";

// Solana Action (Blink): bet on the live round of ?symbol= from any Actions-aware wallet or link.
// GET describes the action; POST returns an unsigned swap for the wallet to sign.
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", // devnet
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const fail = (message: string, status = 400) => json({ message }, status);
const MAX_USDC = 1000;

async function liveRound(symbol: string) {
  const board = await loadBoard();
  const now = Math.floor(Date.now() / 1000);
  const round = board.rounds.find(
    (r) => r.symbol === symbol && isHourly(r, board.roundSecs) && r.status === "open" && r.t0 <= now && now < r.endTs - 5,
  );
  return { board, round };
}

export const OPTIONS = () => new Response(null, { headers: HEADERS });

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbol = (url.searchParams.get("symbol") ?? "SOL").toUpperCase();
  const { round } = await liveRound(symbol);
  const base = `${url.pathname}?symbol=${symbol}`;
  const hour = round ? new Date(round.endTs * 1000).toISOString().slice(11, 16) : "";
  return json({
    type: "action",
    icon: `${url.origin}/icon.svg`,
    title: round ? `Will ${symbol} close above $${round.strike.toFixed(round.strike >= 1000 ? 2 : 3)} at ${hour} UTC?` : `No ${symbol} round is open`,
    description: round
      ? `Strike hourly round on Solana devnet. Up is at ${Math.round((round.pUp ?? 0.5) * 100)}%. Each winning token pays 1 test USDC; the round settles on-chain from Pyth.`
      : "Rounds open in the first two minutes of each hour.",
    label: "Bet",
    disabled: !round,
    links: {
      actions: (["up", "down"] as const).map((side) => ({
        type: "transaction",
        label: `Bet ${side === "up" ? "Up" : "Down"}`,
        href: `${base}&side=${side}&amount={amount}`,
        parameters: [{ name: "amount", label: "Test USDC to bet", type: "number", required: true, min: 0.1, max: MAX_USDC }],
      })),
    },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const symbol = (url.searchParams.get("symbol") ?? "SOL").toUpperCase();
  const side = url.searchParams.get("side");
  const amount = Number(url.searchParams.get("amount"));
  if (side !== "up" && side !== "down") return fail("side must be up or down");
  if (!(amount > 0) || amount > MAX_USDC) return fail(`amount must be between 0 and ${MAX_USDC}`);
  let user: PublicKey;
  try {
    user = new PublicKey(((await request.json()) as { account?: string }).account ?? "");
  } catch {
    return fail("account must be a Solana address");
  }

  const { board, round } = await liveRound(symbol);
  if (!round) return fail(`No ${symbol} round is open for trading right now`, 409);
  const keys: MarketKeys = {
    market: new PublicKey(round.market),
    yesMint: new PublicKey(round.yesMint),
    noMint: new PublicKey(round.noMint),
    vault: new PublicKey(round.vault),
    collateralMint: new PublicKey(board.collateralMint),
  };
  const direction = side === "up" ? "UsdcToYes" : "UsdcToNo";
  const raw = BigInt(Math.round(amount * 1e6));
  const connection = new Connection(rpcUrl(), "confirmed");
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const build = (minOut: bigint) =>
    new VersionedTransaction(
      new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: swapIxs(user, keys, direction, raw, minOut) }).compileToV0Message(),
    );

  // Simulate first: the floor is 2% under what the pool pays now, and an unpayable bet is refused here.
  const out = ata(user, side === "up" ? keys.yesMint : keys.noMint);
  const [before, sim] = await Promise.all([
    connection.getTokenAccountBalance(out).then((b) => BigInt(b.value.amount), () => 0n),
    connection.simulateTransaction(build(1n), { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [out.toBase58()] } }),
  ]);
  const data = sim.value.accounts?.[0]?.data?.[0];
  if (sim.value.err || !data) return fail("This bet would fail: check the wallet has devnet SOL and enough test USDC", 422);
  const tokens = Buffer.from(data, "base64").readBigUInt64LE(64) - before;

  return json({
    type: "transaction",
    transaction: Buffer.from(build((tokens * 98n) / 100n).serialize()).toString("base64"),
    message: `About ${(Number(tokens) / 1e6).toFixed(2)} ${side === "up" ? "Up" : "Down"} on ${symbol}. Claim at ${url.origin}/portfolio after the hour.`,
  });
}
