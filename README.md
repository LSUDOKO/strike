# Strike

[![CI](https://github.com/LSUDOKO/strike/actions/workflows/ci.yml/badge.svg)](https://github.com/LSUDOKO/strike/actions/workflows/ci.yml)

Hourly crypto Up/Down markets on Solana that settle themselves.

Every hour Strike opens one market per asset (SOL, BTC and ETH on devnet today): *will the price at the
end of the hour be above the price at the start?* Each market trades on the
[Predict pm-AMM](https://github.com/sparkfun-labs/pm-amm) and is resolved on-chain by the Strike program
from a signed Pyth price. No person picks the strike, the closing price or the result.

**Live on devnet: [strike-phi-sooty.vercel.app](https://strike-phi-sooty.vercel.app)**

> Built for the Solana Perps and Prediction Markets hackathon (December 2026). Running on devnet; every
> claim below links to code or a devnet transaction in [JUDGES.md](JUDGES.md).

## Why

Short-dated Up/Down markets are a popular format, but on Solana:

- an order book needs a market maker for every hourly market, and few exist;
- a pm-AMM market can only be resolved by its creator. The pm-AMM docs list this as open: "Resolution is
  manual… There is no oracle."

Strike is that missing resolver: a program that owns each market's authority and can only resolve it
the way the Pyth price says.

## How a round works

| Step | Who | What happens on-chain |
|---|---|---|
| Open | anyone, within 120 s of the hour | Strike reads the first Pyth update published at or after `t0`, stores it as the strike, creates a pm-AMM market whose authority is Strike's treasury PDA, and seeds it with 50 mUSDC. Given a second, fresh Pyth update the pool opens at the fair price for the move since `t0` (20% to 80%); without one, at 50% |
| Trade | traders | Swap USDC for Up (pm-AMM YES) or Down (pm-AMM NO), or sell back, until the hour ends; 2% fee, half to the pm-AMM protocol, half to Strike's treasury |
| Settle | anyone | Strike reads the first Pyth update at or after `t0 + 1h`. Up wins if it is above the strike, otherwise Down (a tie is Down). Strike resolves the market by CPI |
| Recycle | anyone | Strike claims the treasury's LP residuals and winnings, returning what is left of the seed to the treasury |
| Claim | winners | pm-AMM `claim_winnings` pays 1 USDC per winning token, before or after recycle |

### The price rule

A price is accepted for a timestamp `ts` only if the `PriceUpdateV2` account is owned by the Pyth
receiver, is fully verified, is for the round's feed, and satisfies
`prev_publish_time < ts <= publish_time`. Exactly one Pyth update meets that for any `ts`, so the opener
and settler cannot shop for a better price. On devnet the strike and close of every round so far were
published at exactly `:00:00`.

### Why opens must be on time

The pool starts at 50% but the strike is the price at `t0`. A round opened at 10:50 would let its opener
buy the side the price had already moved toward, out of the treasury's seed. `open_round` therefore
fails with `OpenWindowClosed` more than 120 s after `t0`; a missed hour is skipped.

## Fair value

Next to the pool's price the app shows a model price: for a price that moves as a driftless lognormal
walk, P(Up) = Φ(ln(S/K) / (σ·√τ)), with S the Pyth price now, K the strike, τ the time left and σ the
hourly volatility of the last eight hours of Pyth prices. The gap between the two tells a trader which side is cheap, and arbitrage of that gap is what keeps
the pool at the right price. The program uses the same idea, linearised, to set a round's opening
price.

## Bet from a link (Solana Actions)

Every live round is a Solana Action, so it can be bet on from a Blink on X or any Actions-aware
wallet without opening the app:

```
https://strike-phi-sooty.vercel.app/api/actions/bet?symbol=SOL
```

`GET` describes the round and offers Bet Up and Bet Down; `POST` simulates the swap and returns an
unsigned transaction with the minimum output set 2% under the simulated amount.

## For AI agents (MCP)

`mcp/` is an MCP server with three tools: list the live rounds with pool and model odds, list results,
and prepare an unsigned bet. It holds no key; the wallet's owner signs. See [mcp/README.md](mcp/README.md).

## Hedging a perp

Phoenix perp traders can hedge an open SOL, BTC or ETH position for the hour. The trade page reads the
wallet's Phoenix positions, shows what a 1% move against the position costs, and fills in a bet on the
other side sized to pay that back if the hour closes against it. It is a downside hedge that pays on the
price at the end of the hour, not on moves inside it.

## Why the pm-AMM

An Up/Down round is the pm-AMM paper's model case: the outcome is the sign of a score (price minus
strike) that moves like a random walk. The dynamic pm-AMM shrinks liquidity as √(T−t), so liquidity
providers lose value evenly through the hour instead of mostly at expiry. The app prices Up as
P = Φ((y − x) / (L₀·√(T − t))) straight from the pool's reserves.

## Trust

- Opening, settling and recycling are permissionless. The keeper is a convenience, not an authority.
- The admin can change the per-round seed, add or pause assets, and withdraw treasury funds. The admin
  cannot pick a strike, a close or an outcome.
- The program is upgradeable, and on devnet its upgrade authority is the deployer key
  `5XPdQGRroRqUycg4rCsLV5ir7owe87jLn7vDGXjkpFqH`. Whoever holds it could ship different rules; on mainnet
  it should move to a multisig or be made immutable with `--final`.
- The treasury is the only liquidity provider when a round opens, so it carries the LP risk.
- A self-review against Trail of Bits' Solana checklist is in [docs/security.md](docs/security.md). It
  found and fixed one liveness issue: round market ids could be taken in advance.

## Economics (devnet, measured)

- Each round locks about 0.028 SOL of rent in pm-AMM accounts that cannot be closed, plus the seed while
  the round runs. Three assets every hour is about 2 SOL a day.
- The treasury earns 1% of every trade. A 5 mUSDC Up bet on the SOL 10:00 round returned 9.437 Up and
  paid the treasury 0.05 mUSDC.
- The keeper stops opening rounds when the treasury cannot pay for another one.

## Repository

| Path | What |
|---|---|
| `programs/strike` | Anchor program: config, assets, `open_round`, `settle_round`, `recycle_round`; LiteSVM tests against the real pm-AMM and Metaplex binaries |
| `sdk` | TypeScript: PDAs, market ids, Anchor client, pm-AMM market decoding, swap and claim builders, Hermes helpers |
| `keeper` | Opens, settles and recycles rounds every 15 s; posts Pyth updates from Hermes |
| `mcp` | MCP server: AI agents list rounds, compare pool and model odds, and prepare unsigned bets |
| `app` | Next.js app: trade the live hour, hedge a Phoenix perp, see positions and claim, browse settled rounds |
| `deployments/devnet.json` | Program, config, treasury and asset addresses |
| `docs/architecture.md` | Components, one round step by step, failure handling, with a diagram |
| `docs/api.md` | Public HTTP API for bots, other sites and agents |
| `docs/operations.md` | Running the keeper and app, costs, monitoring, admin tasks |
| `docs/demo-script.md` | Three-minute demo walkthrough |
| `docs/design.md` | Design spec |
| `docs/security.md` | Security review: checklist coverage, what a stranger can do, findings |

## Run it

Requirements: Rust 1.97 (pinned), Solana CLI 4, Anchor 1.2, Node 22, pnpm 11, a Pyth Hermes API key.

```sh
pnpm install
anchor build && cargo test -p strike   # program and its 46 tests
pnpm -r test                           # sdk and keeper tests

# keeper on devnet; KEEPER_KEYPAIR defaults to ~/.config/solana/id.json
PYTH_API_KEY=... pnpm -F @strike/keeper start

# app on http://localhost:3000; the Hermes key stays on the server
PYTH_API_KEY=... pnpm -F @strike/app dev
```

Secrets live in Doppler (`doppler run --project strike --config dev -- <command>`); nothing secret is
committed.

## Devnet deployment

| | Address |
|---|---|
| Program | `7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d` |
| Config | `7Aj6r5GvHh93GUVi2izaNdt4a4Ao6xWNnRaNV5WW3AxE` |
| Treasury | `5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs` |
| Collateral (pm-AMM devnet mUSDC) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |

## Limitations

- Settlement is binary at expiry, not a barrier: touching the strike during the hour does not count.
- Rounds the keeper misses by more than two minutes are skipped, not opened late.
- The app reads every round account on each refresh (cached for 5 s); an indexer is needed once rounds
  number in the thousands.

## Credits

Built on [Predict pm-AMM](https://github.com/sparkfun-labs/pm-amm) (MIT) and Pyth price feeds.
MIT licensed.
