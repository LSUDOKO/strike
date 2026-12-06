# Strike app

The web app for Strike: trade the live hour, hedge a Phoenix perp, sell or claim positions, and check
every settled round against its Pyth prices. Next.js 16 (App Router), Tailwind v4, Solana wallet
adapter.

## Run

```sh
pnpm install                                   # from the repo root
pnpm -F @strike/sdk build                      # the app imports the SDK's build
PYTH_API_KEY=... pnpm -F @strike/app dev       # http://localhost:3000
```

| Variable | Where | Purpose |
|---|---|---|
| `PYTH_API_KEY` | server only | Hermes key for `/api/prices`. Never give it a `NEXT_PUBLIC_` name |
| `NEXT_PUBLIC_RPC_URL` | browser | Solana RPC for the wallet's transactions. Defaults to public devnet |
| `RPC_URL` | server | RPC for `/api/board`. Defaults to public devnet |

## Pages

| Route | What |
|---|---|
| `/` | The live round per asset: question, hour dial, bet panel with an exact quote, Phoenix hedge panel |
| `/portfolio` | The wallet's positions: sell before the hour ends, claim after it settles |
| `/rounds` | Settled rounds with strike, close, Pyth publish times and explorer links |

## Server routes

| Route | Reads |
|---|---|
| `GET /api/board` | Config, assets, rounds, treasury balances and each round's pm-AMM pool (cached 5 s) |
| `GET /api/prices` | Latest Hermes price per asset, with the server-side key |
| `GET /api/phoenix?wallet=` | The wallet's open Phoenix perp positions (Solana mainnet) |
| `GET, POST /api/actions/bet?symbol=` | Solana Action: describes the live round, returns an unsigned bet transaction |
| `GET /api/vol` | Hourly volatility per asset from Pyth, for the model fair value |
| `GET /api/health` | 200 when this hour's rounds exist and the treasury has runway, 503 with the reason otherwise |
| `POST /api/faucet` | Devnet only: asks the pm-AMM faucet for test USDC |

## How trades are built

The browser builds every transaction with `@strike/sdk/browser` and the wallet signs it. Before a buy or
a sale the app simulates the swap (`lib/tx.ts` `quoteSwap`) and sets the minimum output 2% under the
simulated amount, so the number shown is the number the pool will pay or the trade is rejected.

## Checks

```sh
pnpm -F @strike/app lint    # eslint and tsc
pnpm -F @strike/app test    # vitest: formatting, token decoding, error messages
pnpm -F @strike/app build
```

`AGENTS.md` tells coding agents to read the bundled Next.js docs before changing code: this Next.js
version differs from older ones.
