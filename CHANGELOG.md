# Changelog

Built during the Solana Perps and Prediction Markets hackathon, 6–8 December 2026. Dates are UTC; the
full history is in `git log`.

## 2026-12-09: Security contact

- **Program:** embeds `security.txt` (contact, policy, source). Program space extended by 10 KB to fit; no behaviour change, 78 program tests pass.

## 2026-12-08: Levels, the house vault and a redesign

- **Program:** level rounds at a chosen price, settled from Pyth (`open_level_round`,
  `settle_level_round`, `recycle_level_round`); the house vault, where depositors get shares of the
  treasury (`init_vault`, `vault_deposit`, `vault_withdraw`), and the admin's treasury withdrawal locks
  once it exists.
- **SDK, keeper, MCP:** level and vault builders and pricing; the keeper settles and recycles level
  rounds; an open resolver for level markets through the API, the SDK and the MCP tool
  `prepare_level_round`.
- **App:** protect a level, Be the house page, leaderboard and traction read from the chain, a faucet
  that also sends devnet SOL for fees, and a full redesign (dithered sky, falcon logo, trade terminal,
  clock band, positions, rounds, leaderboard and vault pages).
- **Ops:** the hosted keeper runs around the clock on GitHub Actions; an empty `RPC_URL` falls back to
  the public devnet RPC.
- **Docs:** README with walkthrough, architecture and on-chain charts; TESTING, SECURITY,
  INTEGRATIONS, CONTRIBUTING; issue and PR templates; `.env.example`.

## 2026-12-07: Hardening

- Keeper fixes for parlays already advanced; demo script matches the app's labels.

## 2026-12-06: Strike, end to end

- **Program:** hourly Up/Down rounds on the pm-AMM, opened and settled from Pyth
  (`open_round`, `settle_round`, `recycle_round`); fair opening price from a fresh spot; salted market
  ids so a round cannot be blocked; optional 15-minute rounds; volatility (Big move) rounds; on-chain
  parlays (`create_parlay`, `advance_parlay`, `withdraw_parlay`).
- **SDK:** PDAs, pm-AMM decoding, swap and claim builders, fair value and hedge sizing.
- **Keeper:** opens before settles, fair-price opens, 15-minute and volatility rounds, parlay advances,
  webhook alerts for a low treasury and failures.
- **App:** trade board, positions and claims, Phoenix hedge panel, Blinks (Solana Actions), health
  endpoint, Vercel Analytics.
- **MCP:** list live and settled rounds, prepare bets.
- **Security:** self-review against Trail of Bits' Solana checklist ([docs/security.md](docs/security.md)).
