# Integrations

Every system Strike talks to, what it is for, how it is configured and what happens when it fails. All
of them are active on devnet today.

| Integration | Category | Purpose | Config | Key files |
|---|---|---|---|---|
| Solana | Chain | Runs the Strike program; every trade, round and claim is a Solana transaction | `RPC_URL` (keeper, server), `NEXT_PUBLIC_RPC_URL` (browser) | `programs/strike`, `sdk/src` |
| Predict pm-AMM | Protocol | Prices Up and Down for every round; holds traders' collateral | Program id in `deployments/devnet.json` | `programs/strike/src/instructions/open_round.rs`, `settle_round.rs`, `recycle_round.rs`, `sdk/src/pmAmm.ts` |
| Pyth receiver | Oracle (on-chain) | Holds verified `PriceUpdateV2` accounts that Strike reads | Feed ids per asset in the `Asset` accounts | `programs/strike/src/oracle.rs` |
| Pyth Hermes | Oracle (off-chain) | Serves signed price updates and live prices | `PYTH_API_KEY` | `keeper/src`, `app/app/api/prices`, `app/app/api/history`, `app/app/api/vol` |
| Phoenix | Perps (read only) | Reads a wallet's perp positions to size a hedge | None | `app/app/api/phoenix/route.ts`, `sdk/src/hedge.ts` |
| Solana Actions | Distribution | Bet on any live round from a Blink | None | `app/app/api/actions/bet/route.ts`, `app/app/actions.json/route.ts` |
| Model Context Protocol | AI agents | Agents list rounds and prepare unsigned bets and level rounds | `STRIKE_URL` | `mcp/src/index.ts`, `mcp/src/rounds.ts` |
| Solana Wallet Adapter | Wallets | Connects Phantom, Solflare and others; the wallet signs | None | `app/components` |
| Vercel | Hosting | Serves the app and its API routes | Project root `app` | `app/` |
| GitHub Actions | CI and keeper | Builds and tests every push; runs the hosted keeper | Secrets `KEEPER_KEYPAIR`, `PYTH_API_KEY`, `RPC_URL`, `ALERT_WEBHOOK_URL` | `.github/workflows/ci.yml`, `.github/workflows/keeper.yml` |
| Doppler | Secrets | Holds local secrets | `doppler run --project strike --config dev -- <cmd>` | none in the repo |

## Solana RPC

- **Data flow:** the app's route handlers read round, asset and pool accounts and cache the board for
  5 s; the browser sends signed transactions through the wallet's connection.
- **Fallback:** an empty `RPC_URL` falls back to the public devnet RPC (`https://api.devnet.solana.com`).
- **Retries:** the keeper retries transient failures (blockhash expiry, 429, reset, timeout) three times
  with a growing delay (`keeper/src/retry.ts`). The public RPC rate-limits; a dedicated RPC URL removes
  most retries.

## Predict pm-AMM

- **Data flow:** `open_round` calls `initialize_market` and seeds the pool with the treasury PDA as
  signer. Traders swap and claim directly on the pm-AMM. `settle_round` resolves the market by CPI and
  `recycle_round` claims the treasury's LP residuals.
- **Checks:** the CPI target is `Program<'info, PmAmm>`; the market account is derived from the round's
  market id, which includes a salt so it cannot be taken in advance.
- **Verify:** `cargo test -p strike` runs against the real pm-AMM binary in LiteSVM.

## Pyth

- **On-chain:** Strike accepts a `PriceUpdateV2` only if it is owned by the Pyth receiver, fully
  verified (`VerificationLevel::Full`), for the round's feed, and is the first update at or after the
  time asked for: `prev_publish_time < ts <= publish_time`.
- **Off-chain:** the keeper asks Hermes for the update at the exact hour, posts it, then sends the Strike
  instruction in the same run. The app's `/api/prices` and `/api/vol` call Hermes with the server-side key.
- **Failure:** if Hermes has no update yet, the keeper tries again on its next 15 s tick. If an open
  cannot happen within 120 s of the hour, the round is skipped, not opened late.
- **Key handling:** `PYTH_API_KEY` is server-only; it never reaches the browser.

## Phoenix

- **Data flow:** `GET /api/phoenix?wallet=…` reads the wallet's open perp positions. `sdk/src/hedge.ts`
  turns a position into the bet that repays a 1% move against it over the hour.
- **Failure:** a wallet Phoenix does not know returns no positions; a timeout (8 s) or error returns 502 and
  the panel says Phoenix could not be reached. Nothing is sent either way.

## Solana Actions (Blinks)

- **Data flow:** `GET /api/actions/bet?symbol=SOL` describes the live round and its two buttons. `POST`
  simulates the swap and returns an unsigned transaction with the minimum output 2% under the simulated
  amount; the user's wallet signs it.
- **Verify:** open the GET URL; the JSON follows the Actions spec. A transaction made this way is linked in
  [JUDGES.md](JUDGES.md).

## Model Context Protocol

- **Tools:** `list_live_rounds`, `list_settled_rounds`, `prepare_bet`, `prepare_level_round`.
- **Data flow:** the server calls the public Strike API at `STRIKE_URL` and returns unsigned transactions.
  It holds no key.
- **Verify:** `pnpm -F @strike/mcp test`; setup in [mcp/README.md](mcp/README.md).

## GitHub Actions keeper

- **What it does:** runs the keeper loop on a schedule and opens, settles, recycles and advances whatever
  is due.
- **Alerts:** if `ALERT_WEBHOOK_URL` is set, failures are posted to it (`keeper/src/alerts.ts`).
- **Treasury floor:** the planner opens a round only if the treasury can pay its rent and seed, and
  15-minute and volatility rounds must leave hourly rounds a reserve (`keeper/src/plan.ts`).

## Environment variables

See [`.env.example`](.env.example) for every variable with a description. Only the keeper needs
`KEEPER_KEYPAIR`; only the app needs `FAUCET_SECRET_KEY`; both need `PYTH_API_KEY`.

## Not integrated

No database, analytics store or indexer: every number the app shows is read from the chain. An indexer is
the planned replacement for the full account scan once rounds number in the thousands.
