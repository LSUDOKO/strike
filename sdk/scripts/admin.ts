// Admin operations on a deployed Strike config.
// Run: pnpm -F @strike/sdk exec tsx scripts/admin.ts <status | pause SYMBOL | resume SYMBOL | enable-short SYMBOL | disable-short SYMBOL | enable-vol SYMBOL | disable-vol SYMBOL> [rpcUrl]
// Pausing an asset stops new rounds for it; open rounds still settle and recycle.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { StrikeClient, ata, decodeSymbol } from "../src/index.js";

const [command, arg, rpcArg] = process.argv.slice(2);
const rpc = (command === "status" ? arg : rpcArg) ?? process.env.RPC_URL ?? "https://api.devnet.solana.com";
const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(process.env.ADMIN_KEYPAIR ?? `${homedir()}/.config/solana/id.json`, "utf8"))),
);
const connection = new Connection(rpc, "confirmed");
const client = new StrikeClient(connection, {
  publicKey: admin.publicKey,
  signTransaction: async (tx) => tx,
  signAllTransactions: async (txs) => txs,
});

const ACTIONS: Record<string, (feed: Uint8Array) => Promise<TransactionInstruction>> = {
  pause: (feed) => client.setAssetActiveIx(admin.publicKey, feed, false),
  resume: (feed) => client.setAssetActiveIx(admin.publicKey, feed, true),
  "enable-short": (feed) => client.enableShortRoundsIx(admin.publicKey, feed),
  "disable-short": (feed) => client.disableShortRoundsIx(admin.publicKey, feed),
  "enable-vol": (feed) => client.enableVolRoundsIx(admin.publicKey, feed),
  "disable-vol": (feed) => client.disableVolRoundsIx(admin.publicKey, feed),
};

const config = await client.fetchConfig();
if (!config) throw new Error(`No Strike config on ${rpc}`);
const assets = await client.fetchAssets();

if (command === "status") {
  const [lamports, usdc, rounds] = await Promise.all([
    connection.getBalance(client.treasury),
    getAccount(connection, ata(client.treasury, config.collateralMint)).then((a) => a.amount, () => 0n),
    client.fetchRounds(),
  ]);
  console.log(`admin     ${config.admin.toBase58()}`);
  console.log(`treasury  ${client.treasury.toBase58()}  ${lamports / LAMPORTS_PER_SOL} SOL  ${Number(usdc) / 1e6} USDC`);
  console.log(`seed      ${Number(config.seedUsdc.toString()) / 1e6} USDC per round, ${config.roundSecs.toString()} s rounds`);
  const [short, vol] = await Promise.all([client.fetchShortFeeds(), client.fetchVolFeeds()]);
  for (const a of assets) {
    const hex = Buffer.from(a.account.feedId).toString("hex");
    const extra = `${short.includes(hex) ? "  + 15-minute rounds" : ""}${vol.includes(hex) ? "  + volatility rounds" : ""}`;
    console.log(`asset     ${decodeSymbol(a.account.symbol).padEnd(5)} ${a.account.active ? "active" : "paused"}${extra}`);
  }
  const count = (status: number) => rounds.filter((r) => r.account.status === status).length;
  console.log(`rounds    ${count(0)} open, ${count(1)} settled, ${count(2)} recycled`);
} else if (command in ACTIONS) {
  const asset = assets.find((a) => decodeSymbol(a.account.symbol) === arg?.toUpperCase());
  if (!asset) throw new Error(`Unknown asset ${arg}; have ${assets.map((a) => decodeSymbol(a.account.symbol)).join(", ")}`);
  const ix = await ACTIONS[command](Uint8Array.from(asset.account.feedId));
  console.log(`${command} ${arg!.toUpperCase()}`, await sendAndConfirmTransaction(connection, new Transaction().add(ix), [admin]));
} else {
  console.error("usage: admin.ts <status | pause SYMBOL | resume SYMBOL | enable-short SYMBOL | disable-short SYMBOL | enable-vol SYMBOL | disable-vol SYMBOL> [rpcUrl]");
  process.exit(1);
}
