import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { TransactionInstruction } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { Wallet } from "@coral-xyz/anchor";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { StrikeClient, USDC_MINT, ata, bytesToHex, decodeSymbol, fetchUpdateAt, hexToBytes, randomSalt } from "@strike/sdk";
import type { Env } from "./env.js";
import { planActions, runwayHours, type Action, type PlanRound } from "./plan.js";
import { withRetry } from "./retry.js";

/** Treasury SOL one round leaves behind as pm-AMM rent (measured 0.0324 SOL), plus margin. */
const ROUND_LAMPORTS = 36_000_000;
const PRIORITY_MICROLAMPORTS = 10_000;
const STATUS: PlanRound["status"][] = ["open", "settled", "recycled"];
const HEARTBEAT_SECS = 300;
const LOW_RUNWAY_HOURS = 6;

export interface Keeper {
  env: Env;
  connection: Connection;
  client: StrikeClient;
  receiver: PythSolanaReceiver;
  log: (entry: Record<string, unknown>) => void;
  lastHeartbeat: number;
}

export function createKeeper(env: Env, log = (e: Record<string, unknown>) => console.log(JSON.stringify(e))): Keeper {
  const connection = new Connection(env.rpcUrl, "confirmed");
  const wallet = new Wallet(env.keeper);
  return {
    env,
    connection,
    client: new StrikeClient(connection, wallet),
    receiver: new PythSolanaReceiver({ connection, wallet }),
    log: (e) => log({ ts: new Date().toISOString(), ...e }),
    lastHeartbeat: 0,
  };
}

export async function tick(k: Keeper): Promise<Action[]> {
  const config = await k.client.fetchConfig();
  if (!config) throw new Error("Strike config not initialised on this cluster");
  const mint = USDC_MINT[k.env.cluster];
  const [assets, rounds, lamports, usdc] = await Promise.all([
    k.client.fetchAssets(),
    k.client.fetchRounds(),
    k.connection.getBalance(k.client.treasury),
    getAccount(k.connection, ata(k.client.treasury, mint)).then((a) => a.amount, () => 0n),
  ]);
  const symbols = new Map(assets.map((a) => [bytesToHex(a.account.feedId), decodeSymbol(a.account.symbol)]));

  const now = Math.floor(Date.now() / 1000);
  if (now - k.lastHeartbeat >= HEARTBEAT_SECS) {
    k.lastHeartbeat = now;
    const runway = runwayHours(lamports, ROUND_LAMPORTS, assets.filter((a) => a.account.active).length);
    k.log({
      event: "heartbeat",
      treasurySol: lamports / 1e9,
      treasuryUsdc: Number(usdc) / 1e6,
      openRounds: rounds.filter((r) => r.account.status === 0).length,
      runwayHours: runway,
      ...(runway < LOW_RUNWAY_HOURS && { warning: "treasury_low" }),
    });
  }

  const actions = planActions({
    assets: assets.map((a) => ({ feedId: bytesToHex(a.account.feedId), active: a.account.active })),
    rounds: rounds.map((r) => ({
      feedId: bytesToHex(r.account.feedId),
      t0: r.account.t0.toNumber(),
      endTs: r.account.endTs.toNumber(),
      status: STATUS[r.account.status],
    })),
    now,
    roundSecs: config.roundSecs.toNumber(),
    treasury: { lamports, usdc },
    roundCost: { lamports: ROUND_LAMPORTS, usdc: BigInt(config.seedUsdc.toString()) },
  });

  const attempt = async (action: Action) => {
    const base = { action: action.kind, symbol: symbols.get(action.feedId), t0: action.t0 };
    try {
      const signatures = await withRetry(() => run(k, action));
      k.log({ ...base, ok: true, signatures });
    } catch (err) {
      k.log({ ...base, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  // Opens race the program's 120 s window, so they go together; the rest can wait their turn.
  await Promise.all(actions.filter((a) => a.kind === "open").map(attempt));
  for (const action of actions) if (action.kind !== "open") await attempt(action);
  return actions;
}

async function run(k: Keeper, action: Action): Promise<string[]> {
  const feedId = hexToBytes(action.feedId);
  const payer = k.env.keeper.publicKey;
  const mint = USDC_MINT[k.env.cluster];

  if (action.kind === "recycle") {
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }),
      ...(await k.client.recycleRoundIxs(payer, feedId, action.t0, mint)),
    ];
    return [await sendIxs(k, ixs)];
  }

  // open reads the first update at or after t0; settle the first at or after end_ts.
  const config = (await k.client.fetchConfig())!;
  const ts = action.kind === "open" ? action.t0 : action.t0 + config.roundSecs.toNumber();
  const update = await fetchUpdateAt(action.feedId, ts, k.env.pythApiKey);
  const builder = k.receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates([update.data]);
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount: (feedId: string) => PublicKey) => {
    const account = getPriceUpdateAccount(`0x${action.feedId}`);
    const instruction =
      action.kind === "open"
        ? // A fresh salt on every try: if someone took the pm-AMM market id, the retry uses another.
          await k.client.openRoundIx(payer, feedId, action.t0, account, mint, randomSalt())
        : await k.client.settleRoundIx(feedId, action.t0, account);
    return [{ instruction, signers: [], computeUnits: action.kind === "open" ? 800_000 : 150_000 }];
  });
  const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: PRIORITY_MICROLAMPORTS });
  const signatures: string[] = [];
  for (const { tx, signers } of txs) {
    tx.sign([k.env.keeper, ...signers]);
    signatures.push(await sendAndConfirm(k.connection, tx));
  }
  return signatures;
}

async function sendIxs(k: Keeper, ixs: TransactionInstruction[]): Promise<string> {
  const { blockhash } = await k.connection.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: k.env.keeper.publicKey, recentBlockhash: blockhash, instructions: ixs });
  const tx = new VersionedTransaction(message.compileToV0Message());
  tx.sign([k.env.keeper as Keypair]);
  return sendAndConfirm(k.connection, tx);
}

async function sendAndConfirm(connection: Connection, tx: VersionedTransaction): Promise<string> {
  const latest = await connection.getLatestBlockhash();
  const signature = await connection.sendTransaction(tx, { maxRetries: 5 });
  const res = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
  if (res.value.err) throw new Error(`${signature} failed: ${JSON.stringify(res.value.err)}`);
  return signature;
}
