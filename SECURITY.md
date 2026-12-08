# Security

Strike is a hackathon project running on **Solana devnet with test USDC only**. It has had an internal
security review, not an independent audit. Do not use it with real funds.

## Reporting a problem

Please open a [private security advisory](https://github.com/LSUDOKO/strike/security/advisories/new)
on this repository rather than a public issue. Include the instruction or endpoint, the accounts
involved and, if you can, a failing test.

## What is protected

| Asset | Where it lives | Who can move it |
|---|---|---|
| Traders' collateral | Each round's pm-AMM market vault | Only pm-AMM swaps, sales and `claim_winnings`, signed by the trader |
| Round outcomes | `Round` accounts and the pm-AMM market's resolution | Only `settle_round`, computed from a verified Pyth update |
| Treasury USDC (seeds and fees) | Treasury PDA token account | The program, for seeding and recycling; the admin through `withdraw_treasury` until the vault exists |
| Vault shares | Vault share mint | Depositors, through `vault_deposit` and `vault_withdraw` |
| Hermes API key | App and keeper servers, Doppler, GitHub secrets | Never sent to the browser |
| Keeper and faucet keys | GitHub secrets, Doppler, Vercel env | Never committed |

## Trust assumptions

- **Pyth** publishes correct prices and the Pyth receiver verifies them. Strike accepts only fully
  verified updates for the round's feed.
- **The pm-AMM program** behaves as published. Strike calls it by CPI through a typed `Program` account.
- **The admin key** can change the seed size, add or pause assets and, until the vault exists, withdraw
  treasury USDC. It cannot choose a strike, a close or an outcome, and it cannot reach traders' collateral.
- **The upgrade authority** (the deployer key on devnet) could deploy different rules. Before real money
  it should be a multisig, or the program made immutable.
- **The keeper** has no special power. Every instruction it sends is permissionless.

## Attack surface

| Surface | Exposure | Bound |
|---|---|---|
| `open_round` | Anyone, with a chosen price update and salt | Only the first update at or after `t0`, within 120 s of `t0`; one round per feed and hour |
| `settle_round` | Anyone, with a chosen price update | Only the first update at or after the end, for the round's feed, owned by the Pyth receiver; the outcome is computed |
| `recycle_round` | Anyone | Accounts derive from the round; pm-AMM checks mints, vault and LP position |
| `advance_parlay` | Anyone, in the next round's first 300 s | Tokens land only in the parlay's own accounts |
| `open_level_round` | Anyone, paying rent | Level within 20% of a fresh Pyth price, 5–95% priceable, treasury reserve of twelve seeds |
| HTTP API (`app/app/api`) | Public | Returns unsigned transactions; the wallet signs. The faucet only funds wallets under 0.03 SOL |
| MCP server | Local agent | Holds no key; prepares unsigned transactions only |

## Method

1. **Manual review** of `programs/strike` against Trail of Bits' six Solana account-model patterns
   (arbitrary CPI, PDA validation, ownership, signer, sysvar, instruction introspection), then of what
   each permissionless instruction lets a stranger do. Full table: [docs/security.md](docs/security.md).
2. **Tests for every finding** and for each access-control rule, run against the real pm-AMM binary in
   LiteSVM ([TESTING.md](TESTING.md)).
3. **Dependency scan** with `pnpm audit --prod` and `cargo audit` on 8 December 2026 (results below).

## Findings

| Finding | Severity | Status | Evidence |
|---|---|---|---|
| A predictable pm-AMM market id let anyone block a round by creating the market first | Medium (liveness) | **Fixed**: the opener supplies a salt | `oracle.rs` `market_id_for`; test `open_round_survives_a_squatted_market_id` |
| A volatility round could be settled as a directional one | Design | **Prevented**: kind and length are in the round's seeds | Test `a_volatility_round_cannot_be_settled_as_directional` |
| `initialize_config` is first come, first served on a fresh deploy | Low (deployment) | Open: initialise in the same sitting as the deploy | [docs/security.md](docs/security.md) |
| Parlay next-leg buys can be sandwiched up to an 85% floor | Low | Accepted: stakes capped at 10 USDC against 50 USDC seeds | [docs/security.md](docs/security.md) |
| Pyth confidence intervals are not checked | Design | Accepted: refusing wide intervals would lock traders' funds | [docs/security.md](docs/security.md) |
| Vault values running rounds at their seed, not their mark | Low (economic) | Open: a holder can withdraw before a losing round recycles | README, Performance and limits |

Fixed while testing, not security: the keeper now sends opens before settles, so an hour is not skipped,
and the app sets the minimum output from a simulated quote, not an estimate.

## Dependency scan

`pnpm audit --prod` reports 12 advisories (8 high, 4 moderate), all in transitive dependencies:
`bigint-buffer` and `stream-json` through `@solana/web3.js` and Anchor, `toml` through Anchor's
TypeScript client, `uuid`, and `zod` 3 in the MCP server (fixed only in zod 4). None of them parse
input from users of the app; they are left as they are until the upstream Solana packages update.
`cargo audit` could not complete: the crates.io index timed out.

## Secrets

- `.env` and `.env.*` are git-ignored except [`.env.example`](.env.example), which holds no values.
- Keypairs (`*.keypair.json`, `keys/`) are git-ignored. The program keypair is kept outside the repo.
- `PYTH_API_KEY` is read only in server route handlers and the keeper:
  `grep -r PYTH_API_KEY app/components app/lib/hooks.ts` finds nothing.
