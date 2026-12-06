# Strike

Hourly crypto up/down prediction markets on Solana that settle themselves.

Strike opens markets like "Will SOL be above $X at 15:00 UTC?" every hour, prices them on the
[Predict pm-AMM](https://predict-pm-amm.dev/), and settles each one on-chain from a Pyth price, without
a human resolver.

> Status: work in progress, built during the Solana Perps and Prediction Markets hackathon
> (December 2026). Nothing below the "Built so far" line is claimed until it links to code or a
> transaction.

## Problem

Short-dated up/down markets are a headline format on prediction apps (World's homepage opens with
"Trending Up & Down"), but on Solana:

- order books need a market maker for every hourly market, and few exist;
- pm-AMM markets can only be resolved by their creator. The pm-AMM docs list this as an open problem:
  "Resolution is manual… There is no oracle."

## How it works

1. A keeper opens a market every hour per asset (SOL, BTC, ETH), with a strike near the current price.
2. The market's authority is a PDA of the Strike program, so no person can resolve it.
3. The seed price is the fair probability P = Φ(ln(S/K) / (σ√T)), with σ from recent volatility.
4. After expiry, anyone calls `settle`: the program reads a Pyth price published inside a fixed window
   after expiry and resolves YES or NO.
5. Winners claim 1 USDC per winning token through the pm-AMM.

## Why the pm-AMM

"Price minus strike" is the Gaussian score case the pm-AMM paper is built for, and its dynamic form
withdraws liquidity as √(T−t), which matches the time decay of a short-dated binary. An order book has
no market maker for hourly markets; LMSR and constant-product pools lose LP value unevenly and almost
entirely at expiry.

## Why Solana

Sub-second blocks and cheap transactions make hourly markets (create, trade, settle, claim) affordable;
Pyth prices land on-chain for the settle instruction.

## Built so far

Nothing yet. Each item will link to its code and a devnet or mainnet transaction. See [JUDGES.md](JUDGES.md).

## Limitations

- pm-AMM `deposit_liquidity` can exceed the compute limit for pools far from 50%
  ([pm-amm#12](https://github.com/sparkfun-labs/pm-amm/issues/12)), so strikes are set near the money.
- Settlement is binary at expiry, not a barrier: it does not pay if the price only touched the strike
  during the hour.

## Credits

Built on [Predict pm-AMM](https://github.com/sparkfun-labs/pm-amm) (MIT) and Pyth price feeds.
RPC: Helius, OrbitFlare.
