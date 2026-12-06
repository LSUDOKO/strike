// One-time devnet setup: config, assets, treasury funding, deployments/devnet.json.
// Idempotent: re-running skips what exists and tops the treasury up.
// Run: pnpm -F @strike/sdk exec tsx scripts/init-devnet.ts [rpcUrl]
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createTransferCheckedInstruction, getAccount } from "@solana/spl-token";
import { FEEDS, StrikeClient, USDC_MINT, assetPda, ata, hexToBytes } from "../src/index.js";

const RPC = process.argv[2] ?? process.env.RPC_URL ?? "https://api.devnet.solana.com";
const SEED_USDC = 50_000_000n; // 50 mUSDC per round
const ROUND_SECS = 3600;
const TREASURY_SOL_TARGET = 1 * LAMPORTS_PER_SOL;
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))),
);
const connection = new Connection(RPC, "confirmed");
const mint = USDC_MINT.devnet;
const client = new StrikeClient(connection, {
  publicKey: admin.publicKey,
  signTransaction: async (tx) => tx,
  signAllTransactions: async (txs) => txs,
});
const send = (...ixs: Parameters<Transaction["add"]>) =>
  sendAndConfirmTransaction(connection, new Transaction().add(...ixs), [admin]);

if (!(await client.fetchConfig())) {
  const sig = await send(await client.initializeConfigIx(admin.publicKey, mint, SEED_USDC, ROUND_SECS));
  console.log("initialize_config", sig);
}

for (const [symbol, feed] of Object.entries(FEEDS)) {
  const feedId = hexToBytes(feed);
  if (await connection.getAccountInfo(assetPda(feedId))) continue;
  console.log(`add_asset ${symbol}`, await send(await client.addAssetIx(admin.publicKey, feedId, symbol)));
}

const treasuryLamports = await connection.getBalance(client.treasury);
if (treasuryLamports < TREASURY_SOL_TARGET) {
  const top = TREASURY_SOL_TARGET - treasuryLamports;
  console.log(`treasury +${top / LAMPORTS_PER_SOL} SOL`,
    await send(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: client.treasury, lamports: top })));
}

const treasuryUsdc = ata(client.treasury, mint);
// The faucet only accepts on-curve wallets, so mint to the admin and forward to the treasury.
const faucet = await fetch(FAUCET, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ wallet: admin.publicKey.toBase58() }),
});
console.log("faucet", faucet.status, (await faucet.text()).slice(0, 200));
const adminUsdc = ata(admin.publicKey, mint);
const adminBalance = await getAccount(connection, adminUsdc).then((a) => a.amount, () => 0n);
if (adminBalance > 0n) {
  console.log(`treasury +${Number(adminBalance) / 1e6} mUSDC`,
    await send(createTransferCheckedInstruction(adminUsdc, mint, treasuryUsdc, admin.publicKey, adminBalance, 6)));
}
const usdc = await getAccount(connection, treasuryUsdc).then((a) => a.amount, () => 0n);
console.log(`treasury: ${(await connection.getBalance(client.treasury)) / LAMPORTS_PER_SOL} SOL, ${Number(usdc) / 1e6} mUSDC`);

const deployment = {
  cluster: "devnet",
  programId: client.programId.toBase58(),
  config: client.config.toBase58(),
  treasury: client.treasury.toBase58(),
  treasuryUsdc: treasuryUsdc.toBase58(),
  collateralMint: mint.toBase58(),
  seedUsdc: SEED_USDC.toString(),
  roundSecs: ROUND_SECS,
  assets: Object.entries(FEEDS).map(([symbol, feedId]) => ({ symbol, feedId, asset: assetPda(hexToBytes(feedId)).toBase58() })),
};
writeFileSync(new URL("../../deployments/devnet.json", import.meta.url), JSON.stringify(deployment, null, 2) + "\n");
console.log("wrote deployments/devnet.json");
