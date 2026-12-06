# Architecture

![Strike architecture: the keeper drives rounds through the Strike program, which reads Pyth and owns each pm-AMM market; traders use the app, which reads chain state, Hermes and Phoenix, and sends swaps and claims to the pm-AMM.](diagrams/architecture.png)

Source: [`diagrams/architecture.html`](diagrams/architecture.html).

## Components

| Component | Where | Job |
|---|---|---|
| Strike program | `programs/strike` | Owns every round. Opens a round from the first Pyth price at or after the hour, creates the pm-AMM market with its treasury PDA as the authority, settles from the first price at or after the end, and recycles the treasury's liquidity. |
| pm-AMM program | [sparkfun-labs/pm-amm](https://github.com/sparkfun-labs/pm-amm), devnet | Prices Up (YES) and Down (NO) with the dynamic pm-AMM; trades, claims and resolution all go through it. Strike calls it by CPI. |
| Pyth receiver | Pyth, devnet | Holds `PriceUpdateV2` accounts posted from Hermes. Strike accepts only fully verified updates for the round's feed. |
| Keeper | `keeper/` | Every 15 s plans what is due (`plan.ts`), fetches the signed update for the exact hour from Hermes, posts it, and sends `open_round`, `settle_round` or `recycle_round`. Any wallet can do the same; the keeper holds no special power. |
| App | `app/` | Next.js. Route handlers read rounds and pools from devnet (cached 5 s), latest prices from Hermes with the server-side key, and Phoenix positions. The browser builds swaps, sales and claims and the trader's wallet signs them. |
| SDK | `sdk/` | PDAs, market ids, account decoding, instruction builders and hedge sizing, shared by the keeper and the app. `@strike/sdk/browser` excludes Anchor and Node APIs. |

## One round, step by step

1. **t0 + 5 s.** The keeper asks Hermes for the first update published at or after `t0`, posts it to the Pyth receiver, and calls `open_round` with it. Strike checks the update, stores the strike, creates the pm-AMM market, and seeds it with 50 mUSDC at 50% from the treasury.
2. **During the hour.** Traders swap mUSDC for Up or Down on the pm-AMM, or sell back. The fee is 2%, half to the pm-AMM protocol and half to Strike's treasury.
3. **End + 5 s.** The keeper posts the first update at or after the end and calls `settle_round`. Strike compares the close with the strike and resolves the pm-AMM market by CPI, signed by the treasury PDA.
4. **Next tick.** `recycle_round` claims the treasury's LP residuals and winnings back into the treasury.
5. **Any time after settle.** Winners call pm-AMM `claim_winnings` for 1 mUSDC per token.

## Accounts

See [design.md](design.md#on-chain-accounts-strike-program) for `Config`, `Asset`, `Round` and their seeds. Each round maps to one pm-AMM market through
`market_id = u64_le(sha256("strike" || feed_id || t0_le || salt_le)[0..8])`. The opener's salt keeps the id from being
taken in advance (see [security.md](security.md)); the round stores the id and clients read it from there.

## Failure handling

- RPC errors that pass on retry (expired blockhash, 429, timeouts) are retried by the keeper up to three times; program errors are not.
- A round the keeper misses by more than 120 s cannot be opened (`OpenWindowClosed`); the hour is skipped rather than seeded at a stale price.
- The keeper sends the hour's opens first and together, each with a fresh salt, because only opens have a deadline.
- The keeper stops opening rounds when the treasury cannot pay rent and seed for another one.
- If the keeper stops, any wallet can settle and recycle open rounds; the instructions are permissionless.

## Parlays ("let it ride")

A parlay chains 2 or 3 hourly calls, one per hour, starting with the current hour. It has no pool of
its own. Each leg is an ordinary buy in that hour's pm-AMM market, made by a per-parlay PDA.

1. **`create_parlay`.** The owner's stake (≤ 10 mUSDC) moves to the parlay's USDC account, and leg one
   is bought in the current hourly round at the owner's quoted minimum.
2. **`advance_parlay`.** Permissionless; the keeper sends it after each settle and before recycling.
   - A losing leg ends the parlay.
   - A winning leg is claimed, and the whole payout buys the next leg. The next round's address comes
     from the parlay's stored asset and hour, so the caller chooses nothing.
   - The buy happens only inside that round's first 300 s, at no worse than 85% per token.
   - If the round never opened, or the window has passed, the parlay cashes out and keeps the USDC.
3. **`withdraw_parlay`.** Owner only, once the parlay has ended. It pays out the USDC and closes the
   account.

Two winning legs bought near 50% pay about four times the stake, less the 2% fee on each buy. That is
the product of the two fills, with no house edge beyond the pool's own price.
