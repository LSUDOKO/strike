// Traction and the leaderboard, read from the chain. Every Strike trade pays the house 1% into the
// treasury's USDC account, so that account's history lists every trade (and the round opens and
// recycles, which this skips). Pure functions here; the RPC reads are in lib/server.ts.
import type { RoundView } from "./types";

/** The parts of a parsed transaction this reads (web3.js ParsedTransactionWithMeta, narrowed). */
export interface TxLike {
  signature: string;
  blockTime: number | null;
  accountKeys: string[];
  /** Outer and inner instructions, flattened: program id and account addresses. */
  instructions: { programId: string; accounts: string[] }[];
  pre: { owner?: string; mint: string; amount: string }[];
  post: { owner?: string; mint: string; amount: string }[];
}

export interface Trade {
  signature: string;
  time: number;
  user: string;
  market: string;
  /** Change in the user's USDC, YES and NO, raw 6-dp units. */
  usdc: number;
  yes: number;
  no: number;
  /** What the treasury earned from it, raw units. */
  fee: number;
}

const SWAP_ACCOUNTS = 12;

function delta(tx: TxLike, owner: string, mint: string): number {
  const sum = (list: TxLike["pre"]) => list.filter((b) => b.owner === owner && b.mint === mint).reduce((s, b) => s + Number(b.amount), 0);
  return sum(tx.post) - sum(tx.pre);
}

/** The Strike swaps in a transaction: pm-AMM swaps that pay `treasuryUsdc` as the creator. */
export function tradesOf(tx: TxLike, ctx: { pmAmm: string; treasury: string; treasuryUsdc: string; usdcMint: string; markets: Map<string, RoundView> }): Trade[] {
  const out: Trade[] = [];
  const seen = new Set<string>();
  for (const ix of tx.instructions) {
    if (ix.programId !== ctx.pmAmm || ix.accounts.length !== SWAP_ACCOUNTS || ix.accounts[10] !== ctx.treasuryUsdc) continue;
    const [user, market] = ix.accounts;
    const round = ctx.markets.get(market);
    const key = `${user}:${market}`;
    if (!round || seen.has(key)) continue; // several swaps of one user in one market: the deltas already sum them
    seen.add(key);
    out.push({
      signature: tx.signature,
      time: tx.blockTime ?? 0,
      user,
      market,
      usdc: delta(tx, user, ctx.usdcMint),
      yes: delta(tx, user, round.yesMint),
      no: delta(tx, user, round.noMint),
      fee: delta(tx, ctx.treasury, ctx.usdcMint) / seen.size,
    });
  }
  return out;
}

export interface LeaderRow {
  wallet: string;
  trades: number;
  volume: number;
  /** USDC won or lost on settled rounds: winning tokens redeem at 1, minus what the trades cost. */
  pnl: number;
  /** Brier score of the prices paid on settled rounds (lower is better); null until a traded round settles. */
  brier: number | null;
  settledTrades: number;
}

export interface Stats {
  traders: number;
  trades: number;
  volume: number;
  fees: number;
  /** Trades by parlays (a program account holds the position) and by the team's own wallets. */
  parlayTrades: number;
  teamTrades: number;
  firstTrade: number | null;
  lastTrade: number | null;
  leaders: LeaderRow[];
  recent: { signature: string; time: number; wallet: string; symbol: string; side: "up" | "down"; usdc: number; level: number | null }[];
  scanned: number;
}

/** Stats plus the leaderboard over the last day and week, by trade time. */
export type StatsView = Stats & { day: LeaderRow[]; week: LeaderRow[] };

/** `onCurve` tells a wallet from a program account; `team` are the keeper's and admin's wallets. */
export function summarize(trades: Trade[], markets: Map<string, RoundView>, team: Set<string>, onCurve: (a: string) => boolean, scanned: number): Stats {
  const byWallet = new Map<string, { trades: number; volume: number; pnl: number; brier: number[]; settled: number }>();
  let parlayTrades = 0;
  let teamTrades = 0;
  let fees = 0;
  // Per wallet and market: net USDC and tokens, to settle against the outcome.
  const positions = new Map<string, { usdc: number; yes: number; no: number }>();

  for (const t of trades) {
    fees += t.fee;
    if (!onCurve(t.user)) {
      parlayTrades++;
      continue;
    }
    if (team.has(t.user)) {
      teamTrades++;
      continue;
    }
    const w = byWallet.get(t.user) ?? { trades: 0, volume: 0, pnl: 0, brier: [], settled: 0 };
    w.trades++;
    w.volume += Math.abs(t.usdc);
    byWallet.set(t.user, w);
    const key = `${t.user}:${t.market}`;
    const p = positions.get(key) ?? { usdc: 0, yes: 0, no: 0 };
    p.usdc += t.usdc;
    p.yes += t.yes;
    p.no += t.no;
    positions.set(key, p);
    const round = markets.get(t.market)!;
    // A buy: USDC out, one side's tokens in. Its price is what it paid per token, fee included.
    if (round.outcome && t.usdc < 0) {
      const up = t.yes > 0;
      const tokens = up ? t.yes : t.no;
      if (tokens > 0) {
        const price = -t.usdc / tokens;
        const won = (round.outcome === "up") === up ? 1 : 0;
        w.brier.push((price - won) ** 2);
        w.settled++;
      }
    }
  }
  for (const [key, p] of positions) {
    const [wallet, market] = key.split(":");
    const round = markets.get(market)!;
    if (!round.outcome) continue;
    byWallet.get(wallet)!.pnl += p.usdc + (round.outcome === "up" ? p.yes : p.no);
  }

  const counted = trades.filter((t) => onCurve(t.user) && !team.has(t.user));
  const leaders = [...byWallet.entries()]
    .map(([wallet, w]) => ({
      wallet,
      trades: w.trades,
      volume: w.volume / 1e6,
      pnl: w.pnl / 1e6,
      brier: w.brier.length >= 1 ? w.brier.reduce((a, b) => a + b, 0) / w.brier.length : null,
      settledTrades: w.settled,
    }))
    .sort((a, b) => b.pnl - a.pnl || b.volume - a.volume);
  const times = counted.map((t) => t.time).filter(Boolean);
  return {
    traders: byWallet.size,
    trades: counted.length,
    volume: counted.reduce((s, t) => s + Math.abs(t.usdc), 0) / 1e6,
    fees: fees / 1e6,
    parlayTrades,
    teamTrades,
    firstTrade: times.length ? Math.min(...times) : null,
    lastTrade: times.length ? Math.max(...times) : null,
    leaders,
    recent: counted
      .sort((a, b) => b.time - a.time)
      .slice(0, 15)
      .map((t) => {
        const r = markets.get(t.market)!;
        const up = t.usdc < 0 ? t.yes > 0 : t.yes < 0;
        return { signature: t.signature, time: t.time, wallet: t.user, symbol: r.symbol, side: up ? "up" : "down", usdc: Math.abs(t.usdc) / 1e6, level: r.level };
      }),
    scanned,
  };
}
