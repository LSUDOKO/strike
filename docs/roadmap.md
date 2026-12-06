# Roadmap

What would make Strike ready for real money, in the order we would build it. Each item says why it
matters and what it rests on.

## Before mainnet

1. **Finish the fair-price open.** `open_round` now prices the pool from a second Pyth update, with a
   fixed 0.6% hourly volatility. Still to do: make the fresh price mandatory, take volatility per asset
   from recent Pyth prices instead of a constant, and widen the 20-80% band once the pm-AMM's compute
   cost away from 50% allows.
2. **Gate `initialize_config` on the upgrade authority**, then move that authority to a multisig.
3. **A keeper that cannot miss an hour.** Two independent keepers (the GitHub Actions run and one
   always-on host); the instructions are idempotent, so duplicates fail harmlessly.
4. **Independent audit** of the program and of how it uses the pm-AMM.

## Liquidity

5. **Outside liquidity providers.** Today the treasury is the only LP. The pm-AMM paper (Moallemi and
   Robinson, "pm-AMM: A Uniform AMM for Prediction Markets", Paradigm, 2024) shows the dynamic pool
   loses value to arbitrage at a constant expected rate in time, which is what makes an hourly LP
   product priceable: a vault that deposits into each round and takes the treasury's fee share.
6. **Seed size from volume.** Seed more where the last rounds traded more; a fixed 50 USDC is thin, and
   price impact grows as the hour runs out because liquidity scales with √(T−t).

## Product

7. **More horizons and assets**: 15-minute and daily rounds use the same program (`round_secs` per
   asset), and any Pyth feed can be an asset, including equities and FX during market hours.
8. **One-click hedge from Phoenix**: build the Phoenix order and the Strike bet in one transaction.
9. **An indexer** for history, volume and P&L per wallet, replacing the full account scan.
10. **Limit orders** resting off-chain and filled by the keeper when the pool crosses them.
