# Public API

Base URL: `https://strike-phi-sooty.vercel.app` (devnet). The read endpoints need no key and allow any
origin, so another site, a bot or an agent can call them from a browser.

| Endpoint | Returns |
|---|---|
| `GET /api/board` | `roundSecs`, `collateralMint`, `treasury`, `assets[]`, and `rounds[]`: `symbol`, `t0`, `endTs`, `status` (open, settled, recycled), `outcome`, `strike`, `settle`, their Pyth publish times, `pUp` (pool odds), and the round, market, mint and vault addresses. Cached 5 s |
| `GET /api/prices` | Latest Pyth price per asset: `{ SOL: { price, publishTime }, ... }` |
| `GET /api/vol` | Hourly volatility per asset from the last eight hours of Pyth prices, for the model fair value |
| `GET /api/health` | `200` or `503` with `problems[]`, `liveRounds`, `treasurySol`, `runwayHours` |
| `GET /api/actions/bet?symbol=SOL` | Solana Action metadata for the live round |
| `POST /api/actions/bet?symbol=SOL&side=up&amount=5` with `{ "account": "<wallet>" }` | An unsigned bet transaction (base64) with a 2% slippage floor, per the Solana Actions spec |
| `GET /api/phoenix?wallet=` | The wallet's open Phoenix perp positions |

## Example: find mispriced rounds

```ts
const base = "https://strike-phi-sooty.vercel.app";
const [board, prices, vols] = await Promise.all(["board", "prices", "vol"].map((p) => fetch(`${base}/api/${p}`).then((r) => r.json())));
const now = Date.now() / 1000;
for (const r of board.rounds.filter((r) => r.status === "open" && now < r.endTs)) {
  const z = Math.log(prices[r.symbol].price / r.strike) / (vols[r.symbol] * Math.sqrt((r.endTs - now) / 3600));
  console.log(r.symbol, "pool", r.pUp, "z-score of the move", z.toFixed(2));
}
```

For typed access and transaction builders use [`@strike/sdk`](../sdk/README.md); for AI agents, the
[MCP server](../mcp/README.md).
