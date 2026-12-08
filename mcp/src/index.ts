#!/usr/bin/env -S npx tsx
// MCP server for Strike: lets an AI agent read the live rounds and prepare a bet.
// It talks to the public app API and never holds a key: bets come back as unsigned transactions.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { liveRounds, type Board } from "./rounds.js";

const BASE = (process.env.STRIKE_URL ?? "https://strike-phi-sooty.vercel.app").replace(/\/$/, "");
const get = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return (await res.json()) as T;
};
const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

const server = new McpServer({ name: "strike", version: "0.1.0" });

server.tool("list_live_rounds", "Strike's open hourly Up/Down rounds on Solana devnet: strike, time left, pool odds, live price and model fair value.", {}, async () => {
  const [board, prices, vols] = await Promise.all([
    get<Board>("/api/board"),
    get<Record<string, { price: number }>>("/api/prices"),
    get<Record<string, number | null>>("/api/vol"),
  ]);
  return text(liveRounds(board, prices, vols, Math.floor(Date.now() / 1000)));
});

server.tool("list_settled_rounds", "Recently settled Strike rounds with strike, close and result.", { limit: z.number().int().min(1).max(50).default(10) }, async ({ limit }) => {
  const board = await get<Board>("/api/board");
  return text(board.rounds.filter((r) => r.outcome !== null).slice(0, limit).map(({ symbol, t0, strike, settle, outcome }) => ({ symbol, t0, strike, close: settle, outcome })));
});

server.tool(
  "prepare_bet",
  "Builds an unsigned Solana transaction that bets test USDC on Up or Down in the live round. The wallet's owner must sign and send it; nothing is signed here.",
  { symbol: z.enum(["SOL", "BTC", "ETH"]), side: z.enum(["up", "down"]), amount: z.number().positive().max(1000), wallet: z.string().min(32).max(44) },
  async ({ symbol, side, amount, wallet }) => {
    const res = await fetch(`${BASE}/api/actions/bet?symbol=${symbol}&side=${side}&amount=${amount}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ account: wallet }),
    });
    return text(await res.json());
  },
);

server.tool(
  "prepare_level_round",
  "Builds unsigned Solana transactions that open a new Strike market: will SYMBOL close above a price level at an hour you pick, up to a day ahead? The level is the live Pyth price moved by offsetPct (25 bps steps, within ±20%), the pool opens at its fair price and Pyth settles it on-chain. Any wallet can open one; it pays about 0.035 devnet SOL of rent and the treasury seeds the pool. Sign and send the transactions in order.",
  {
    symbol: z.enum(["SOL", "BTC", "ETH"]),
    offsetPct: z.number().min(-20).max(20).describe("Level relative to the live price, in percent: -1 is 1% below, 0.5 is 0.5% above"),
    hoursAhead: z.number().int().min(1).max(24).describe("Ends at the top of the hour this many hours after the current one"),
    wallet: z.string().min(32).max(44),
  },
  async ({ symbol, offsetPct, hoursAhead, wallet }) => {
    const offsetBps = Math.round((offsetPct * 100) / 25) * 25;
    const endTs = (Math.floor(Date.now() / 3_600_000) + hoursAhead) * 3600;
    const res = await fetch(`${BASE}/api/level`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ account: wallet, symbol, offsetBps, endTs }),
    });
    return text({ offsetBps, endTs, ...((await res.json()) as object) });
  },
);

await server.connect(new StdioServerTransport());
