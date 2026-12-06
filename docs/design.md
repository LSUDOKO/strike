# Strike design

## Product

Strike runs **hourly Up/Down markets** for crypto assets (SOL, BTC, ETH at launch) on Solana.
Each round asks one question: *will the asset's Pyth price at the end of the hour be higher than at the
start?* Rounds trade on the [Predict pm-AMM](https://predict-pm-amm.dev/) and settle on-chain from Pyth,
with no human resolver.

Users: crypto traders who want a cheap, short, binary view on price; perp traders who want a downside
hedge sized to an open position.

## Round lifecycle

| Step | Who | What happens on-chain |
|---|---|---|
| Open | anyone (keeper in practice), at most `MAX_OPEN_DELAY_SECS` (120 s) after `t0` | Strike reads the first Pyth update at or after `t0`, stores it as the strike, creates a pm-AMM market whose authority is Strike's treasury PDA, and seeds it with `seed_usdc` at 50% |
| Trade | users | Users swap USDC ↔ UP (pm-AMM YES) / DOWN (pm-AMM NO) directly on the pm-AMM until `t0 + round_secs` |
| Settle | anyone | Strike reads the first Pyth update at or after `end_ts`; UP wins if settle price > strike, otherwise DOWN; Strike resolves the pm-AMM market by CPI |
| Claim | users | Winners call pm-AMM `claim_winnings`: 1 USDC per winning token |
| Recycle | anyone | Strike withdraws its LP position and claims its winnings, returning collateral to the treasury |

### Price rule (deterministic, no cherry-picking)

A price update is accepted for timestamp `ts` only if all hold:

- the account is a `PriceUpdateV2` owned by the Pyth receiver program;
- `verification_level == Full`;
- `feed_id` equals the round's asset feed;
- `prev_publish_time < ts <= publish_time`, which identifies the single first update at or after `ts`.

Ties (settle price == strike, after normalising exponents) resolve DOWN.

## On-chain accounts (Strike program)

| Account | Seeds | Fields |
|---|---|---|
| `Config` | `["config"]` | `admin`, `collateral_mint`, `seed_usdc: u64`, `round_secs: i64`, `bump`, `treasury_bump` |
| Treasury | `["treasury"]` | system-owned, no data; holds SOL for rent, owns the USDC ATA; signs pm-AMM CPIs |
| `Asset` | `["asset", feed_id]` | `feed_id: [u8; 32]`, `symbol: [u8; 8]`, `active: bool`, `bump` |
| `Round` | `["round", feed_id, t0.to_le_bytes()]` | `feed_id`, `t0`, `end_ts`, `pm_market`, `market_id`, `strike_price: i64`, `strike_expo: i32`, `strike_publish_time`, `settle_price: i64`, `settle_expo: i32`, `settle_publish_time`, `outcome: u8` (0 open, 1 up, 2 down), `status: u8` (0 open, 1 settled, 2 recycled), `bump` |

pm-AMM `market_id` = first 8 bytes (little-endian u64) of `sha256("strike" || feed_id || t0_le || salt_le)`.
The opener picks the salt. pm-AMM derives a market's address from its id alone, so an id that could be
predicted could be taken before the round opens; with a salt it cannot, and a taken id is answered with
another salt. The round stores the id, and clients read it from there.

## Off-chain

- **SDK** (`sdk/`): PDAs, `marketIdFor`, Anchor client, Pyth posting helper (Hermes → Pyth receiver).
- **Keeper** (`keeper/`): every 15 s, opens the current round per active asset inside its open window
  (5–100 s after `t0`), settles and recycles finished rounds, and stops opening when the treasury cannot
  pay for another round. Holds no special power: every instruction it sends is permissionless.
- **Web app** (`app/`): live-hour trading, positions and claims, settled rounds with their Pyth prices.
  Chain reads and the Hermes API key stay in server route handlers.

## Why the pm-AMM

An Up/Down round is the pm-AMM paper's model case: the outcome is the sign of a score (price minus
strike) that moves like a random walk. The dynamic pm-AMM withdraws liquidity as √(T−t), so LP losses
to arbitrage stay uniform through the hour instead of spiking at expiry. Starting every round at the
money (50%) also keeps `deposit_liquidity` well under the compute limit (pm-amm#12).

## Trust and limits

- Opening and settling are permissionless; the admin can only change `seed_usdc`, add or pause assets,
  and withdraw treasury funds. The admin cannot pick an outcome. Qualifier: the program is upgradeable
  and its upgrade authority (the deployer key on devnet) could ship different rules; on mainnet it moves
  to a multisig or is made immutable.
- A late open would seed a 50% pool after the price has moved from the strike, giving the opener the
  treasury's seed; `open_round` refuses opens more than 120 s after `t0`.
- Settlement is binary at expiry, not a barrier.
- Strike's treasury is the only LP at open, so it carries LP risk on every round.
