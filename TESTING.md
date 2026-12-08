# Testing

Strike has 152 automated tests across the program and the four TypeScript packages. All of them pass on
the commit this file was written against, and CI runs them on every push to `main`
([CI workflow](.github/workflows/ci.yml), [runs](https://github.com/LSUDOKO/strike/actions/workflows/ci.yml)).

## Last run

Run locally on 8 December 2026 (Linux, Rust 1.97, Node 22, pnpm 11); SDK suite re-run 9 December 2026
after adding `expectedOutcome` (27 → 29 tests), app suite re-run the same day (17 pass).

| Suite | Command | Files | Tests | Result |
|---|---|---|---|---|
| Program unit tests (oracle maths, level vectors, market ids) | `cargo test -p strike` | `src/**` | 17 | pass |
| Program: admin and access control | `cargo test -p strike --test admin` | `tests/admin.rs` | 8 | pass |
| Program: opening rounds | `--test open_round` | `tests/open_round.rs` | 12 | pass |
| Program: settling rounds | `--test settle_round` | `tests/settle_round.rs` | 10 | pass |
| Program: recycling rounds | `--test recycle_round` | `tests/recycle_round.rs` | 6 | pass |
| Program: 15-minute rounds | `--test short_rounds` | `tests/short_rounds.rs` | 2 | pass |
| Program: volatility rounds | `--test vol_rounds` | `tests/vol_rounds.rs` | 3 | pass |
| Program: level rounds | `--test level_rounds` | `tests/level_rounds.rs` | 6 | pass |
| Program: parlays | `--test parlay` | `tests/parlay.rs` | 8 | pass |
| Program: vault | `--test vault` | `tests/vault.rs` | 6 | pass |
| SDK | `pnpm -F @strike/sdk test` | 6 files | 29 | pass |
| Keeper | `pnpm -F @strike/keeper test` | 3 files | 25 | pass |
| MCP server | `pnpm -F @strike/mcp test` | 1 file | 3 | pass |
| App | `pnpm -F @strike/app test` | 4 files | 17 | pass |
| **Total** | | | **152** | **all pass** |

Lint, type checks and the production build of the app run in CI as well (`pnpm -F <pkg> lint`,
`pnpm -F @strike/app build`).

## How the program is tested

The program tests run in [LiteSVM](https://github.com/LiteSVM/litesvm) against the **real** pm-AMM and
Metaplex program binaries (`programs/strike/tests/fixtures`), with Pyth `PriceUpdateV2` accounts written
directly into the VM. Nothing about the pm-AMM is mocked, so a CPI that the real program would reject
fails the test.

What the tests cover:

| Area | Examples |
|---|---|
| Normal execution | `open_round_creates_market_owned_by_treasury`, `settle_up_when_price_rises`, `settle_down_when_price_falls`, `recycle_returns_collateral_to_treasury`, `winner_can_claim_after_recycle` |
| Access control | `non_admin_cannot_update_config`, `non_admin_cannot_withdraw_treasury`, `anyone_can_settle_but_not_resolve_directly` |
| Oracle handling | `settle_rejects_a_price_update_not_owned_by_pyth`, `settle_with_not_first_update_fails`, `settle_with_wrong_feed_fails`, `open_round_rejects_stale_strike` |
| Timing and state transitions | `open_round_accepts_open_at_delay_cap`, `open_round_rejects_open_after_delay_cap`, `tie_settles_down`, `untraded_round_settles_and_recycles` |
| Griefing and liveness | `open_round_survives_a_squatted_market_id` |
| Mixed-up round kinds | `a_volatility_round_cannot_be_settled_as_directional` |
| Economic edge cases | Parlay compounding, loss, cash-out, late advance and a theft attempt (`tests/parlay.rs`); level rent repaid, treasury reserve, bad levels (`tests/level_rounds.rs`); vault share pricing and the locked treasury withdrawal (`tests/vault.rs`) |
| Shared maths | `level_vectors_match_the_sdk` checks the program and the SDK against the same vectors |

## How the TypeScript is tested

[Vitest](https://vitest.dev) in each package.

- **SDK:** PDAs and market ids match the program, pm-AMM account decoding, swap and claim builders,
  fair-value maths (`fair.test.ts`), hedge sizing (long → Down, short → Up, sized to repay a 1% move),
  level pricing.
- **Keeper:** the planner (`plan.test.ts`) decides what to send for every case it meets: backlog after hours offline,
  treasury floor, open window, opens before settles; retry on transient RPC errors; alerting.
- **MCP:** which rounds are listed as live, and their pool and model odds, including volatility rounds.
- **App:** formatting, health checks, transaction helpers, and the stats computed from treasury history.

## On-chain evidence

Tests prove the rules; devnet transactions prove the deployed program follows them. One round is
followed from open to claim, with every transaction linked, in [JUDGES.md](JUDGES.md).

## Run everything

```sh
pnpm install
cargo test -p strike     # needs the program built once: anchor build
pnpm -r test
```

## Not covered

- No end-to-end browser tests run in CI. The wallet flows (connect, buy, sell, claim) were driven by
  hand in a browser on devnet; the transactions are linked in [JUDGES.md](JUDGES.md).
- Test coverage percentages are not measured.
