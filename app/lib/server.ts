import "server-only";
import { cacheLife } from "next/cache";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { StrikeClient, ata, bytesToHex, decodePmMarket, decodeSymbol, pmAccounts, upProbability } from "@strike/sdk";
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

  const [assets, rounds, lamports, usdc] = await Promise.all([
    client.fetchAssets(),
    client.fetchRounds(),
    connection.getBalance(client.treasury),
    getAccount(connection, ata(client.treasury, mint)).then((a) => a.amount, () => 0n),
  ]);
  const symbols = new Map(assets.map((a) => [bytesToHex(a.account.feedId), decodeSymbol(a.account.symbol)]));

  const markets = await connection.getMultipleAccountsInfo(rounds.map((r) => r.account.pmMarket));
  const views: RoundView[] = rounds.map(({ publicKey, account: r }, i) => {
    const feedId = bytesToHex(r.feedId);
    const pm = pmAccounts(Uint8Array.from(r.feedId), r.t0.toNumber());
    const info = markets[i];
    const settled = r.status !== 0;
    return {
      symbol: symbols.get(feedId) ?? feedId.slice(0, 6),
      feedId,
      t0: r.t0.toNumber(),
      endTs: r.endTs.toNumber(),
      status: STATUS[r.status],
      outcome: OUTCOME[r.outcome],
      strike: toFloat(r.strikePrice, r.strikeExpo),
      strikePublishTime: r.strikePublishTime.toNumber(),
      settle: settled ? toFloat(r.settlePrice, r.settleExpo) : null,
      settlePublishTime: settled ? r.settlePublishTime.toNumber() : null,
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
