// Posts one historical Hermes update to a cluster with full verification and reads it back.
// Run: doppler run -- pnpm exec tsx scripts/check-pyth-post.ts [rpcUrl]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Wallet } from "@coral-xyz/anchor";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";

const SOL_FEED = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const rpc = process.argv[2] ?? "https://api.devnet.solana.com";
const key = process.env.PYTH_API_KEY;
if (!key) throw new Error("PYTH_API_KEY missing");

const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))),
);
const connection = new Connection(rpc, "confirmed");
const receiver = new PythSolanaReceiver({ connection, wallet: new Wallet(payer) });

const ts = Math.floor(Date.now() / 1000 / 3600) * 3600 - 3600;
const res = await fetch(
  `https://hermes.pyth.network/v2/updates/price/${ts}?ids[]=${SOL_FEED}&encoding=base64&parsed=true`,
  { headers: { Authorization: `Bearer ${key}` } },
);
if (!res.ok) throw new Error(`hermes ${res.status}`);
const body = (await res.json()) as { binary: { data: string[] }; parsed: any[] };
console.log("hermes", { ts, publish: body.parsed[0].price.publish_time, prev: body.parsed[0].metadata.prev_publish_time });

const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: false });
await builder.addPostPriceUpdates(body.binary.data);
let account: PublicKey | undefined;
await builder.addPriceConsumerInstructions(async (get) => {
  account = get(SOL_FEED);
  return [];
});
const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000 });
for (const { tx, signers } of txs) {
  tx.sign([payer, ...signers]);
  const sig = await connection.sendTransaction(tx);
  await connection.confirmTransaction(sig, "confirmed");
  console.log("sent", sig);
}
const info = await connection.getAccountInfo(account!);
const decoded = await receiver.receiver.account.priceUpdateV2.fetch(account!);
console.log({
  receiverProgram: receiver.receiver.programId.toBase58(),
  account: account!.toBase58(),
  owner: info?.owner.toBase58(),
  verificationLevel: decoded.verificationLevel,
  publishTime: decoded.priceMessage.publishTime.toString(),
  prevPublishTime: decoded.priceMessage.prevPublishTime.toString(),
  price: decoded.priceMessage.price.toString(),
  exponent: decoded.priceMessage.exponent,
});
