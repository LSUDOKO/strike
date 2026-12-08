import "server-only";
import { cacheLife } from "next/cache";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { FEEDS, HERMES_URL, StrikeClient, ata, bytesToHex, decodePmMarket, decodeSymbol, hourlyVol, pmAccounts, roundKind, upProbability } from "@strike/sdk";
import type { Board, RoundView } from "./types";

const STATUS = ["open", "settled", "recycled"] as const;
const OUTCOME = [null, "up", "down"] as const;

export const rpcUrl = () => process.env.RPC_URL ?? "https://api.devnet.solana.com";

const toFloat = (raw: { toString(): string }, expo: number) => Number(raw.toString()) * 10 ** expo;

// ponytail: reads every round account; add an indexer once rounds number in the thousands.
export async function loadBoard(): Promise<Board> {
  "use cache";
  // One RPC read every 5 s however many people have the page open.
  cacheLife({ stale: 5, revalidate: 5, expire: 60 });
  const connection = new Connection(rpcUrl(), "confirmed");
  const client = new StrikeClient(connection);
  const config = await client.fetchConfig();
  if (!config) throw new Error("Strike is not initialised on this cluster");
  const mint = config.collateralMint;

  const [assets, rounds, levels, lamports, usdc] = await Promise.all([
    client.fetchAssets(),
    client.fetchRounds(),
    client.fetchLevelRounds(),
    connection.getBalance(client.treasury),
    getAccount(connection, ata(client.treasury, mint)).then((a) => a.amount, () => 0n),
  ]);
  const symbols = new Map(assets.map((a) => [bytesToHex(a.account.feedId), decodeSymbol(a.account.symbol)]));

  // Level rounds share the RoundView shape, so trading, the portfolio and claims work on them unchanged.
  const all = [
    ...rounds.map((r) => ({ ...r, t0: r.account.t0.toNumber(), level: null as number | null })),
    ...levels.map((l) => ({ ...l, t0: l.account.openedAt.toNumber(), level: l.account.offsetBps as number | null })),
  ];
  const markets = await connection.getMultipleAccountsInfo(all.map((r) => r.account.pmMarket));
  const views: RoundView[] = all.map(({ publicKey, account: r, t0, level }, i) => {
    const feedId = bytesToHex(r.feedId);
    const pm = pmAccounts(BigInt(r.marketId.toString()));
    const info = markets[i];
    const settled = r.status !== 0;
    return {
      symbol: symbols.get(feedId) ?? feedId.slice(0, 6),
      feedId,
      t0,
      endTs: r.endTs.toNumber(),
      status: STATUS[r.status],
      outcome: OUTCOME[r.outcome],
      strike: toFloat(r.strikePrice, r.strikeExpo),
      strikePublishTime: r.strikePublishTime.toNumber(),
      settle: settled ? toFloat(r.settlePrice, r.settleExpo) : null,
      settlePublishTime: settled ? r.settlePublishTime.toNumber() : null,
      vol: level === null && roundKind(publicKey, Uint8Array.from(r.feedId), t0, r.endTs.toNumber() - t0) === 1,
      level,
      pUp: info ? upProbability(decodePmMarket(info.data)) : null,
      round: publicKey.toBase58(),
      market: pm.market.toBase58(),
      yesMint: pm.yesMint.toBase58(),
      noMint: pm.noMint.toBase58(),
      vault: pm.vault.toBase58(),
    };
  });
  views.sort((a, b) => b.t0 - a.t0 || a.symbol.localeCompare(b.symbol));

  return {
    roundSecs: config.roundSecs.toNumber(),
    collateralMint: mint.toBase58(),
    treasury: { address: client.treasury.toBase58(), sol: lamports / LAMPORTS_PER_SOL, usdc: Number(usdc) / 1e6 },
    assets: assets
      .map((a) => ({ symbol: decodeSymbol(a.account.symbol), feedId: bytesToHex(a.account.feedId), active: a.account.active }))
      .sort((a, b) => ["SOL", "BTC", "ETH"].indexOf(a.symbol) - ["SOL", "BTC", "ETH"].indexOf(b.symbol)),
    rounds: views,
  };
}

/** Hourly volatility per symbol, from the 9 hourly Pyth prices ending at `hour` (hours since epoch). Cached per hour. */
export async function loadVols(hour: number): Promise<Record<string, number | null>> {
  "use cache";
  cacheLife("hours");
  const key = process.env.PYTH_API_KEY;
  if (!key) throw new Error("PYTH_API_KEY is not set on the server");
  const ids = Object.values(FEEDS).map((f) => `ids[]=${f}`).join("&");
  const series: Record<string, number[]> = {};
  // One request per hour for all feeds, one at a time: Hermes rate-limits historical reads.
  for (let i = 0; i < 9; i++) {
    const res = await fetch(`${HERMES_URL}/v2/updates/price/${(hour - 8 + i) * 3600}?${ids}&parsed=true`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new Error(`Pyth Hermes returned ${res.status}`);
    const body = (await res.json()) as { parsed: { id: string; price: { price: string; expo: number } }[] };
    for (const p of body.parsed) (series[p.id] ??= []).push(Number(p.price.price) * 10 ** p.price.expo);
    await new Promise((r) => setTimeout(r, 300));
  }
  return Object.fromEntries(Object.entries(FEEDS).map(([symbol, feed]) => [symbol, hourlyVol(series[feed] ?? [])]));
}
