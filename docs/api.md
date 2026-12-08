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
| `GET /api/stats` | Traders, trades, volume and fees read from the treasury's history, plus a leaderboard by profit and Brier score. Cached 10 min |
| `POST /api/level` with `{ account, symbol, offsetBps, endTs }` | Unsigned transactions (base64, send in order) that open a level round: see below |
| `GET /api/vault?owner=` | The house vault's value, share price, idle and deployed USDC, and the owner's shares |
| `POST /api/vault` with `{ account, action: "deposit" \| "withdraw", amount }` | An unsigned vault deposit (mUSDC) or withdrawal (shares) |
| `POST /api/faucet` with `{ wallet }` | Test USDC, plus 0.06 devnet SOL if the wallet has under 0.03 |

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

## Open your own market at a level

Anyone can open a Strike market, not only the keeper: "will SOL close above $X at 18:00 UTC?", for any
level within 20% of the live price on a 25 bps grid, ending on any hour up to a day ahead. The opener
posts a fresh Pyth price, the program sets the level from it, opens the pool at the model's fair price
(it refuses levels the pool cannot price, outside 5–95%), and the treasury seeds the liquidity. At the
end the keeper, or anyone, settles it from the signed Pyth price at that hour. The opener pays about
0.035 devnet SOL of rent and nothing else.

```ts
const endTs = (Math.floor(Date.now() / 3_600_000) + 3) * 3600; // three hours out, on the hour
const res = await fetch(`${base}/api/level`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ account: wallet.publicKey.toBase58(), symbol: "SOL", offsetBps: -100, endTs }),
});
const { transactions } = await res.json(); // Pyth post, open_level_round, account cleanup
for (const tx of await wallet.signAllTransactions(transactions.map((t) => VersionedTransaction.deserialize(Buffer.from(t, "base64"))))) {
  await connection.confirmTransaction(await connection.sendRawTransaction(tx.serialize()));
}
```

With the SDK, `levelRoundProblem(offsetBps, endTs, now)` says why a level would be refused, `levelOffsets(secs)`
lists the levels that can open, and `client.openLevelRoundIx(...)` builds the instruction for a Pyth
`PriceUpdateV2` account you posted yourself.

For typed access and transaction builders use [`@strike/sdk`](../sdk/README.md); for AI agents, the
[MCP server](../mcp/README.md).
