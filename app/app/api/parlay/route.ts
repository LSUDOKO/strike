import { Connection, PublicKey, TransactionMessage, VersionedTransaction, ComputeBudgetProgram, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { MAX_PARLAY_STAKE, PARLAY_STATUS, PM_AMM_DAO, StrikeClient, ata, bytesToHex, hexToBytes, parlayAuthPda, parlayPda } from "@strike/sdk";
import { loadBoard, rpcUrl } from "@/lib/server";
import { isHourly } from "@/lib/types";

// Parlays: the browser sends what it wants, the server builds the unsigned transaction (the Strike
// instruction builders need Anchor, which the browser bundle leaves out) and the wallet signs it.
const fail = (message: string, status = 400) => Response.json({ message }, { status });

function owner(value: unknown): PublicKey | null {
  try {
    return new PublicKey(String(value));
  } catch {
    return null;
  }
}

/** GET ?owner=: the owner's parlays, newest first. */
export async function GET(request: Request) {
  const who = owner(new URL(request.url).searchParams.get("owner"));
  if (!who) return fail("owner must be a Solana address");
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const [parlays, board] = await Promise.all([client.fetchParlays(who), loadBoard()]);
  const symbol = new Map(board.assets.map((a) => [a.feedId, a.symbol]));
  const views = await Promise.all(
    parlays.map(async ({ publicKey, account: p }) => {
      const usdc = await connection
        .getTokenAccountBalance(ata(parlayAuthPda(publicKey), new PublicKey(board.collateralMint)))
        .then((b) => Number(b.value.amount) / 1e6, () => 0);
      return {
        address: publicKey.toBase58(),
        nonce: p.nonce.toString(),
        legs: Array.from({ length: p.legs }, (_, i) => ({
          symbol: symbol.get(bytesToHex(p.feeds[i])) ?? "?",
          side: p.sides[i] === 1 ? "up" : "down",
        })),
        leg: p.leg,
        t0: p.t0.toNumber(),
        stake: p.stake.toNumber() / 1e6,
        status: PARLAY_STATUS[p.status],
        usdc,
      };
    }),
  );
  return Response.json(views.sort((a, b) => b.t0 - a.t0));
}

/**
 * POST {account, action: "create", legs: [{symbol, side}], stake} or {account, action: "withdraw", parlay}.
 * Returns {transaction} (base64, unsigned) and a message.
 */
export async function POST(request: Request) {
  let body: { account?: string; action?: string; legs?: { symbol: string; side: string }[]; stake?: number; parlay?: string };
  try {
    body = await request.json();
  } catch {
    return fail("body must be JSON");
  }
  const user = owner(body.account);
  if (!user) return fail("account must be a Solana address");
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const board = await loadBoard();
  const mint = new PublicKey(board.collateralMint);
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const build = (ixs: TransactionInstruction[]) =>
    new VersionedTransaction(new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());

  if (body.action === "withdraw") {
    const parlay = owner(body.parlay);
    if (!parlay) return fail("parlay must be an address");
    const ixs = [
      createAssociatedTokenAccountIdempotentInstruction(user, ata(user, mint), user, mint),
      await client.withdrawParlayIx(user, parlay, mint),
    ];
    return Response.json({ transaction: Buffer.from(build(ixs).serialize()).toString("base64"), message: "Withdraw the parlay's USDC" });
  }

  if (body.action !== "create") return fail("action must be create or withdraw");
  const legs = body.legs ?? [];
  if (legs.length < 2 || legs.length > 3) return fail("a parlay has 2 or 3 legs");
  const feeds = legs.map((l) => board.assets.find((a) => a.symbol === l.symbol.toUpperCase() && a.active)?.feedId);
  if (feeds.some((f) => !f) || legs.some((l) => l.side !== "up" && l.side !== "down")) return fail("each leg is an active symbol and up or down");
  const stake = BigInt(Math.round((body.stake ?? 0) * 1e6));
  if (stake <= 0n || stake > MAX_PARLAY_STAKE) return fail(`stake must be between 0 and ${Number(MAX_PARLAY_STAKE) / 1e6} USDC`);

  // Leg one goes in the first asset's live hourly round, with time left to trade.
  const now = Math.floor(Date.now() / 1000);
  const round = board.rounds.find((r) => r.feedId === feeds[0] && isHourly(r, board.roundSecs) && r.status === "open" && r.t0 <= now && now < r.endTs - 60);
  if (!round) return fail(`No ${legs[0].symbol} round is open for trading right now`, 409);

  const nonce = BigInt(Date.now());
  const parlay = parlayPda(user, nonce);
  const auth = parlayAuthPda(parlay);
  const held = ata(auth, new PublicKey(legs[0].side === "up" ? round.yesMint : round.noMint));
  const ixsFor = async (minOut: bigint) => [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 }),
    createAssociatedTokenAccountIdempotentInstruction(user, ata(PM_AMM_DAO, mint), PM_AMM_DAO, mint),
    await client.createParlayIx(
      user,
      nonce,
      legs.map((l, i) => ({ feedId: hexToBytes(feeds[i]!), side: l.side as "up" | "down" })),
      round.t0,
      stake,
      minOut,
      mint,
    ),
  ];

  // Simulate for the exact fill; the floor sits 2% under it.
  const sim = await connection.simulateTransaction(build(await ixsFor(1n)), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: { encoding: "base64", addresses: [held.toBase58()] },
  });
  const data = sim.value.accounts?.[0]?.data?.[0];
  if (sim.value.err || !data) return fail("This parlay would fail: check the wallet has devnet SOL and enough test USDC", 422);
  const tokens = Buffer.from(data, "base64").readBigUInt64LE(64);
  return Response.json({
    transaction: Buffer.from(build(await ixsFor((tokens * 98n) / 100n)).serialize()).toString("base64"),
    message: `Leg 1: about ${(Number(tokens) / 1e6).toFixed(2)} ${legs[0].side === "up" ? "Up" : "Down"} on ${legs[0].symbol}. Each win rides into the next hour.`,
  });
}
