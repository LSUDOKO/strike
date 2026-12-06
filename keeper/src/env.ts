import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair } from "@solana/web3.js";
import type { Cluster } from "@strike/sdk";

export interface Env {
  rpcUrl: string;
  cluster: Cluster;
  keeper: Keypair;
  pythApiKey: string;
  intervalSecs: number;
}

export function loadEnv(e: NodeJS.ProcessEnv = process.env): Env {
  const cluster = (e.CLUSTER ?? "devnet") as Cluster;
  if (cluster !== "devnet" && cluster !== "mainnet") throw new Error(`CLUSTER must be devnet or mainnet, got ${cluster}`);
  const pythApiKey = e.PYTH_API_KEY;
  if (!pythApiKey) throw new Error("PYTH_API_KEY is required (Hermes needs an API key)");
  const keypairPath = (e.KEEPER_KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
  return {
    rpcUrl: e.RPC_URL ?? (cluster === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com"),
    cluster,
    keeper: Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")))),
    pythApiKey,
    intervalSecs: Number(e.INTERVAL_SECS ?? 15),
  };
}
