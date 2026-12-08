import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { TransactionInstruction } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { Wallet } from "@coral-xyz/anchor";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { SHORT_ROUND_SECS, StrikeClient, USDC_MINT, roundKind, ata, bytesToHex, decodeSymbol, fetchUpdateAt, hexToBytes, randomSalt } from "@strike/sdk";
import type { Env } from "./env.js";
import { planActions, runActions, runwayHours, type Action, type PlanParlay, type PlanRound } from "./plan.js";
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
  /** Which assets run 15-minute and volatility rounds. Admin changes are rare; refreshed every few minutes. */
  markers: { at: number; short: string[]; vol: string[] };
  /** Live parlays, read with the markers and on every tick of an hour's first minutes. */
  parlays: PlanParlay[];
  parlaysAt: number;
}

/** Public devnet RPC rate-limits getProgramAccounts; the markers need not be read every tick. */
const MARKER_REFRESH_SECS = 300;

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
    markers: { at: 0, short: [], vol: [] },
    parlays: [],
    parlaysAt: 0,
  };
}

export async function tick(k: Keeper): Promise<Action[]> {
  const config = await k.client.fetchConfig();
  if (!config) throw new Error("Strike config not initialised on this cluster");
  const mint = USDC_MINT[k.env.cluster];
  const nowSecs = Math.floor(Date.now() / 1000);
  const refresh = nowSecs - k.markers.at >= MARKER_REFRESH_SECS;
  if (refresh) {
    const [short, vol] = await Promise.all([k.client.fetchShortFeeds(), k.client.fetchVolFeeds()]);
    k.markers = { at: nowSecs, short, vol };
  }
  // Parlays must advance inside the next round's first 300 s, so read them every minute then. A failed
  // read keeps the last list: it must never cost the hour's opens.
  if (refresh || (nowSecs % 3600 < 400 && nowSecs - k.parlaysAt >= 60)) {
    k.parlaysAt = nowSecs;
    try {
      k.parlays = (await k.client.fetchParlays())
        .filter((p) => p.account.status === 0)
        .map((p) => ({ address: p.publicKey.toBase58(), feedId: bytesToHex(p.account.feeds[p.account.leg]), t0: p.account.t0.toNumber() }));
    } catch (err) {
      k.log({ event: "parlays_read_failed", error: (err as Error).message });
    }
  }
  const { short: shortFeeds, vol: volFeeds } = k.markers;
  const [assets, rounds, levels, lamports, usdc] = await Promise.all([
    k.client.fetchAssets(),
    k.client.fetchRounds(),
    k.client.fetchLevelRounds().catch((err) => {
      k.log({ event: "levels_read_failed", error: (err as Error).message });
      return [];
    }),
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
    assets: assets.map((a) => {
      const feedId = bytesToHex(a.account.feedId);
      return { feedId, active: a.account.active, short: shortFeeds.includes(feedId), vol: volFeeds.includes(feedId) };
    }),
    rounds: rounds.map((r) => ({
      feedId: bytesToHex(r.account.feedId),
      t0: r.account.t0.toNumber(),
      endTs: r.account.endTs.toNumber(),
      status: STATUS[r.account.status],
      vol: roundKind(r.publicKey, Uint8Array.from(r.account.feedId), r.account.t0.toNumber(), r.account.endTs.toNumber() - r.account.t0.toNumber()) === 1,
    })),
    levels: levels.map((l) => ({
      feedId: bytesToHex(l.account.feedId),
      endTs: l.account.endTs.toNumber(),
      offsetBps: l.account.offsetBps,
      status: STATUS[l.account.status],
    })),
    now,
    roundSecs: config.roundSecs.toNumber(),
    shortSecs: SHORT_ROUND_SECS,
    parlays: k.parlays,
    treasury: { lamports, usdc },
    roundCost: { lamports: ROUND_LAMPORTS, usdc: BigInt(config.seedUsdc.toString()) },
  });

  const attempt = async (action: Action) => {
    const base = {
      action: action.kind,
      symbol: symbols.get(action.feedId),
      t0: action.t0,
      secs: action.secs,
      ...(action.vol && { vol: true }),
      ...(action.parlay && { parlay: action.parlay }),
      ...(action.level !== undefined && { level: action.level }),
    };
    try {
      const signatures = await withRetry(() => run(k, action));
      k.log({ ...base, ok: true, signatures });
    } catch (err) {
      k.log({ ...base, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  await runActions(actions, attempt);
  return actions;
}

async function run(k: Keeper, action: Action): Promise<string[]> {
  // Volatility rounds open at 50%, so they skip the spot price.
  if (action.kind !== "open" || action.vol) return send(k, action, false);
  try {
    return await send(k, action, true);
  } catch (err) {
    // The fair-price open is an improvement, not a requirement: fall back to a 50% open in the window.
    k.log({ action: "open", t0: action.t0, event: "fair_open_failed", error: err instanceof Error ? err.message.slice(0, 300) : String(err) });
    return send(k, action, false);
  }
}

async function send(k: Keeper, action: Action, withSpot: boolean): Promise<string[]> {
  const feedId = hexToBytes(action.feedId);
  const payer = k.env.keeper.publicKey;
  const mint = USDC_MINT[k.env.cluster];

  if (action.kind === "advance") {
    const parlay = new PublicKey(action.parlay!);
    const account = await k.client.program.account.parlay.fetch(parlay);
    // The cached list may be stale: a parlay that already moved on (or ended) is dropped, not resent.
    const forget = () => (k.parlays = k.parlays.filter((p) => p.address !== action.parlay));
    if (account.status !== 0 || account.t0.toNumber() !== action.t0) {
      forget();
      return [];
    }
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 900_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }),
      ...(await k.client.advanceParlayIxs(payer, parlay, account, mint)),
    ];
    const sig = await sendIxs(k, ixs);
    forget(); // re-read with the next list if it is still live (it moved to the next leg)
    return [sig];
  }

  if (action.kind === "recycle") {
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }),
      ...(action.level !== undefined
        ? await k.client.recycleLevelRoundIxs(payer, feedId, action.t0, action.level, mint)
        : await k.client.recycleRoundIxs(payer, feedId, action.t0, mint, action.secs, action.vol ? 1 : 0)),
    ];
    return [await sendIxs(k, ixs)];
  }

  // open reads the first update at or after t0; settle the first at or after end_ts (a level's t0 is its end).
  const ts = action.kind === "open" ? action.t0 : action.t0 + action.secs;
  const update = await fetchUpdateAt(action.feedId, ts, k.env.pythApiKey);
  const builder = k.receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates([update.data]);
  // An open also posts the latest price, so the pool starts at the fair price rather than 50%. The
  // builder keeps one account per feed, so the strike's account is read before the second post.
  let strikeAccount: PublicKey | null = null;
  if (action.kind === "open") strikeAccount = builder.getPriceUpdateAccount(`0x${action.feedId}`);
  if (action.kind === "open" && withSpot) {
    strikeAccount = builder.getPriceUpdateAccount(`0x${action.feedId}`);
    await builder.addPostPriceUpdates([(await fetchUpdateAt(action.feedId, "latest", k.env.pythApiKey)).data]);
  }
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount: (feedId: string) => PublicKey) => {
    const account = getPriceUpdateAccount(`0x${action.feedId}`);
    const instruction =
      action.kind === "open"
        ? // A fresh salt on every try: if someone took the pm-AMM market id, the retry uses another.
          await k.client.openRoundIx(payer, feedId, action.t0, strikeAccount!, mint, randomSalt(), withSpot && !action.vol ? account : null, action.secs, action.vol ? 1 : 0)
        : action.level !== undefined
          ? await k.client.settleLevelRoundIx(feedId, action.t0, action.level, account)
          : await k.client.settleRoundIx(feedId, action.t0, account, action.secs, action.vol ? 1 : 0);
    return [{ instruction, signers: [], computeUnits: action.kind === "open" ? 1_000_000 : 150_000 }];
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
