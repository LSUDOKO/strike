# @strike/sdk

TypeScript client for Strike: read rounds, build the permissionless instructions, trade and claim on a
round's pm-AMM market, and size a hedge.

Two entry points:

- `@strike/sdk` for Node (keeper, scripts): everything, including the Anchor client.
- `@strike/sdk/browser` for client-side code: PDAs, market decoding, swap and claim builders and hedge
  sizing, with no Anchor and no Node APIs.

## Read rounds

```ts
import { Connection } from "@solana/web3.js";
import { StrikeClient, decodePmMarket, pmAccounts, upProbability } from "@strike/sdk";

const connection = new Connection("https://api.devnet.solana.com", "confirmed");
const client = new StrikeClient(connection); // read-only without a wallet

for (const { account: round } of await client.fetchRounds()) {
  // Always take the market from the id stored in the round.
  const pm = pmAccounts(BigInt(round.marketId.toString()));
  const market = decodePmMarket((await connection.getAccountInfo(pm.market))!.data);
  console.log(round.t0.toString(), "P(Up)", upProbability(market));
}
```

## Open, settle, recycle

Anyone can send these. `open_round` and `settle_round` need a Pyth `PriceUpdateV2` account holding the
first update at or after the hour's start or end; `fetchUpdateAt` gets that update from Hermes, and the
Pyth receiver SDK posts it (see `keeper/src/tick.ts`).

```ts
import { FEEDS, USDC_MINT, fetchUpdateAt, hexToBytes, randomSalt } from "@strike/sdk";

const feedId = hexToBytes(FEEDS.SOL);
const update = await fetchUpdateAt(FEEDS.SOL, t0, process.env.PYTH_API_KEY!);
// ...post update.data with @pythnetwork/pyth-solana-receiver to get priceUpdateAccount...
const open = await client.openRoundIx(payer, feedId, t0, priceUpdateAccount, USDC_MINT.devnet, randomSalt());
const settle = await client.settleRoundIx(feedId, t0, priceUpdateAccount);
const recycle = await client.recycleRoundIxs(payer, feedId, t0, USDC_MINT.devnet);
```

`randomSalt()` picks the pm-AMM market id for the round. If the open fails because that id is taken,
send it again: a new salt gives a new id.

## Trade and claim

```ts
import { claimIx, swapIxs } from "@strike/sdk/browser";

const keys = { market: pm.market, yesMint: pm.yesMint, noMint: pm.noMint, vault: pm.vault, collateralMint };

// Buy Up with 5 USDC, accepting no less than minOut Up tokens (both in 6-decimal raw units).
const buy = swapIxs(user, keys, "UsdcToYes", 5_000_000n, minOut);
// Sell them back before the hour ends.
const sell = swapIxs(user, keys, "YesToUsdc", upTokens, minUsdc);
// After the round settles: 1 USDC per winning token.
const claim = claimIx(user, keys);
```

`swapIxs` returns the compute-budget instruction, both token-account creations and the swap, in order.
Get `minOut` by simulating the swap first, as `app/lib/tx.ts` `quoteSwap` does: the pool's price moves
with size and with the time left in the hour.

## Hedge sizing

```ts
import { suggestHedge } from "@strike/sdk/browser";

// Long 10 SOL at a $60 mark with P(Up) = 0.5: Down, sized to pay back a 1% drop.
suggestHedge({ symbol: "SOL", size: 10, entryPrice: 58 }, 60, 0.5);
// { side: "down", move: 0.01, loss: 6, usdc: 3.07 }
```

## Develop

```sh
pnpm -F @strike/sdk build      # tsc to dist/
pnpm -F @strike/sdk test       # vitest
pnpm -F @strike/sdk sync-idl   # after `anchor build` changes the program's interface
```
