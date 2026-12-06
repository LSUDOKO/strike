# Claim → evidence

Every claim in the README, where it lives in the code, and how to check it. A row is added only when
the feature works. Transaction links open the Solana Explorer on devnet.

The SOL round of 6 Dec 2026, 10:00–11:00 UTC, is followed through its whole life below.

| Claim | Code | Verify |
|---|---|---|
| Strike is deployed on devnet | `programs/strike/src/lib.rs` | Program [`7Gc2s5Tx…`](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d?cluster=devnet) |
| A round opens with the first Pyth update at or after the hour as its strike | `open_round.rs` `handle_open_round`, `oracle.rs` `first_price_at_or_after` | [VAA verification](https://explorer.solana.com/tx/DYqhbGwLr1GZi71HATbFBW1YWjUsR3Cp11gRjzv5FktHAkmwaVaJydD9hC9Z8v6dQqZpY3yjfGiHU9zHMKghHfu?cluster=devnet), [open_round](https://explorer.solana.com/tx/65BkbfzP5TzRXqxhPBVqDb5T6WA8dntMCLcjfrMjbRCbnXFYcNfZH6EnugdT5GYtRKjvxJSw6YmtyR9iUgj1dc5J?cluster=devnet); strike 59.3743 published 10:00:00. Tests `open_round_creates_market_owned_by_treasury`, `open_round_rejects_stale_strike` |
| The pm-AMM market's authority is Strike's treasury PDA, not a person | `open_round.rs` CPI `initialize_market` signed with `TREASURY_SEED` | [Market `67VZpzev…`](https://explorer.solana.com/address/67VZpzevxwTBU2UwfNxUGQNSnCvFU1hwN2ZiVwByD6st?cluster=devnet): authority `5Q1oELkb…` (treasury). Test `anyone_can_settle_but_not_resolve_directly` |
| Rounds cannot be opened late | `open_round.rs` `MAX_OPEN_DELAY_SECS` check | Tests `open_round_accepts_open_at_delay_cap`, `open_round_rejects_open_after_delay_cap` |
| Traders buy Up and Down on the pm-AMM; the treasury earns 1% | `sdk/src/pmAmm.ts` `swapIxs` | [5 mUSDC Up buy](https://explorer.solana.com/tx/4QhpTCzQy4upXzQbKU5Gpo8fM4cBHm2nhGdyuEoWkQ8VqyxLj3pcbZQ4UnVsWr6gKYjng4D1GjQQ4ntam2pd5ZmD?cluster=devnet): 9.437129 Up out, 0.05 mUSDC to the treasury, P(Up) 0.500 → 0.538 |
| Anyone settles from the first Pyth update at or after the end | `settle_round.rs` `handle_settle_round` | [VAA verification](https://explorer.solana.com/tx/5qz9MCxkq6QpgU5wq2XhCELsVeN41k1UQFgSdVHrWXjPQkVKCNwufERkcenLb2ehbgCHc2P434igDPNV581TCxvu?cluster=devnet), [post update + settle_round](https://explorer.solana.com/tx/2zp7HWM2XjCgtb9DMbgtwEfzvw95wbHrC8e3woT4y45JJCjCx25DfYSUjJRFG2CGbLwmjLGU7x2BiYeYA54n1Qf3?cluster=devnet); close 59.8448 published 11:00:00, result Up. Tests `settle_up_when_price_rises`, `settle_down_when_price_falls`, `tie_settles_down`, `settle_with_not_first_update_fails`, `settle_with_wrong_feed_fails` |
| Recycle returns the seed's remainder to the treasury | `recycle_round.rs` `handle_recycle_round` | [recycle_round](https://explorer.solana.com/tx/5JqwVnhy1guDHS226r1Ri5MRbwJwd8dzqMHivmkz7Puw1Kx3HmYcALjpQnoVmojSznv8TpdcLHswPYojcqi37Jx5?cluster=devnet). Tests `recycle_returns_collateral_to_treasury`, `untraded_round_settles_and_recycles` |
| Winners claim 1 USDC per winning token, even after recycle | `sdk/src/pmAmm.ts` `claimIx` | [claim_winnings](https://explorer.solana.com/tx/22SfFJEidRnWjgDJam7b5MkLrZXTouxmMbCd8EWkwzpYa9HMN1QThnMartqof3DR8E1aoFAuv61sq3uZRcxRUpaS?cluster=devnet): 9.437129 mUSDC paid, Up account closed. Test `winner_can_claim_after_recycle` |
| The round's on-chain record | `state.rs` `Round` | [Round `ARH54YPY…`](https://explorer.solana.com/address/ARH54YPYJjJTkZgJPx6gEkao9jYih1tDS8r7DdPMeiAT?cluster=devnet) |
| The admin cannot pick an outcome; only Strike's program can resolve | `settle_round.rs`; admin instructions in `update_config.rs`, `add_asset.rs`, `set_asset_active.rs`, `withdraw_treasury.rs` | Tests `anyone_can_settle_but_not_resolve_directly`, `non_admin_cannot_update_config`, `non_admin_cannot_withdraw_treasury`. Qualifier: the upgrade authority (README, Trust) |
| The keeper only sends permissionless instructions and skips what it cannot afford | `keeper/src/plan.ts` `planActions` | `pnpm -F @strike/keeper test` (planner cases incl. backlog, treasury floor and open window) |
| The app quotes exact payouts by simulating the swap | `app/components/trade-panel.tsx` | Run the app, connect a devnet wallet, enter an amount: the quote loses "(estimate)" |
| Perp traders get a hedge sized from their Phoenix position | `sdk/src/hedge.ts` `suggestHedge`; `app/app/api/phoenix/route.ts`; `app/components/hedge-panel.tsx` | `pnpm -F @strike/sdk test` (`hedge.test.ts`: long → Down, short → Up, sized to repay a 1% move) |
| The Hermes API key never reaches the browser | `app/app/api/prices/route.ts` | `grep -r PYTH_API_KEY app/components app/lib/hooks.ts` finds nothing |

Test suites: `cargo test -p strike` (41), `pnpm -F @strike/sdk test` (16), `pnpm -F @strike/keeper test` (13).
