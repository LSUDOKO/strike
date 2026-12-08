import { Connection, PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { StrikeClient, fetchUpdateAt, hexToBytes, levelRoundPda, levelRoundProblem, randomSalt } from "@strike/sdk";
import { loadBoard, rpcUrl } from "@/lib/server";

// Opens a level round for the connected wallet. The server posts nothing and signs nothing for the
// user: it builds the Pyth spot post (with its own throwaway account keys, signed here) plus
// open_level_round, and returns the transactions for the wallet to sign and send in order.
const fail = (message: string, status = 400) => Response.json({ message }, { status });

/** POST {account, symbol, offsetBps, endTs}. Returns {transactions: base64[], level: address}. */
export async function POST(request: Request) {
  let body: { account?: string; symbol?: string; offsetBps?: number; endTs?: number };
  try {
    body = await request.json();
  } catch {
    return fail("body must be JSON");
  }
  let user: PublicKey;
  try {
    user = new PublicKey(String(body.account));
  } catch {
    return fail("account must be a Solana address");
  }
  const offsetBps = Number(body.offsetBps);
  const endTs = Number(body.endTs);
  if (!Number.isInteger(offsetBps) || !Number.isInteger(endTs)) return fail("offsetBps and endTs must be integers");

  const board = await loadBoard();
  const asset = board.assets.find((a) => a.symbol === body.symbol && a.active);
  if (!asset) return fail(`No active asset ${body.symbol}`);
  // Leave a minute for the wallet: the program checks against its own clock when the transaction lands.
  const problem = levelRoundProblem(offsetBps, endTs, Math.floor(Date.now() / 1000) + 60, board.roundSecs);
  if (problem) return fail(problem);
  const feedId = hexToBytes(asset.feedId);
  const level = levelRoundPda(feedId, endTs, offsetBps);
  if (board.rounds.some((r) => r.round === level.toBase58())) return fail("That level round is already open: trade it instead.");

  const key = process.env.PYTH_API_KEY;
  if (!key) return fail("PYTH_API_KEY is not set on the server", 500);
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const mint = new PublicKey(board.collateralMint);
  // The receiver only reads the wallet's key (the fee payer); every signature but the ephemeral ones is the user's.
  const wallet = {
    publicKey: user,
    signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => Promise.resolve(tx),
    signAllTransactions: <T extends Transaction | VersionedTransaction>(txs: T[]) => Promise.resolve(txs),
  };
  const receiver = new PythSolanaReceiver({ connection, wallet: wallet as never });
  const spot = await fetchUpdateAt(asset.feedId, "latest", key);
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates([spot.data]);
  await builder.addPriceConsumerInstructions(async (account: (feed: string) => PublicKey) => [
    {
      instruction: await client.openLevelRoundIx(user, feedId, endTs, offsetBps, account(`0x${asset.feedId}`), mint, randomSalt()),
      signers: [],
      computeUnits: 1_000_000,
    },
  ]);
  const built = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 10_000 });
  const transactions = built.map(({ tx, signers }) => {
    if (signers.length) tx.sign(signers);
    return Buffer.from(tx.serialize()).toString("base64");
  });
  const spotPrice = Number(spot.price) * 10 ** spot.expo;
  return Response.json({
    transactions,
    level: level.toBase58(),
    levelPrice: spotPrice * (1 + offsetBps / 1e4),
    message: `Open ${asset.symbol} ${offsetBps > 0 ? "above" : "below"} ${(Math.abs(offsetBps) / 100).toFixed(2)}% of spot`,
  });
}
