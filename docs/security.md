# Security review

A self-review of `programs/strike` on 6 December 2026, following Trail of Bits' Solana checklist
([building-secure-contracts](https://github.com/crytic/building-secure-contracts), six account-model
patterns) and then looking at what the permissionless instructions let a stranger do. It is not an
independent audit.

## Coverage

| # | Pattern | Verdict | Evidence |
|---|---|---|---|
| 1 | Arbitrary CPI | clear | Every CPI target is a typed account: `Program<'info, PmAmm>` (`open_round.rs`, `settle_round.rs`, `recycle_round.rs`), `Program<'info, Token>`, and `Token::id()` in `withdraw_treasury.rs`. The source has no `invoke` or `invoke_signed`. `token_metadata_program` is unchecked in Strike but Strike never invokes it; pm-AMM pins it with `address = mpl_token_metadata::ID` |
| 2 | Improper PDA validation | clear | Every PDA uses an Anchor `seeds` constraint with the bump stored at creation from `ctx.bumps` (`config.bump`, `config.treasury_bump`, `asset.bump`, `round.bump`, `parlay.bump`, `parlay.auth_bump`). `create_parlay` and `advance_parlay` call `create_program_address` only with a `Round`'s own stored canonical bump, on an account already checked to be owned by Strike and to deserialize as a `Round`; a missing next round is checked with `find_program_address` |
| 3 | Missing ownership check | clear | `Config`, `Asset`, `Round`, token accounts and mints are `Account<'info, T>`. The price update is `Account<'info, PriceUpdateV2>`, so its owner must be the Pyth receiver; test `settle_rejects_a_price_update_not_owned_by_pyth`. The `UncheckedAccount`s are pm-AMM accounts that Strike never reads: pm-AMM checks them by seeds, and `settle_round` and `recycle_round` bind the market to the round with `has_one = pm_market`. One exception: `advance_parlay`'s `next_round` is unchecked because the round may not exist yet; Strike checks its owner, deserializes it as a `Round` and checks its address before reading it, and checks the parlay's next token accounts by owner and mint |
| 4 | Missing signer check | clear | Admin instructions take `admin: Signer` and `has_one = admin` (`update_config.rs`, `add_asset.rs`, `set_asset_active.rs`, `withdraw_treasury.rs`); tests `non_admin_cannot_update_config`, `non_admin_cannot_add_asset`, `non_admin_cannot_withdraw_treasury`. `open_round`, `settle_round` and `recycle_round` have no authority on purpose |
| 5 | Sysvar account check | clear | Rent is `Sysvar<'info, Rent>` and the time comes from `Clock::get()`. Built with anchor-lang 1.2.1 on Solana 4.x, far past the 1.8.1 fix |
| 6 | Improper instruction introspection | n/a | The program does not read the instructions sysvar |

## What a stranger can do

`open_round`, `settle_round` and `recycle_round` are callable by anyone, and the treasury PDA signs
inside them. What the caller controls:

| Instruction | Caller chooses | Bounded by |
|---|---|---|
| `open_round` | `t0`, a salt, the price update | `t0` must be the current hour and at most 120 s old; the update must be the single first one at or after `t0`; the salt only picks the pm-AMM market address. One round per asset and hour, so the treasury spends one seed and one round's rent |
| `settle_round` | the price update | It must be the single first update at or after the round's end, for the round's feed, fully verified, owned by the Pyth receiver. The outcome is computed, not passed in |
| `advance_parlay` | the moment, within the next round's first 300 s | Every round, market and token account comes from the parlay's stored legs and hour; tokens land only in the parlay's own accounts (test `advance_cannot_send_the_next_leg_to_another_wallet`). The caller can still sandwich the next leg's buy (push that side's price, advance, sell back); the parlay never pays more than 85% per token. See Accepted |
| `recycle_round` | nothing that matters | The market comes from the round, the treasury's token accounts are its associated accounts, and pm-AMM checks the mints, vault and LP position against the market |

There is no instruction that makes the treasury sign a pm-AMM call with a caller-chosen outcome,
amount or destination.

## Findings

### Fixed: a predictable market id let anyone block a round (medium, liveness)

pm-AMM derives a market's address from its `market_id` alone. Strike's id was
`sha256("strike" || feed_id || t0)`, which anyone can compute for any future hour. Creating that market
directly on the pm-AMM before the hour made `open_round` fail, because its `initialize_market` call
found the account in use. No funds were at risk and no outcome could be changed, but for about 0.03 SOL
of rent per round an attacker could keep Strike from opening.

`open_round` now takes a `salt: u64` from the opener and the id is
`sha256("strike" || feed_id || t0 || salt)`. An id cannot be taken in advance, and if one is taken in
flight the opener sends another salt; the keeper draws a new one on every try. The round account is
still keyed by feed and hour, so there is one round per hour whatever the salt. Test
`open_round_survives_a_squatted_market_id`; deployed to devnet in slot 530097968.

### Design: round kind and length are part of the round's address

15-minute rounds add their length to the Round seeds and volatility rounds add a kind byte. Settle and
recycle rebuild the seeds from the round's own `t0`/`end_ts` and from the `kind` argument, so a round
cannot be settled under the other rule: a volatility round passed as directional fails `ConstraintSeeds`
(test `a_volatility_round_cannot_be_settled_as_directional`). The length seed is keyed on the short
length constant, not on the config, so the config can never move an existing round's address, and a
config may not use the short length. Both kinds need an admin-created marker account per asset
(`ShortSeries`, `VolSeries`) because the treasury pays rent and seed for every round anyone opens.

### Open: `initialize_config` is first come, first served (low, deployment)

The config lives at a fixed address and whoever initialises it becomes the admin. On a fresh deployment
someone could call it between the deploy and the owner's own call. Nothing is lost, since the owner
would redeploy under a new program id, but it must be ruled out: initialise in the same sitting as the
deploy and check the admin with `scripts/admin.ts status`. Gating it on the program's upgrade authority
is the stricter fix and should be made before mainnet.

### Accepted

- **Upgrade authority.** The program is upgradeable and one key holds the authority on devnet. On
  mainnet it moves to a multisig or the program is made immutable.
- **Admin can withdraw the treasury's USDC.** That is the treasury's purpose; it holds Strike's own
  liquidity, not traders' funds. Traders' collateral sits in each pm-AMM market's vault, which the admin
  cannot reach. There is no instruction that withdraws the treasury's SOL.
- **Pyth confidence is not checked.** A round settles on the aggregate price of the first update at or
  after the end, however wide its confidence interval. Refusing wide intervals would leave rounds
  unsettled with traders' funds locked, which is worse for a binary market.
- **Opening price uses a fixed volatility.** `open_round` can take a fresh Pyth price and then opens the
  pool at 50% plus 3989 bps per 0.6% of move since the strike, clamped to 20-80%, so the first trader no
  longer takes that move from the treasury. The 0.6% hourly volatility is a constant, not measured, the
  opener may pick any update from the last 30 s, and an opener may still omit the price and open at 50%.

- **Volatility rounds open at 50%.** The 0.40% band is a coin flip at 0.6% hourly volatility, which
  fits SOL. BTC and ETH move less, so for them a move past the band is less likely than 50% and early
  traders of Stays would take edge from the seed. Volatility rounds are enabled for SOL only.

- **Parlay next-leg buys can be sandwiched.** `advance_parlay` is permissionless so a parlay never
  waits on its owner, and the buy sets its floor at 85% per token rather than a quote. A caller who
  times the advance can move the pool first and take the difference up to that cap. Stakes are capped
  at 10 USDC while pools are seeded with 50, which bounds the gain. A tighter floor from the pool's
  own price at the hour's open would close most of it.

## Found while testing, not security

- The keeper ran settles before opens, and at 12:00 UTC on 6 December the third open missed the 120 s
  window, so that hour's SOL round was skipped. Opens now go first and together.
- The app based the buy's minimum output on an estimate that ignored price impact, so a fast click on
  a thin pool failed with `SlippageExceeded`. The minimum now comes from a simulated quote.
