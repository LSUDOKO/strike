<div align="center">

<img src="docs/media/brand/logo.png" alt="Strike logo: a falcon in its stoop" width="104" />

# Strike

**Crypto prediction markets that open every hour and settle themselves.**

Strike runs Up/Down markets on SOL, BTC and ETH every hour and every 15 minutes on Solana. You trade
Up or Down on the [pm-AMM](https://github.com/sparkfun-labs/pm-amm), where the price is the
probability. At the close, the Strike program reads a signed [Pyth](https://pyth.network) price on-chain
and resolves the market, so no person or vote decides the result.

**The problem in one line:** a trader who wants a $1–$10 call on whether SOL closes up or down this
hour waits on a market maker quoting a fresh order book every hour and on a human resolver afterwards —
and a disputed vote can freeze a $7M market's payout ([The problem](#the-problem)). **Strike removes
both:** the pm-AMM quotes every round automatically, and a verified Pyth price settles it on-chain.
Delete the pm-AMM and there is no pool, price, trade or payout; delete Pyth and no round can resolve.

**The concept, stated plainly:** the *bet* looks familiar — Up or Down on the hour — but the *market*
is a new category. Every scaled prediction market today has a resolver: a person, a vote, or the venue.
Strike deletes that role. The program admits exactly one signed Pyth price for the strike and exactly one
for the close, and the outcome is arithmetic anyone can recompute (`expectedOutcome` in the SDK,
[What is new here](#what-is-new-here)). No resolver to capture, bribe, dispute or wait for — resolution
stops being a trust decision and becomes a verification check.

**Verify in 30 seconds, no keys needed:** `./scripts/verify.sh` (program resolves, stats/board from
chain, outcome re-derivation, tests), or directly: `curl -s https://strike-phi-sooty.vercel.app/api/stats | jq '{traders, trades, volume, fees}'`
reads traders, trades, volume and fees from the treasury's on-chain history; `/api/board` lists every
round with its pm-AMM market. Every claim below maps to code and a transaction in the
[claim → evidence matrix](JUDGES.md).

<img src="docs/media/brand/banner.png" alt="Strike: Call the hour before it closes. Hourly and 15-minute crypto Up/Down markets on Solana, settled on-chain from Pyth." width="100%" />

[![CI](https://github.com/LSUDOKO/strike/actions/workflows/ci.yml/badge.svg)](https://github.com/LSUDOKO/strike/actions/workflows/ci.yml)
[![Verified build](https://img.shields.io/badge/build-verified-0b8a5f)](https://verify-devnet.osec.io/status/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d)
[![Release](https://img.shields.io/github/v/release/LSUDOKO/strike?color=e544bd)](https://github.com/LSUDOKO/strike/releases/latest)
[![Tests](https://img.shields.io/badge/tests-152%20passing-0b8a5f)](TESTING.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-8f72ea)](LICENSE)
[![Solana devnet](https://img.shields.io/badge/Solana-devnet-e544bd?logo=solana&logoColor=white)](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d?cluster=devnet)
[![Anchor](https://img.shields.io/badge/Anchor-1.2-0e0f14)](programs/strike)
[![Next.js](https://img.shields.io/badge/Next.js-16-0e0f14?logo=next.js)](app)
[![Pyth](https://img.shields.io/badge/oracle-Pyth-e544bd)](programs/strike/src/oracle.rs)
[![Deployed](https://img.shields.io/badge/app-live-0b8a5f?logo=vercel)](https://strike-phi-sooty.vercel.app)

**[Open the app](https://strike-phi-sooty.vercel.app)** ·
**[Releases](https://github.com/LSUDOKO/strike/releases)** ·
**[Pitch video](https://youtu.be/qvw_lM6aHa0)** ·
**[Demo video](https://youtu.be/Y6WQn2zUW8o)** ·
**[Pitch deck](docs/pitch/Strike-pitch.pdf)** ·
**[Business](#business)** ·
**[Transactions](#contracts-and-transactions-step-by-step)** ·
**[Walkthrough](#walkthrough)** ·
**[Architecture](#architecture)** ·
**[Judges' guide](JUDGES.md)** ·
**[Tests](TESTING.md)** ·
**[Security](SECURITY.md)**

| Pitch (2 min) | Product demo (2 min) |
|:---:|:---:|
| [![Strike pitch video](docs/media/brand/thumb-pitch.png)](https://youtu.be/qvw_lM6aHa0) | [![Strike product demo video](docs/media/brand/thumb-demo.png)](https://youtu.be/Y6WQn2zUW8o) |
| The problem, the market and the business, from the builder | The app end to end: the board, settlement, the vault, Blinks |

<img src="docs/media/brand/stats.png" alt="100+ rounds settled on-chain, 0 human resolvers, 3 assets hourly and 15-minute, 972 mUSDC in the house vault" width="100%" />

<sub>Numbers read from the devnet program on 8 December 2026. Test USDC only.</sub>

</div>

---

## Contents

- [Built for this hackathon](#built-for-this-hackathon)
- [pm-AMM bounty](#pm-amm-bounty-best-use-of-the-pm-amm-by-predict)
- [Pitch deck](#pitch-deck)
- [The problem](#the-problem)
- [What Strike does differently](#what-strike-does-differently)
- [Walkthrough](#walkthrough)
- [How a round works](#how-a-round-works)
- [Contracts and transactions](#contracts-and-transactions-step-by-step)
- [Architecture](#architecture)
- [On-chain numbers](#on-chain-numbers)
- [Features in depth](#features-in-depth)
- [Integrations](#integrations)
- [Built during this hackathon](#built-during-this-hackathon)
- [Run it](#run-it)
- [Devnet deployment](#devnet-deployment)
- [Security and trust](#security-and-trust)
- [Performance and limits](#performance-and-limits)
- [Business](#business)
- [Documentation](#documentation)
- [Team](#team)

## Built for this hackathon

Strike is an entry to the **Solana Perps and Prediction Markets hackathon** (December 2026), for the main
track and the **[pm-AMM bounty](#pm-amm-bounty-best-use-of-the-pm-amm-by-predict)**.

| Technology | What Strike uses it for | Where |
|---|---|---|
| **Solana** + Anchor 1.2 | One program with 21 instructions owns every round, level, parlay and the vault | [`programs/strike`](programs/strike) |
| **Predict pm-AMM** | Every round is a pm-AMM market. Strike creates it, seeds it, resolves it and recycles it by CPI | [`open_round.rs`](programs/strike/src/instructions/open_round.rs), [`sdk/src/pmAmm.ts`](sdk/src/pmAmm.ts) |
| **Pyth** (receiver + Hermes) | The strike and the close are fully verified Pyth updates, read on-chain | [`oracle.rs`](programs/strike/src/oracle.rs), [`keeper/`](keeper) |
| **Phoenix** perps | The app reads a wallet's perp positions and sizes a hedge for the hour | [`app/app/api/phoenix`](app/app/api/phoenix), [`sdk/src/hedge.ts`](sdk/src/hedge.ts) |
| **Solana Actions / Blinks** | Every live round can be bet on from a post on X | [`app/app/api/actions/bet`](app/app/api/actions/bet/route.ts) |
| **MCP** | AI agents list rounds, compare odds and prepare unsigned bets | [`mcp/`](mcp) |
| **Wallet Adapter** | Phantom, Solflare and other wallets sign every trade | [`app/components`](app/components) |

Every integration is described with its config and failure handling in [INTEGRATIONS.md](INTEGRATIONS.md).

**Why each integration is load-bearing (delete it and see what breaks):** delete the pm-AMM → no pool, no
price, no trade, no payout — Strike is its Pyth resolver, driven by CPI. Delete Pyth → no verified strike
or close price, so no round can open or resolve (the program rejects unverified updates). Delete
Solana/Anchor → no program-owned treasury authority to seed, resolve and recycle markets. Phoenix,
Blinks and MCP are deliberately *not* load-bearing: they are distribution and hedging surfaces on the same
pools, and deleting them leaves a working market (see [INTEGRATIONS.md](INTEGRATIONS.md) for tiers).

## pm-AMM bounty: Best use of the pm-AMM by PREDICT

Strike is built on the [Predict pm-AMM](https://predict-pm-amm.dev) (program
[`GV1FM…N16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet)).
Every round is its own pm-AMM market, and the Strike program drives that market's whole life by CPI. Take
the pm-AMM away and there is no product left: no pool, no price, no trade, no payout.

Videos: [pitch](https://youtu.be/qvw_lM6aHa0) and [product demo](https://youtu.be/Y6WQn2zUW8o).

### Judging criteria at a glance

| Criterion | Where Strike stands | Evidence |
|---|---|---|
| **Traction** | 131 pm-AMM markets created, 126 resolved and recycled, about 6,550 mUSDC of liquidity seeded, 79 swaps from 10 wallets (2 external wallets traded before 9 Dec; 8 are project-funded devnet test wallets created to exercise the flow — disclosed, not hidden) | [Traction](#traction-on-the-pm-amm), live at [/stats](https://strike-phi-sooty.vercel.app/stats) |
| **Why the pm-AMM** | An Up/Down round is the textbook case of the paper's model: the score is the price minus the strike | [Why the pm-AMM](#why-the-pm-amm-and-not-something-else) |
| **Narrative** | The most-traded format in prediction markets (short crypto Up/Down calls), rebuilt as a new category: program-resolved markets with no resolver role at all — resolution is a verification check anyone can recompute, not a decision anyone makes | [Why it matters now](#why-it-matters-now), [What is new here](#what-is-new-here) |
| **Depth of integration** | 6 pm-AMM instructions called by CPI from the Strike program, plus the SDK. Strike is the Pyth resolver the pm-AMM docs list as missing | [Integration depth](#how-deep-the-integration-goes) |
| **Product today** | Live app, keeper running every hour and every 15 minutes, 152 passing tests | [Product today](#what-works-today) |
| **Standalone potential** | Earns the creator half of every swap fee; outside LPs can own the house through the vault | [Standalone potential](#standalone-potential) |

### Product and technical rubric evidence

Mapped to the Product/Technical rubric structure used by rubric-based judges (Dev3pack-style:
Product — clarity, real-world impact, demo & pitch; Technical — deployment & verification, repo & code,
Solana & SDK depth), plus their checklist items, answered where a judge looks for them:

| Criterion / checklist item | Evidence |
|---|---|
| Product clarity | [The problem](#the-problem) (named community, sourced $7M dispute and $44B market) and [What Strike does differently](#what-strike-does-differently) |
| Real-world impact | Hourly/15-minute markets settled with **0 human resolvers** across 131 created / 126 settled+recycled rounds ([Traction](#traction-on-the-pm-amm)); vault lets outside LPs earn the creator fee |
| Demo & pitch | Live app linked above (board/stats readable logged out; trading signs with a wallet); pitch and demo videos are 2 minutes each, product shown end to end — [Walkthrough](#walkthrough) |
| Deployment & verification | Program `7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d` deployed on devnet and resolving (explorer link in badges); every round open→settle→recycle→claim linked in [Contracts and transactions](#contracts-and-transactions-step-by-step); verify commands under [Traction](#traction-on-the-pm-amm) |
| Program address given; address resolves to a deployed program; repo contains the program source | Devnet deployment table ([Devnet deployment](#devnet-deployment)); source in [`programs/strike`](programs/strike), MIT-licensed (badge above) |
| Repo & code | [Claim → evidence matrix](JUDGES.md) — each claim to a file/symbol and a test or transaction; [TESTING.md](TESTING.md) (152 tests, commands to re-run) |
| Solana & SDK depth | 21 Anchor instructions, CPI into the pm-AMM (see [Integration depth](#how-deep-the-integration-goes)), Pyth receiver verification in [`oracle.rs`](programs/strike/src/oracle.rs), SDK in [`sdk/`](sdk). Removing Solana breaks custody of the treasury and every settlement |
| Serves a specific community and explains the local need | The global Solana retail trading community, per [Who it serves](#the-problem), with the off-hours quoting need and sourced market sizes ($44B 2025 prediction volume; $121B Q3 2025 Solana perps) |
| Early user feedback, traction or building in public is evidenced | Traction table above (honest about test wallets vs. the 2 external wallets); building in public = dated commit history 6–9 Dec 2026, 200+ commits ([Built during this hackathon](#built-during-this-hackathon)) and tagged [releases](https://github.com/LSUDOKO/strike/releases). No user-feedback quotes exist yet, so none are shown |

### Traction on the pm-AMM

Every figure here was read from Solana devnet on 9 December 2026, between 6 December (the first round)
and the time of writing. Nothing comes from a database or a projection, and it uses test USDC (mUSDC).

| Metric on the pm-AMM | Value | How to check |
|---|---|---|
| Markets created by Strike (`initialize_market`) | **131**: 56 hourly, 61 fifteen-minute, 13 volatility, 1 level round | [`/api/board`](https://strike-phi-sooty.vercel.app/api/board) lists every round with its pm-AMM market |
| Markets resolved from Pyth (`resolve_market`) and recycled | **126** (the other 5 are open now) | Same endpoint, `status: "recycled"` |
| Liquidity deposited into pm-AMM pools (`deposit_liquidity`) | **About 6,550 mUSDC** (131 markets × 50 mUSDC seed) | Seed size in [`deployments/devnet.json`](deployments/devnet.json); every open transaction moves it |
| Swaps through Strike (`swap`) | **79** trades from 10 counted wallets — 2 external wallets traded before 9 Dec, then 8 project-funded devnet test wallets were created on 8–9 Dec to exercise buy/sell/claim end to end (52 of the 79 trades are one such test wallet). Team/keeper trades are counted apart by `/api/stats` (3 more) | [`/api/stats`](https://strike-phi-sooty.vercel.app/api/stats), with each signature |
| Swap volume | **28.60 mUSDC** | Same endpoint |
| Fees generated on the pm-AMM | **0.40 mUSDC** to the Strike treasury (the market creator's 1%) and the same again to the pm-AMM protocol | Treasury USDC account [`ADWfCj…`](https://explorer.solana.com/address/ADWfCjCMFrWxh6V3eNc5KVqzitXHqpZuaW21oSqTS4AY?cluster=devnet) |
| Settled rounds by outcome | SOL 44 Up / 46 Down, BTC 11 / 7, ETH 9 / 9 | [/rounds](https://strike-phi-sooty.vercel.app/rounds) |

The honest reading: the **supply side** is proven. Strike has run a pm-AMM market every hour and
every 15 minutes since 6 December, with no one quoting, resolving or cleaning up by hand. The
**demand side** is early and mostly self-tested: before 9 December, 2 external wallets had traded
(10 swaps, 16.88 mUSDC); the 8 test wallets since then prove the flow from fresh wallets but are not
organic users, and the README says so wherever the count appears. No user-feedback quotes have been
collected yet — there are none to show, so none are invented here. The distribution channels are built
(every round is a Blink on X, an MCP server lets AI agents trade, a hedge page lets Phoenix perp traders
offset a position), and the next step is putting them in front of traders.

Recompute the trade numbers yourself:

```sh
curl -s https://strike-phi-sooty.vercel.app/api/stats | jq '{traders, trades, volume, fees}'
curl -s https://strike-phi-sooty.vercel.app/api/board | jq '[.rounds[].status] | group_by(.) | map({(.[0]): length}) | add'
```

`/api/stats` reads the treasury's USDC account history and counts only pm-AMM `swap` instructions that pay
the Strike treasury as creator ([`app/lib/stats.ts`](app/lib/stats.ts)).

**What we measured ourselves** (not projections — each row re-runnable):

- **Quote accuracy:** the app simulates a sell and quotes 1.920791 mUSDC; the tx paid 1.920782 mUSDC
  ([buy then sell, step 4](#contracts-and-transactions-step-by-step)) — a 0.000009 mUSDC difference.
- **Supply cadence with no manual quoting or resolving:** 131 markets created, 126 resolved from Pyth and
  recycled, 5 open — recount with the two `curl` commands above.
- **Test suite:** 152 automated tests (78 program, 74 TypeScript), commands and last-run date in
  [TESTING.md](TESTING.md); re-run with `cargo test -p strike` and `pnpm -r test`.

### Why the pm-AMM, and not something else

The pm-AMM paper (Moallemi and Robinson, [Paradigm, 2024](https://www.paradigm.xyz/writing/pm-amm)) assumes
the outcome is decided by whether a score ends above zero, and its own docs give "a price minus a strike"
as an example. That is exactly a Strike round: **will SOL close above the price it opened at?** The fair
price of Up is Φ(ln(S/K) / σ√τ), the Gaussian score the pm-AMM is built around. Strike uses it twice:

- **On-chain, at the open.** [`open_price_bps`](programs/strike/src/oracle.rs) seeds each pool at the
  Gaussian price implied by how far spot has already moved from the strike, so the first trader does not
  get a free arbitrage.
- **Off-chain, in the app.** [`fairUpProbability`](sdk/src/fair.ts) computes the model probability from
  recent volatility and the time left, shown next to the pool's own odds.

Why it beats the alternatives for hourly markets:

| Option | What goes wrong for a new market every hour | What the pm-AMM does instead |
|---|---|---|
| **Order book** | Needs a market maker quoting both sides of each market, all hour, every hour: 131 order books so far, most of them empty at 3 a.m. | One deposit gives a pool that quotes any size, at any time, from the first second |
| **Constant product (x·y=k)** | Liquidity is spread evenly across prices, and the LP is almost certain to lose everything at expiry, as the token goes to 0 or 1 | Liquidity sits around 50%, where hourly markets trade; the LP's expected loss is a constant fraction of the pool's value |
| **LMSR** | One fixed liquidity parameter per market; the subsidy is a sunk cost, and outside LPs cannot join | A real LP position: the treasury deposits, earns the creator fee and claims the residual at the end |
| **Parimutuel** | No price until the close, no way to sell before the end, and a late bet can swing the payout | A live price that is the probability, and you can sell back to the pool until 5 seconds before the close |

What the pm-AMM makes possible for Strike:

1. **An automated house.** Because the LP's loss rate is predictable, the treasury can price what it
   costs to seed a round and open one every hour on three assets with no human market maker.
2. **Price equals probability.** Up at 42¢ means the pool puts 42% on Up. The app shows the pool next to
   the Gaussian model, so traders can see when the pool is off.
3. **Exit at any time.** Any position can be sold back to the pool before the close, which a parimutuel
   pool cannot offer.
4. **Fees that fund the house.** The pm-AMM pays the market creator half of the 2% swap fee. Strike is the
   creator, so 1% of every trade goes to the treasury that seeds the next rounds.

### How deep the integration goes

The Strike program owns each market's authority (the treasury PDA) and calls the pm-AMM through a typed
`Program<'info, PmAmm>` account. No step is mocked: the tests run the real pm-AMM binary in LiteSVM.

| pm-AMM instruction | Called from | What Strike does with it |
|---|---|---|
| `initialize_market` | [`open_round.rs`](programs/strike/src/instructions/open_round.rs), [`level_round.rs`](programs/strike/src/instructions/level_round.rs) | Creates the round's market, ending at the close, starting at the Gaussian open price, with a salted id nobody can take first |
| `deposit_liquidity` | `open_round.rs`, `level_round.rs` | The treasury seeds the pool with 50 mUSDC as the LP |
| `swap` | [`parlay.rs`](programs/strike/src/instructions/parlay.rs); the app, Blinks and MCP via [`sdk/src/pmAmm.ts`](sdk/src/pmAmm.ts) | Traders buy and sell Up or Down; a parlay rolls its winnings into the next hour's pool |
| `resolve_market` | [`settle_round.rs`](programs/strike/src/instructions/settle_round.rs), `level_round.rs` | Resolves the market from the first fully verified Pyth price at or after the close. No other path can resolve it |
| `claim_winnings` | `recycle_round.rs`, `parlay.rs`; traders through the SDK | Pays 1 USDC per winning token; recycle claims the treasury's own winning tokens, a parlay claims its leg |
| `claim_lp_residuals` | [`recycle_round.rs`](programs/strike/src/instructions/recycle_round.rs) | Returns the treasury's LP position, with its fees, so the next round can be seeded |

**Strike fills the gap the pm-AMM docs name first.** The Predict site lists "Centralized resolution: the
resolution authority picks the winning outcome. There is no oracle" as its first limitation, and asks
builders for "oracle adapters". Strike is that adapter for price markets: the authority is a program, and
the program can only resolve a market the way the Pyth price says.

The SDK also decodes pm-AMM market accounts ([`decodePmMarket`](sdk/src/pmAmm.ts)), reads the pool's Up
probability from its reserves, and builds swap and claim instructions; the app, the Blink endpoint and the
MCP server all use it.

### Why it matters now

- Prediction markets traded **$44B in 2025**, more than four times 2024 (Keyrock and Dune; KPMG, 2026).
- **Short crypto Up/Down calls are the most traded format**: 59.6% of 15.0M Polymarket trades
  (Vultax Research), and more than half of crypto trading on Polymarket and Kalshi (crypto.news, March 2026).
- Those markets run on order books with a resolver. Strike gives the same product an AMM that never runs
  out of quotes and a result nobody can argue with, on Solana, where perps traded $121B in Q3 2025
  (Syndica): traders who already think in hours.

### What works today

All of this runs on devnet now, end to end, at [strike-phi-sooty.vercel.app](https://strike-phi-sooty.vercel.app):

- A keeper opens SOL, BTC and ETH rounds every hour (SOL also every 15 minutes), settles them from Pyth
  and recycles them.
- A trader gets free test USDC in one click, buys Up or Down, sells back or holds, and claims after the
  close.
- Big move, Levels, Let it ride (on-chain parlays), Hedge (Phoenix positions), Be the house (the vault),
  Blinks and the MCP server all trade on the same pm-AMM pools.
- 152 automated tests pass; the 61 program integration tests run against the real pm-AMM binary ([TESTING.md](TESTING.md)).

### Standalone potential

- **Revenue from day one.** 1% of every swap goes to the treasury as the pm-AMM's market creator. At
  $1M of daily volume that is $10K a day.
- **Outside liquidity.** The vault lets anyone own a share of the house: deposit USDC, receive shares,
  earn the creator fees.
- **Distribution built in.** Blinks put a round in any post on X; the MCP server lets AI agents trade;
  the hedge page sells to perp traders.
- **What it needs before real money:** an independent audit, a multisig upgrade authority, a second
  keeper and an RPC that does not rate-limit. These are listed in [SECURITY.md](SECURITY.md).

## Pitch deck

A 14-slide business deck: the problem, the product, the market, traction, the business model and go-to-market.
**[Download the PDF](docs/pitch/Strike-pitch.pdf)** · **[PowerPoint](docs/pitch/Strike-pitch.pptx)** ·
**[Watch the pitch](https://youtu.be/qvw_lM6aHa0)**

<a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-01.jpg" alt="Cover: Strike, call the hour before it closes" width="100%" /></a>

<table>
<tr><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-02.jpg" alt="Problem: prediction markets end with a person deciding" /></a><br/><sub>2. Problem</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-03.jpg" alt="Solution: a market every hour, settled by the clock" /></a><br/><sub>3. Solution</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-04.jpg" alt="Product: one screen, one click, one signature" /></a><br/><sub>4. Product</sub></td></tr>
<tr><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-05.jpg" alt="More than Up or Down: eight products" /></a><br/><sub>5. More than Up or Down</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-06.jpg" alt="Market: a $44B market that grew 4x in a year" /></a><br/><sub>6. Market</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-07.jpg" alt="Market fit: short crypto calls are the most traded format" /></a><br/><sub>7. Market fit</sub></td></tr>
<tr><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-08.jpg" alt="Architecture: one Solana program, no one in the loop" /></a><br/><sub>8. Architecture</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-09.jpg" alt="Traction: live, settling every hour" /></a><br/><sub>9. Traction</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-10.jpg" alt="Business model: the house earns 1% of every trade" /></a><br/><sub>10. Business model</sub></td></tr>
<tr><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-11.jpg" alt="Unit economics: revenue grows with volume, costs do not" /></a><br/><sub>11. Unit economics</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-12.jpg" alt="Go to market: meet traders where they are" /></a><br/><sub>12. Go to market</sub></td><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-13.jpg" alt="Competition: why Strike settles differently" /></a><br/><sub>13. Competition</sub></td></tr>
<tr><td width="33%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-14.jpg" alt="Close: call the hour before it closes" /></a><br/><sub>14. Close</sub></td></tr>
</table>

## The problem

Most prediction markets end with a person, or a vote, deciding what happened.

**Who it serves:** the global Solana retail trading community — wallet-native traders who already trade
perps on Solana ($121B of Solana perp volume in Q3 2025, Syndica; see [Business](#business)) and want a
$1–$10 call on the next hour without waiting for a market maker to quote a fresh book or a resolver to
decide afterwards. It is a borderless, any-wallet community by design, served identically in every
timezone: the need is sharpest off-hours, when a new order book every hour would sit empty but the
pm-AMM pool quotes from the first second. Today it runs on devnet with test USDC only (below).

- **Resolution is a vote, and votes get disputed.** In March 2025 a $7M Polymarket market on a
  US–Ukraine minerals deal resolved "Yes" before any deal was signed, after a large UMA token holder
  voted ([CoinDesk](https://www.coindesk.com/markets/2025/03/27/polymarket-uma-communities-lock-horns-after-usd7m-ukraine-bet-resolves),
  [The Block](https://www.theblock.co/news/ecosystems/2025-03-26-polymarket-says-governance-attack-by-uma-whale-to-hijack-a-bets-resolution-is-unprecedented-348171)).
  In July 2025 a market of over $160M argued for days about whether Zelenskyy had worn a suit
  ([CoinDesk](https://www.coindesk.com/markets/2025/07/07/polymarket-embroiled-in-usd160m-controversy-over-whether-zelensky-wore-a-suit-at-nato),
  [WIRED](https://www.wired.com/story/volodymyr-zelensky-suit-polymarket-rebellion/)).
- **Payouts wait for the dispute window.** A winner's money is locked until the vote or challenge
  period ends.
- **Short markets need a market maker.** An order book needs someone quoting both sides of every
  hourly market, all hour, every hour.
- **The pm-AMM has no resolver.** Its own documentation lists resolution as open: "Resolution is
  manual… There is no oracle."

## What Strike does differently

Strike is the resolver the pm-AMM is missing. The program owns each market's authority and can only
resolve it the way the Pyth price says.

| | Strike | Vote-resolved markets | Order-book binaries |
|---|---|---|---|
| Who decides the result | The program, from a signed Pyth price | Token holders or a resolver | Usually the venue |
| When winners can claim | The minute the round settles | After the challenge or vote | Depends on the venue |
| Liquidity for every hourly market | Seeded by the treasury into a pm-AMM pool | Order book or AMM per market | A market maker per market |
| Can the admin change an outcome | No: only `settle_round` resolves, from Pyth | Depends on the resolver | Yes, the venue settles |
| New market cadence | Every hour and every 15 minutes, automatically | Created by hand | Listed by the venue |

The price rule is strict: a Pyth update is accepted for a time `ts` only if it is fully verified, for the
round's feed, and satisfies `prev_publish_time < ts <= publish_time`. Exactly one update meets that, so
neither the opener nor the settler can pick a better price.

## What is new here

The *bet* (hourly Up/Down) is the most-traded format in prediction markets; the *market concept* is new.
Today's scaled markets all carry a trusted resolver (a person, a token vote, or the venue itself), plus a
market maker quoting every book. Strike's concept removes both roles at once:

- **No resolver exists to trust.** Resolution is a verified admission rule over signed Pyth prices —
  exactly one update can be the strike, exactly one can be the close — so the result is recomputed by
  anyone (`expectedOutcome`), not decided by anyone.
- **No market maker exists to recruit.** Each round is a pm-AMM pool seeded by the treasury and priced
  by the Gaussian score the pm-AMM paper builds around; the pool quotes any size from the first second.
- **No operator exists to run it.** Opening (within 120 s), settling and recycling are permissionless;
  the keeper is a convenience that anyone can replace, and rounds a keeper misses are skipped, never
  opened late.

1. **The program is the resolver the pm-AMM is missing.** Strike's treasury PDA owns every market and
   drives its full life by CPI (create, seed, resolve, recycle, claim residual) — no person, multisig or
   vote can pick an outcome ([Integration depth](#how-deep-the-integration-goes)).
2. **Exactly one Pyth update can settle a round.** A price counts for time `ts` only if fully verified
   with `prev_publish_time < ts <= publish_time`, so neither opener nor settler can shop for a better
   price; late opens past 120 s are rejected outright ([How a round works](#how-a-round-works)).
3. **Pools open at the model's fair price, not 50%.** Given a fresh spot update, the Gaussian price for
   the move since the strike seeds the pool, so the first trader gets no free arbitrage
   ([`open_price_bps`](programs/strike/src/oracle.rs)).
4. **Anyone can re-derive any result.** The SDK's `expectedOutcome` recomputes the winner from the two
   Pyth prices alone (tie = Down; vol band strict), and `./scripts/verify.sh` checks the program
   resolves, reads traction/rounds from chain, spot-checks that rule and runs the test suites — no keys,
   no trust in the app.

Deletes cleanly in the other direction too: take the pm-AMM away and there is no product left (see
[Why each integration is load-bearing](#built-for-this-hackathon)).

## Walkthrough

<table>
<tr>
<td width="50%"><img src="docs/media/gif/trade.gif" alt="Picking Up, entering an amount and buying from the pool" /><br /><b>1. Call the hour.</b> Pick Up or Down. The price is the pool's probability; one wallet signature buys it.</td>
<td width="50%"><img src="docs/media/gif/board.gif" alt="The trade board: the question, the strike price, pool odds and earlier rounds" /><br /><b>2. Read the board.</b> The strike was set by Pyth at the open; odds come from the pm-AMM pool; every earlier round is listed.</td>
</tr>
<tr>
<td><img src="docs/media/gif/settle.gif" alt="The clock band: Pyth price read on-chain at the close" /><br /><b>3. It settles itself.</b> At the close, anyone calls <code>settle_round</code> with the Pyth price. The keeper does it within seconds.</td>
<td><img src="docs/media/gif/claim.gif" alt="Claiming a winning position" /><br /><b>4. Claim.</b> Each winning token pays 1 USDC, straight from the pm-AMM.</td>
</tr>
<tr>
<td><img src="docs/media/gif/hedge.gif" alt="Hedge panel reading Phoenix positions" /><br /><b>Hedge a perp.</b> Paste a Phoenix wallet; Strike offers the side that pays if the hour goes against the position.</td>
<td><img src="docs/media/gif/blink.gif" alt="Betting from a Blink on X" /><br /><b>Bet from a post.</b> Every live round is a Solana Action, so a Blink on X can place the bet.</td>
</tr>
<tr>
<td><img src="docs/media/gif/vault.gif" alt="The house vault page" /><br /><b>Be the house.</b> Deposit mUSDC for shares of the treasury that seeds every pool and earns 1% of every trade.</td>
<td><img src="docs/media/gif/intro.gif" alt="Strike intro" /><br /><b>No resolver, no waiting.</b> The clock and an on-chain price decide every round.</td>
</tr>
</table>

<details>
<summary><b>Screenshots of every page</b></summary>

| Trade | Hedge | Let it ride |
|---|---|---|
| <img src="docs/media/screens/trade.jpg" alt="Trade page" /> | <img src="docs/media/screens/hedge.jpg" alt="Hedge tab" /> | <img src="docs/media/screens/let-it-ride.jpg" alt="Let it ride tab" /> |
| **Big move** | **Levels** | **Positions** |
| <img src="docs/media/screens/big-move.jpg" alt="Big move tab" /> | <img src="docs/media/screens/levels.jpg" alt="Levels tab" /> | <img src="docs/media/screens/positions.jpg" alt="Positions page" /> |
| **Rounds** | **Leaderboard** | **Be the house** |
| <img src="docs/media/screens/rounds.jpg" alt="Rounds page" /> | <img src="docs/media/screens/leaderboard.jpg" alt="Leaderboard page" /> | <img src="docs/media/screens/vault.jpg" alt="Vault page" /> |

<img src="docs/media/screens/hero.jpg" alt="Landing page" width="100%" />

</details>

## How a round works

| Step | Who | What happens on-chain |
|---|---|---|
| **Open** | Anyone, within 120 s of the hour | Strike reads the first Pyth update published at or after `t0` and stores it as the strike. It creates a pm-AMM market whose authority is Strike's treasury PDA and seeds it with 50 mUSDC. Given a second, fresh Pyth update, the pool opens at the fair price for the move since `t0` (20–80%); without one, at 50% |
| **Trade** | Traders | Swap USDC for Up (pm-AMM YES) or Down (NO), or sell back, until 5 s before the close. 2% fee: half to the pm-AMM protocol, half to Strike's treasury |
| **Settle** | Anyone | Strike reads the first Pyth update at or after the end. Up wins if it is above the strike, otherwise Down (a tie is Down). Strike resolves the market by CPI |
| **Recycle** | Anyone | Strike claims the treasury's LP residuals and winnings and returns what is left of the seed to the treasury |
| **Claim** | Winners | pm-AMM `claim_winnings` pays 1 USDC per winning token, before or after recycle |

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#fde7f6','primaryBorderColor':'#e544bd','primaryTextColor':'#0e0f14','lineColor':'#8f72ea','actorBkg':'#fde7f6','actorBorder':'#e544bd','signalColor':'#4b2a8f','signalTextColor':'#0e0f14','noteBkgColor':'#ece6fd','noteBorderColor':'#8f72ea','activationBkgColor':'#e3f1fc'}}}%%
sequenceDiagram
    autonumber
    participant K as Keeper (anyone)
    participant H as Pyth Hermes
    participant S as Strike program
    participant A as pm-AMM pool
    participant T as Trader wallet
    K->>H: signed update for t0
    K->>S: open_round(price at t0)
    S->>A: initialize_market + seed 50 mUSDC (treasury PDA signs)
    T->>A: buy Up or Down (2% fee: 1% pm-AMM, 1% treasury)
    T->>A: sell back any time until 5 s before the close
    K->>H: signed update for t0 + 1h
    K->>S: settle_round(price at end)
    S->>A: resolve(Up or Down) by CPI
    K->>S: recycle_round
    S->>A: claim LP residuals back to the treasury
    T->>A: claim_winnings: 1 USDC per winning token
```

**Opens must be on time.** The strike is the price at `t0`, so a round opened late would let its opener
buy the side the price had already moved toward. `open_round` fails with `OpenWindowClosed` more than
120 s after `t0`; a missed hour is skipped, not opened late.

**Fair value.** Next to the pool's price the app shows a model price: for a driftless lognormal walk,
P(Up) = Φ(ln(S/K) / (σ·√τ)), with S the Pyth price now, K the strike, τ the time left and σ the hourly
volatility of the last eight hours of Pyth prices. The program uses the same idea, linearised, to set a
round's opening price.

**Why the pm-AMM.** An Up/Down round is the pm-AMM paper's model case: the outcome is the sign of a
score (price minus strike) that moves like a random walk. The dynamic pm-AMM shrinks liquidity as
√(T−t), so liquidity providers lose value evenly through the hour instead of mostly at expiry.

## Contracts and transactions, step by step

Every address and transaction below is on Solana devnet and opens in the Solana Explorer. The example is
one real round, **SOL, 6 December 2026, 10:00 to 11:00 UTC**, followed from its first transaction to the
winner's payout. A full claim-by-claim table is in [JUDGES.md](JUDGES.md).

### Deployed contracts

| Contract | Role | Address |
|---|---|---|
| **Strike program** (Anchor, 21 instructions) | Owns every round, level, parlay and the vault | [`7Gc2s5Tx…Ey8d`](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d?cluster=devnet) |
| **Predict pm-AMM program** | The AMM every round trades on; Strike drives it by CPI | [`GV1FMGHR…N16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| **Pyth receiver program** | Holds the verified price updates Strike reads | [`rec5EKMG…tFJ`](https://explorer.solana.com/address/rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ?cluster=devnet) |
| **Metaplex Token Metadata** | Names each round's Up and Down tokens | [`metaqbxx…18x1s`](https://explorer.solana.com/address/metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s?cluster=devnet) |

Accounts the Strike program owns:

| Account | Address |
|---|---|
| Config | [`7Aj6r5Gv…3AxE`](https://explorer.solana.com/address/7Aj6r5GvHh93GUVi2izaNdt4a4Ao6xWNnRaNV5WW3AxE?cluster=devnet) |
| Treasury (authority of every pm-AMM market) | [`5Q1oELkb…VZCs`](https://explorer.solana.com/address/5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs?cluster=devnet) |
| Treasury USDC account | [`ADWfCjCM…TS4Y`](https://explorer.solana.com/address/ADWfCjCMFrWxh6V3eNc5KVqzitXHqpZuaW21oSqTS4AY?cluster=devnet) |
| House vault | [`8qJsML5A…MW6`](https://explorer.solana.com/address/8qJsML5Arb8d4VzBca2VHBJzrMBqhWN9yGCP7HohMW6?cluster=devnet) and share mint [`8biEdhQD…ZGbN`](https://explorer.solana.com/address/8biEdhQD1qEgNXquc4qehSRGgn7NpUpkfmTdvL3pbZGN?cluster=devnet) |
| SOL asset | [`DWkgwmuv…1vAW`](https://explorer.solana.com/address/DWkgwmuvmPTXARx8EVf9Vg95qR4wTBDwbYz3WTyg1vAW?cluster=devnet) |
| BTC asset | [`BnLtQM1m…bcts`](https://explorer.solana.com/address/BnLtQM1mG1hrs5fUhH6BTRhvMLsZp9cWAiSrD8HbcDts?cluster=devnet) |
| ETH asset | [`BReF67KG…YEF`](https://explorer.solana.com/address/BReF67KGqUSR8cMAZRotXkPZbnXw9qFdnyYzzCyfdYEF?cluster=devnet) |
| Collateral (devnet mUSDC) | [`3WQ8hCqT…EWZ`](https://explorer.solana.com/address/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| The example round | Round [`ARH54YPY…eiAT`](https://explorer.solana.com/address/ARH54YPYJjJTkZgJPx6gEkao9jYih1tDS8r7DdPMeiAT?cluster=devnet) and its pm-AMM market [`67VZpzev…D6st`](https://explorer.solana.com/address/67VZpzevxwTBU2UwfNxUGQNSnCvFU1hwN2ZiVwByD6st?cluster=devnet), whose authority is the treasury, not a person |

### Verified build, security.txt and IDL

The deployed program can be checked against this repository by anyone, without trusting us.

| Check | Status | Proof |
|---|---|---|
| **Verified build** | ✅ Verified by OtterSec | On-chain hash `553c776b…62e5b6` equals a reproducible Docker build of this repo. [Status](https://verify-devnet.osec.io/status/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d) · [upload transaction](https://explorer.solana.com/tx/McFArp1qEsagH1yQDe9SekPyMamDjUnn5F1CEiEiYHcxbFrp4KL9uobp5xQMncE4TGvDGpSyQS2MWps48C4ZtaR?cluster=devnet) · [Explorer tab](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d/verified-build?cluster=devnet) |
| **security.txt** (in the binary) | ✅ Embedded | `security_txt!` in [`lib.rs`](programs/strike/src/lib.rs): contact, policy, source code |
| **security.txt** (program metadata) | ✅ Published | Metadata account [`6STFAqJY…TBurB`](https://explorer.solana.com/address/6STFAqJYj5C6HUFn5m3KnFnWoA8bSGzs1e6GwBjTBurB?cluster=devnet), contents in [`security.json`](security.json) · [Explorer tab](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d/security?cluster=devnet) |
| **IDL** | ✅ Published on-chain | All 21 instructions · [Explorer tab](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d/idl?cluster=devnet) |
| **Upgrade authority** | ⚠️ Single key | [`5XPdQ…kpFqH`](https://explorer.solana.com/address/5XPdQGRroRqUycg4rCsLV5ir7owe87jLn7vDGXjkpFqH?cluster=devnet); a multisig comes before mainnet ([SECURITY.md](SECURITY.md)) |

Reproduce the hash yourself (needs Docker and `cargo install solana-verify`):

```sh
solana-verify verify-from-repo -u devnet \
  --program-id 7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d \
  https://github.com/LSUDOKO/strike --commit-hash 8751de201c84ecc6bef07e3cc5f27277b2bc5554 \
  --library-name strike --arch v3 \
  --base-image solanafoundation/solana-verifiable-build:4.3.0
```

### One round, transaction by transaction

```mermaid
sequenceDiagram
    participant K as Keeper
    participant P as Pyth receiver
    participant S as Strike program
    participant A as pm-AMM
    participant T as Trader
    K->>P: 1. Post the 10:00 price (verified)
    K->>S: 2. open_round
    S->>A: initialize_market + deposit_liquidity (treasury seeds 50 mUSDC)
    T->>A: 3. Buy Up or Down (swap, 2% fee)
    T->>A: 4. Sell back any time before the close
    K->>P: 5. Post the 11:00 price (verified)
    K->>S: 6. settle_round
    S->>A: resolve_market (Up or Down, from Pyth)
    K->>S: 7. recycle_round
    S->>A: claim_lp_residuals (seed back to treasury)
    T->>A: 8. claim_winnings (1 USDC per winning token)
```

| Step | What happens | Transaction | Result you can check |
|---|---|---|---|
| **1. Price posted** | The keeper posts the first Pyth update of the hour. It is verified on-chain | [VAA verification](https://explorer.solana.com/tx/DYqhbGwLr1GZi71HATbFBW1YWjUsR3Cp11gRjzv5FktHAkmwaVaJydD9hC9Z8v6dQqZpY3yjfGiHU9zHMKghHfu?cluster=devnet) | Strike price 59.3743, published 10:00:00 |
| **2. Round opens** | `open_round` reads that price, creates the pm-AMM market (the treasury is its authority) and seeds it with 50 mUSDC | [open_round](https://explorer.solana.com/tx/65BkbfzP5TzRXqxhPBVqDb5T6WA8dntMCLcjfrMjbRCbnXFYcNfZH6EnugdT5GYtRKjvxJSw6YmtyR9iUgj1dc5J?cluster=devnet) | A new market and Round account; the strike is stored on-chain |
| **3. A trader buys** | The wallet signs one swap on the pm-AMM. 2% fee: 1% to the pm-AMM, 1% to the Strike treasury | [Buy 5 mUSDC of Up](https://explorer.solana.com/tx/4QhpTCzQy4upXzQbKU5Gpo8fM4cBHm2nhGdyuEoWkQ8VqyxLj3pcbZQ4UnVsWr6gKYjng4D1GjQQ4ntam2pd5ZmD?cluster=devnet) | 9.437129 Up out, 0.05 mUSDC to the treasury, P(Up) 0.500 to 0.538 |
| **4. A trader sells** | Any position can be sold back before the close, quoted by simulating the swap | [Buy 2 mUSDC Up](https://explorer.solana.com/tx/5ULyG7ccQri8zLLnaXA4hMZmXSu6sYVFX2msy52Uux9dAvnATzDSEbj5nt1EVJDrvsHjEBoPHwW5LoYyZkQqvnnQ?cluster=devnet), then [sell 3.854054 Up](https://explorer.solana.com/tx/3N3dkNdVMqf7VN593eHWnvy3HXzFCv9Wr1RFGc6EWPT7MargLBuDxAnS61ps9AyvySqiTy8mqewRS6WWgsNqaPfB?cluster=devnet) | Quoted 1.920791, received 1.920782 mUSDC |
| **5. Close price posted** | The first Pyth update at or after 11:00 is posted and verified | [VAA verification](https://explorer.solana.com/tx/5qz9MCxkq6QpgU5wq2XhCELsVeN41k1UQFgSdVHrWXjPQkVKCNwufERkcenLb2ehbgCHc2P434igDPNV581TCxvu?cluster=devnet) | Close price 59.8448, published 11:00:00 |
| **6. Settled by the program** | `settle_round` accepts only that update, computes the outcome and resolves the market. No person picks the result | [post update + settle_round](https://explorer.solana.com/tx/2zp7HWM2XjCgtb9DMbgtwEfzvw95wbHrC8e3woT4y45JJCjCx25DfYSUjJRFG2CGbLwmjLGU7x2BiYeYA54n1Qf3?cluster=devnet) | 59.8448 > 59.3743, so **Up** |
| **7. Recycled** | `recycle_round` returns the seed's remainder and fees to the treasury, ready for the next round | [recycle_round](https://explorer.solana.com/tx/5JqwVnhy1guDHS226r1Ri5MRbwJwd8dzqMHivmkz7Puw1Kx3HmYcALjpQnoVmojSznv8TpdcLHswPYojcqi37Jx5?cluster=devnet) | Treasury USDC back up |
| **8. Winner claims** | 1 USDC for each winning token, even after the recycle | [claim_winnings](https://explorer.solana.com/tx/22SfFJEidRnWjgDJam7b5MkLrZXTouxmMbCd8EWkwzpYa9HMN1QThnMartqof3DR8E1aoFAuv61sq3uZRcxRUpaS?cluster=devnet) | 9.437129 mUSDC paid for 9.437129 Up tokens |

### Other transactions on devnet

| What | Transactions |
|---|---|
| **Trade through the app** (connect, buy, sell, claim) | [buy 3 mUSDC Up](https://explorer.solana.com/tx/5FPtmDy6KkAYtqw1QF8eu3rBzo61Sz3riAjgGTBnvfbdXFggWdvQtJeKdQWb92iGm7ggY7WBV5aGUvUCdrTsxmxn?cluster=devnet), [sell 5.64 Up](https://explorer.solana.com/tx/59jLi8gX7pLokYHSTNds3wLUhNhg7mEc9CfCzohZkJQGn5CpGMujXpRQPn81FoPEhK8bj1AqjxPdo1PaRXWdTNr4?cluster=devnet), [claim 3.80 mUSDC](https://explorer.solana.com/tx/519uWtADG2PKv1b3smiGtXrH4mpbn2hGtG6UQLAd2FrVCL9forvhJYgfxbSphWGUjAC6dxsKvB6f4hvBbFC9TBp4?cluster=devnet) |
| **Bet from a Blink** | [1 mUSDC Down on ETH](https://explorer.solana.com/tx/igcCkL7RRjF4LDzaas9Y5FoNuRa3zZHvd6EwXa8BppUYbb3mmfVapquHZtcDCNkW9irrxgxzFM8gQoBmpLXYLzP?cluster=devnet), from a transaction the Blink API returned |
| **15-minute round** (SOL 13:45 to 14:00) | [open](https://explorer.solana.com/tx/3gVZu97kg6Wirr2YPkpANCGUprvf7efQUWccxi8CHjzhvTpb9HJ7dK5AW5anjZ8aYV4tKNMZfkxdkh2qz8kweEDv?cluster=devnet), [settle](https://explorer.solana.com/tx/2CwehJ7EcrrDi8isRHJHDwNUxeW2cHVqUwkYogME9CsUutLBSEgyGnkKonhafcLLeDtxY8szgUdm2HLybrBgepxx?cluster=devnet) |
| **Level round** (anyone opens a market at a price) | [post Pyth price](https://explorer.solana.com/tx/62x8ryDK7GWoASeDLyzhAvnypkocBo5vaZS8BNNQTaga9KoyQi8tsp9qyEd4YLYuj9wTKzmPhLMgv1VKCWS5Y1Rb?cluster=devnet), [open_level_round](https://explorer.solana.com/tx/5pnPgrRRfX9iF4p7Jd6x8sZKfaQZfWQ78tbTcSMmGj4fm27egZCM3fpzdpW2ynxrijMjVX8eT8DPwueWCVxMn9kA?cluster=devnet), [close price](https://explorer.solana.com/tx/3YmfN6pREskn6s26iC96uKMVKyEkm8szKdudSTedD1uUfYanEyhpoZ6G94YVU5hz7cG3LFVHxDSTKcmSwZwnj3p1?cluster=devnet) |
| **Parlay** (a win buys the next hour) | [create_parlay](https://explorer.solana.com/tx/5QBtQ6uGsxqz68C7rwEKrBwLhTSmT1agnqNjvatxq5Mm3Pnv2KB8yMSDsvBUYtdWQXmBsD1WywAqtk8izsNaYw2t?cluster=devnet), [advance_parlay](https://explorer.solana.com/tx/4s5G2cpE3yBAPLcW1j4m7GisJyxEYVktHFxv2JXzsrNAsyamtd5rjwwQrFsWe5SGNcMfi8uP2daYwM7gGhiDytn4?cluster=devnet) |
| **House vault** | [init_vault](https://explorer.solana.com/tx/4EFtkWSUxXNp53PdRCJAbD5143tcYRvnFfEdF4oN37EdTiDS19TDfdG44hpLz5M48GRQyNwXX4HrTadZKXbtTPDq?cluster=devnet), [deposit 5 mUSDC](https://explorer.solana.com/tx/2VHZ9zJ9dmMRogM2Uqbpc3zULQGJYPNPS6dwC61NeMKxenTN7bvJVeW5hHYz1FsmtweMwTfGg3gHrBjkULJHZ2P3?cluster=devnet), [withdraw 2 shares](https://explorer.solana.com/tx/dBDx5k5cWQMSW7y7P2T5hmhjvs9z9FTSVmeGLFQYbk4owqdxXuqy4519geToFdFrvEjJUZKA3bt2Che1q6maLwT?cluster=devnet) |
| **Program upgrades** | [parlay upgrade](https://explorer.solana.com/tx/4aRbr7cxC5kYxFge1y1FFMGNwz6LCavbxoi3N616QQo3NruWw8dd3KEEk9Anat8FzSgCftVByPc277ZRqtx68ti7?cluster=devnet), [vault upgrade](https://explorer.solana.com/tx/3xsZN866NneME952iJW3UrrR3654EBbkXZsfZqEkgekXzYsFrZ1D5wLETFHirhRSn75z1ekw4L6nhgJFRKH9KgHR?cluster=devnet) |
| **Faucet** (a new wallet gets 0.06 SOL) | [faucet transfer](https://explorer.solana.com/tx/3uqzSGbR7CMd5fq2yX2qQo5X7Dt5fzqkYdLk3rjcPnonYNoJ525cZMoXSGGszNMysYuxVihcuQJVRKsYdrevWKZA?cluster=devnet) |

**Check the latest ones yourself.** Every trade pays 1% to the treasury, so the treasury USDC account's
[history](https://explorer.solana.com/address/ADWfCjCMFrWxh6V3eNc5KVqzitXHqpZuaW21oSqTS4AY?cluster=devnet)
lists every Strike trade, and [/api/stats](https://strike-phi-sooty.vercel.app/api/stats) lists them with signatures.

### How a trader uses it

1. **Open the app** and connect Phantom or Solflare. A new wallet gets free devnet SOL and test USDC from the faucet in one click.
2. **Pick a round** (SOL, BTC or ETH, hourly or 15-minute). The board shows the question, the strike price, the time left and the pool's odds.
3. **Choose Up or Down** and an amount. The app simulates the swap and shows the exact payout before you sign.
4. **Sign once.** One transaction swaps your USDC for Up or Down tokens on the pm-AMM.
5. **Hold or sell.** Sell back to the pool any time until 5 seconds before the close.
6. **The round settles itself.** The program reads the Pyth price and resolves the market. You do nothing.
7. **Claim.** Each winning token pays 1 USDC from the Positions page.

## Architecture

<img src="docs/media/architecture/strike-architecture.png" alt="Architecture: the keeper and Pyth feed the Strike program, which seeds and trades the pm-AMM pool and pays the treasury; the web app, Blinks, the SDK and the MCP server build the same instructions" width="100%" />

<sub>Drawn in Excalidraw: open <a href="docs/media/architecture/strike-architecture.excalidraw"><code>strike-architecture.excalidraw</code></a> at excalidraw.com to edit it.</sub>

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#fde7f6','primaryBorderColor':'#e544bd','primaryTextColor':'#0e0f14','lineColor':'#8f72ea','secondaryColor':'#ece6fd','tertiaryColor':'#e3f1fc','clusterBkg':'#fbf1f9','clusterBorder':'#bba9f7'}}}%%
flowchart LR
    subgraph Clients
      W[Web app<br/>Next.js]
      B[Blinks on X]
      M[MCP server<br/>for agents]
      SDK[TypeScript SDK]
    end
    subgraph Offchain["Off-chain, no special power"]
      K[Keeper<br/>GitHub Actions, every 15 s]
      HE[Pyth Hermes]
    end
    subgraph Solana["Solana devnet"]
      S[(Strike program<br/>21 instructions)]
      P[(Pyth receiver<br/>PriceUpdateV2)]
      A[(pm-AMM<br/>one market per round)]
      TR[(Treasury PDA<br/>+ vault)]
    end
    HE -- signed updates --> K
    K -- post update --> P
    K -- open / settle / recycle --> S
    P -- verified price --> S
    S -- CPI: create, seed, resolve --> A
    A -- 1% of every trade --> TR
    TR -- seeds each pool --> A
    W -- swaps and claims, wallet signs --> A
    B -- unsigned bet --> A
    M -- unsigned bet --> A
    SDK -- builds instructions --> A
    W -- levels, parlays, vault --> S
```

| Component | Path | Job |
|---|---|---|
| Strike program | [`programs/strike`](programs/strike) | Owns every round; opens, settles and recycles them from Pyth; levels, parlays, vault |
| SDK | [`sdk`](sdk) | PDAs, market ids, decoding, swap/claim builders, fair value, hedge sizing; shared by app, keeper and MCP |
| Keeper | [`keeper`](keeper) | Every 15 s plans what is due, posts the Pyth update for the exact time and sends the permissionless instruction |
| App | [`app`](app) | Next.js 16: trade, hedge, positions, rounds, leaderboard, vault, Actions API, faucet |
| MCP server | [`mcp`](mcp) | Four tools for AI agents; holds no key |

More detail: [docs/architecture.md](docs/architecture.md) (components, one round step by step, failure handling).

## On-chain numbers

All read from devnet, not from a database. Live versions: [/stats](https://strike-phi-sooty.vercel.app/stats),
[/rounds](https://strike-phi-sooty.vercel.app/rounds), [/vault](https://strike-phi-sooty.vercel.app/vault).

<img src="docs/media/charts/outcomes.png" alt="Chart, 8 Dec 2026 snapshot: settled rounds by asset — SOL 33 Up, 42 Down; BTC 9 Up, 7 Down; ETH 7 Up, 9 Down (live counts in the traction table above supersede this snapshot)" width="100%" />

<table>
<tr>
<td width="50%"><img src="docs/media/charts/fees.png" alt="The 2% trade fee: 1% to the pm-AMM protocol, 1% to the Strike treasury" /></td>
<td width="50%"><img src="docs/media/charts/vault.png" alt="House vault chart, 8 Dec 2026 snapshot: 971.75 mUSDC, 721.75 idle and 250 seeding rounds, share price 1.0551" /></td>
</tr>
</table>

<sub>Charts are snapshots read on 8 December 2026; the live endpoints above are the current numbers.</sub>

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#e544bd','primaryBorderColor':'#c02f9c','primaryTextColor':'#ffffff','lineColor':'#8f72ea','taskBkgColor':'#bba9f7','taskBorderColor':'#8f72ea','activeTaskBkgColor':'#e544bd','activeTaskBorderColor':'#c02f9c','doneTaskBkgColor':'#0b8a5f','doneTaskBorderColor':'#0b8a5f','critBkgColor':'#d23a2a','sectionBkgColor':'#fbf1f9','altSectionBkgColor':'#ece6fd','gridColor':'#e9e2f7','todayLineColor':'#e544bd'}}}%%
gantt
    title One hourly round (SOL, 10:00 to 11:00 UTC)
    dateFormat HH:mm:ss
    axisFormat %H:%M
    section Program
    open_round (window 120 s)   :done, o, 10:00:00, 2m
    settle_round                :crit, s, 11:00:00, 1m
    recycle_round               :r, 11:01:00, 1m
    section Traders
    Buy and sell Up or Down     :active, t, 10:00:05, 3595s
    Claim 1 USDC per winning token :c, 11:01:00, 9m
```

## Features in depth

<details open>
<summary><b>Hourly and 15-minute rounds</b></summary>

One round per asset (SOL, BTC, ETH) every hour, and 15-minute rounds where enabled, each at its own
address ([`constants.rs`](programs/strike/src/constants.rs) `round_len_seed`). The keeper opens them
within seconds of the boundary; anyone can do it instead.
</details>

<details>
<summary><b>Big move (volatility rounds)</b></summary>

"Moves" pays if the close is more than 0.40% from the open, either way; "Stays" pays otherwise
([`oracle.rs`](programs/strike/src/oracle.rs) `moved_beyond`, `VOL_BAND_BPS = 40`). A volatility round
cannot be settled as a directional one (test `a_volatility_round_cannot_be_settled_as_directional`).
</details>

<details>
<summary><b>Levels: open your own market</b></summary>

Hourly rounds ask "up or down from the start?". Level rounds ask what a holder cares about: *will SOL
close above $58.70 at 18:00 UTC?* Anyone can open one for a level within 20% of the live price (25 bps
steps), ending on any hour up to a day ahead. A holder who buys Down is paid if SOL closes at or below
the level: liquidation insurance with a known price. The program sets the level from a fresh Pyth price,
opens the pool at the model's fair price and refuses levels it cannot price (outside 5–95%). Open one with
`POST /api/level`, the SDK's `openLevelRoundIx`, or the MCP tool `prepare_level_round`
([docs/api.md](docs/api.md#open-your-own-market-at-a-level)).
</details>

<details>
<summary><b>Let it ride (on-chain parlays)</b></summary>

Two or three hourly calls in a row. Each win rolls the whole payout into the next hour's call on-chain
([`instructions/parlay.rs`](programs/strike/src/instructions/parlay.rs)); if a later round never opens,
the parlay cashes out. Eight tests in [`tests/parlay.rs`](programs/strike/tests/parlay.rs), including a
theft attempt.
</details>

<details>
<summary><b>Hedge a Phoenix perp</b></summary>

The trade page reads the wallet's Phoenix positions, shows what a 1% move against the position costs,
and fills in a bet on the other side sized to pay that back if the hour closes against it. It pays on the
price at the end of the hour, not on moves inside it ([`sdk/src/hedge.ts`](sdk/src/hedge.ts)).
</details>

<details>
<summary><b>Be the house (vault)</b></summary>

The treasury seeds every pool and earns 1% of every trade. Anyone can deposit mUSDC for shares priced at
the treasury's value (idle USDC plus the seed in running rounds, at cost) and withdraw whenever that much
is idle. Once the vault exists, the admin's treasury withdrawal is locked for good
([`instructions/vault.rs`](programs/strike/src/instructions/vault.rs)).
</details>

<details>
<summary><b>Blinks, MCP and the public API</b></summary>

- **Blinks:** `GET https://strike-phi-sooty.vercel.app/api/actions/bet?symbol=SOL` describes the live
  round and offers Bet Up and Bet Down; `POST` simulates the swap and returns an unsigned transaction with
  the minimum output 2% under the simulation.
- **MCP:** `list_live_rounds`, `list_settled_rounds`, `prepare_bet`, `prepare_level_round`. The server
  holds no key; the wallet's owner signs ([mcp/README.md](mcp/README.md)).
- **HTTP API:** rounds, prices, volatility, stats, vault, level rounds and parlays for bots and other
  sites ([docs/api.md](docs/api.md)).
</details>

<details>
<summary><b>Leaderboard from the chain</b></summary>

Every trade pays the treasury 1%, so the treasury USDC account's history lists every trade.
[/stats](https://strike-phi-sooty.vercel.app/stats) computes traders, trades, volume and fees from it and
ranks wallets by profit on settled rounds and by the Brier score of the prices they paid. Team, keeper and
parlay trades are counted apart ([`app/lib/stats.ts`](app/lib/stats.ts)).
</details>

<details>
<summary><b>Free start</b></summary>

The faucet sends test USDC and, to a wallet with under 0.03 SOL, 0.06 devnet SOL, so a new wallet needs
nothing else to trade ([`app/lib/faucet.ts`](app/lib/faucet.ts)).
</details>

<details>
<summary><b>All 21 program instructions</b></summary>

| Group | Instructions |
|---|---|
| Admin | `initialize_config`, `update_config`, `add_asset`, `set_asset_active`, `enable_short_rounds`, `disable_short_rounds`, `enable_vol_rounds`, `disable_vol_rounds`, `withdraw_treasury` |
| Rounds (permissionless) | `open_round`, `settle_round`, `recycle_round` |
| Levels | `open_level_round`, `settle_level_round`, `recycle_level_round` |
| Parlays | `create_parlay`, `advance_parlay`, `withdraw_parlay` |
| Vault | `init_vault`, `vault_deposit`, `vault_withdraw` |
</details>

## Integrations

| Integration | Kind | Status | Config |
|---|---|---|---|
| Solana devnet RPC | Chain | Active | `RPC_URL`, `NEXT_PUBLIC_RPC_URL` (public devnet RPC if empty) |
| Predict pm-AMM | Protocol (CPI) | Active | Program id in [`deployments/devnet.json`](deployments/devnet.json) |
| Pyth receiver + Hermes | Oracle | Active | `PYTH_API_KEY`, server-side only |
| Phoenix | Perp positions (read) | Active | None |
| Solana Actions | Blinks | Active | [`/actions.json`](https://strike-phi-sooty.vercel.app/actions.json) |
| Model Context Protocol | AI agents | Active | `STRIKE_URL` (defaults to the live app) |
| Vercel | App hosting | Active | Project root `app` |
| GitHub Actions | CI and hosted keeper | Active | Repository secrets `KEEPER_KEYPAIR`, `PYTH_API_KEY`, `RPC_URL`, `ALERT_WEBHOOK_URL` |
| Doppler | Secrets | Active | `doppler run --project strike --config dev -- <command>` |

Full reference with data flow, retries and fallbacks: [INTEGRATIONS.md](INTEGRATIONS.md).

**Pyth, in one block** (the other load-bearing integration): the keeper posts signed Hermes updates to the
Pyth receiver program, and [`oracle.rs`](programs/strike/src/oracle.rs) (`first_price_at_or_after`,
`open_price_bps`) verifies them on-chain — a forged or wrong-feed update is rejected, so neither opener
nor settler can pick a price. Remove Pyth and no round can open at a fair strike or resolve at all.
Proof: the [step-by-step round](#contracts-and-transactions-step-by-step) links the verification, open
and settle transactions, and [JUDGES.md](JUDGES.md) rows name the rejecting tests. RPC endpoints are
configurable (`RPC_URL` / `NEXT_PUBLIC_RPC_URL` in [.env.example](.env.example)); the public demo URLs
above work logged out for reading the board and stats, while trading always needs a wallet signature.

## Built during this hackathon

The repo history starts with the scaffold commit `0d04f99` on 6 December 2026 and runs to the
calibration fix `ce855f6` on 9 December 2026 — **200+ commits**, in small steps inside the event window
(verify: `git log --reverse --format='%h %ad %s' --date=short | head -3` and `git rev-list --count HEAD`).
Everything in this repo — the Anchor program, SDK, keeper, app, MCP server and tests — was written in
that window. The only pre-existing code is credited third-party work used as libraries/protocols: the
Predict pm-AMM (MIT, [sparkfun-labs/pm-amm](https://github.com/sparkfun-labs/pm-amm)) and Pyth feeds.
Nothing was renamed or recycled from an earlier project.

## Run it

**Use the packages without cloning.** Each [release](https://github.com/LSUDOKO/strike/releases/latest) attaches the
TypeScript SDK and the MCP server as tarballs:

```sh
npm install https://github.com/LSUDOKO/strike/releases/download/v0.1.0/strike-sdk-0.1.0.tgz
npm install https://github.com/LSUDOKO/strike/releases/download/v0.1.0/strike-mcp-0.1.0.tgz
```


Requirements: Rust 1.97 (pinned), Solana CLI 4, Anchor 1.2, Node 22, pnpm 11, a Pyth Hermes API key.

```sh
pnpm install
anchor build && cargo test -p strike   # the program and its 78 tests
pnpm -r test                           # sdk, keeper, mcp and app: 74 tests

# keeper on devnet; KEEPER_KEYPAIR defaults to ~/.config/solana/id.json
PYTH_API_KEY=... pnpm -F @strike/keeper start

# app on http://localhost:3000; the Hermes key stays on the server
PYTH_API_KEY=... pnpm -F @strike/app dev
```

Copy [`.env.example`](.env.example) for the full list of variables. Secrets live in Doppler; nothing
secret is committed. Running the keeper and app in production, costs and admin tasks:
[docs/operations.md](docs/operations.md).

## Devnet deployment

| | Address |
|---|---|
| Program | [`7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d`](https://explorer.solana.com/address/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d?cluster=devnet) |
| Config | [`7Aj6r5GvHh93GUVi2izaNdt4a4Ao6xWNnRaNV5WW3AxE`](https://explorer.solana.com/address/7Aj6r5GvHh93GUVi2izaNdt4a4Ao6xWNnRaNV5WW3AxE?cluster=devnet) |
| Treasury | [`5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs`](https://explorer.solana.com/address/5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs?cluster=devnet) |
| Collateral (pm-AMM devnet mUSDC) | [`3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`](https://explorer.solana.com/address/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| Vault (opened 8 Dec 2026, 12:38 UTC) | [`8qJsML5Arb8d4VzBca2VHBJzrMBqhWN9yGCP7HohMW6`](https://explorer.solana.com/address/8qJsML5Arb8d4VzBca2VHBJzrMBqhWN9yGCP7HohMW6?cluster=devnet) |
| Vault share mint (6 decimals) | [`8biEdhQD1qEgNXquc4qehSRGgn7NpUpkfmTdvL3pbZGN`](https://explorer.solana.com/address/8biEdhQD1qEgNXquc4qehSRGgn7NpUpkfmTdvL3pbZGN?cluster=devnet) |

The program embeds a [`security.txt`](https://github.com/LSUDOKO/strike/blob/main/programs/strike/src/lib.rs) (contact, policy and source code), which Solana Explorer shows on the program page.
The deployed program is a [verified build](https://verify-devnet.osec.io/status/7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d): its on-chain hash matches a reproducible Docker build of this repo (`solana-verify`, SBPF v3).
The upgrade authority is a single key on devnet; see [SECURITY.md](SECURITY.md).

One round followed from open to claim, with every transaction linked: [JUDGES.md](JUDGES.md).

## Security and trust

- Opening, settling and recycling are permissionless. The keeper is a convenience, not an authority.
- The admin can change the per-round seed, add or pause assets, and withdraw treasury funds until the
  vault exists. The admin cannot pick a strike, a close or an outcome.
- A forged price account is rejected (`Account<'info, PriceUpdateV2>` checks the owner), and only the
  first update at or after each time is accepted.
- The program is upgradeable; on devnet its upgrade authority is the deployer key
  `5XPdQGRroRqUycg4rCsLV5ir7owe87jLn7vDGXjkpFqH`. Before real money it should move to a multisig or be
  made immutable.
- The treasury is the only liquidity provider when a round opens, so it carries the LP risk.

A self-review against Trail of Bits' Solana checklist, the threat model and the findings are in
[SECURITY.md](SECURITY.md) and [docs/security.md](docs/security.md). This is an internal review, not an
independent audit.

## Performance and limits

- Each round locks about 0.028 SOL of rent in pm-AMM accounts that cannot be closed, plus the seed while
  the round runs. Three assets every hour is about 2 SOL a day.
- The app reads every round account on each refresh (cached 5 s); an indexer is needed once rounds number
  in the thousands. The stats page rescans the treasury's last 4,000 transactions every 10 minutes.
- Settlement is binary at expiry, not a barrier: touching the strike during the hour does not count.
- Rounds the keeper misses by more than two minutes are skipped, not opened late.
- The vault prices running rounds at their seed, not their marked value, so a holder can withdraw before
  a losing round is recycled and leave the loss to the others.
- Level rounds open only where the pm-AMM can price them (5–95%), so far levels need a longer horizon.
- The SOL faucet has no rate limit beyond the wallet's own balance; its key holds a small balance.

## Business

Strike is built to be a business, not a demo: it earns on every trade from the first one, its cost per
market is fixed, and the product it sells is already the most traded format in prediction markets.

### The market

<table>
<tr>
<td width="50%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-06.jpg" alt="Market: a $44B market that grew 4x in a year" /></a></td>
<td width="50%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-07.jpg" alt="Market fit: short crypto calls are the most traded format" /></a></td>
</tr>
</table>

| Signal | Number | Source |
|---|---|---|
| Prediction-market volume in 2025 | **$44B** ($21.5B Polymarket, $17.1B Kalshi) | Keyrock and Dune report, via Forbes, Dec 2025 |
| Growth from 2024 to 2025 | **More than 4x** (about $9B to over $40B) | KPMG, *Prediction markets: paths to entry*, 2026 |
| US prediction-market volume, October 2026 | **$120.7B** in one month, up 64% on September | DeFi Rate, Nov 2026 |
| Share of Polymarket trades that are crypto Up/Down calls | **59.6%** of 15.0M trades | Vultax Research, Aug to Sep 2026 |
| 5 and 15-minute Up/Down contracts | **More than half** of crypto trading on Polymarket and Kalshi, about $70M a day | crypto.news, March 2026 |
| One series: Bitcoin Up or Down (15 min) on Polymarket | **$970M** traded since 1 March 2026 | Marketlens |
| Solana perps volume, Q3 2025 | **$121B**, up 57% on the quarter | Syndica |

**Market fit.** The format Strike sells (a short call on whether a coin closes up or down) is already what
prediction-market traders buy most. Today it lives on order books with a resolver. Strike brings it to
Solana with three things those venues lack: a result the program computes from Pyth, a pool that always
quotes, and open access for any wallet, app, bot or agent.

### Business model

<table>
<tr>
<td width="50%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-10.jpg" alt="Business model: the house earns 1% of every trade" /></a></td>
<td width="50%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-11.jpg" alt="Unit economics: revenue grows with volume, costs do not" /></a></td>
</tr>
</table>

Every buy and sell pays a 2% fee on the pm-AMM: 1% to the pm-AMM protocol and **1% to Strike's
treasury**, as each market's creator. That is the same take rate the largest venue already charges:
Kalshi earned $263.5M in fees on $22.9B of volume in 2025, about 1.15% (KPMG, 2026).

| Who | What they get | What Strike earns |
|---|---|---|
| Traders | A short-dated call on SOL, BTC or ETH that pays the minute the hour ends | 1% of every buy and sell, into the treasury |
| Perp traders | A one-click hedge for the hour, sized from their Phoenix position | The same 1% |
| Holders | Insurance on a price level, up to a day ahead | The same 1% |
| Vault depositors | A share of the house: its fees, and the pools' gains and losses | Liquidity that lets Strike seed more pools |
| Bots, sites and agents | A public API, Blinks and MCP tools to open and trade Pyth-resolved markets | Distribution: every trade pays the same fee |

### Unit economics

| Daily volume | House revenue a day | A year |
|---|---|---|
| $100K | $1K | $0.37M |
| $1M | $10K | $3.65M |
| $10M | $100K | $36.5M |

<sub>Scenarios at the 1% house fee, not forecasts.</sub>

| Cost per market | Amount |
|---|---|
| Account rent | About 0.028 SOL a round, about 2 SOL a day for three assets hourly |
| Seed liquidity | 50 USDC per round, returned to the treasury when the round is recycled |
| Resolution | None: the program settles from Pyth, so there are no resolvers and no dispute desk |
| Market making | None: the pm-AMM pool quotes every round |

Measured on devnet: a 5 mUSDC Up bet on the SOL 10:00 round paid the treasury 0.05 mUSDC, and the vault's
share price stood at 1.0551 on 8 December. Revenue scales with volume; the cost per round does not.

### Go to market

<a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-12.jpg" alt="Go to market: meet traders where they are" width="100%" /></a>

| Channel | How Strike reaches it | Built today |
|---|---|---|
| Perp traders on Solana | The hedge page reads a Phoenix position and offers the bet that offsets it for the hour | The [Hedge tab](https://strike-phi-sooty.vercel.app) and [`sdk/src/hedge.ts`](sdk/src/hedge.ts) |
| Crypto Twitter | Every live round is a Blink: bet Up or Down from a post on X | [`app/app/api/actions/bet`](app/app/api/actions/bet/route.ts) |
| Bots and AI agents | A public API, a TypeScript SDK and an MCP server that prepares unsigned bets | [`sdk/`](sdk), [`mcp/`](mcp) |
| Liquidity providers | The vault: deposit USDC, own a share of the house and its fees | [`/vault`](https://strike-phi-sooty.vercel.app/vault) |

Every channel builds the same on-chain instructions, so every trade pays the same fee.

### Competition and positioning

<a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-13.jpg" alt="Competition: why Strike settles differently" width="100%" /></a>

| | Strike | Polymarket-style (vote-resolved) | Kalshi-style (regulated venue) |
|---|---|---|---|
| Who decides the result | The program, from a signed Pyth price | Token holders or a resolver | The venue |
| When winners are paid | The minute the round settles | After the challenge window | When the venue settles |
| Liquidity in every market | pm-AMM pool, seeded automatically | Order book, needs market makers | Order book, needs market makers |
| Who can build on it | Anyone: open program, SDK, Blinks, MCP | API on top of the venue | API on top of the venue |

### Traction

<table>
<tr>
<td width="50%"><a href="docs/pitch/Strike-pitch.pdf"><img src="docs/pitch/slide-09.jpg" alt="Traction: live, settling every hour" /></a></td>
<td width="50%">

- **131** pm-AMM markets opened by the program since 6 December
- **126** resolved from Pyth and recycled, with **0** human resolvers
- **About 6,550 mUSDC** of liquidity seeded into pm-AMM pools
- **79** trades from 10 counted wallets (2 external before 9 Dec; 8 project test wallets since — see [Traction](#traction-on-the-pm-amm)), 28.60 mUSDC of volume, 0.40 mUSDC of fees to the house
- **152** automated tests passing

Full breakdown and how to check it: [Traction on the pm-AMM](#traction-on-the-pm-amm).

</td>
</tr>
</table>

### Before real money

An independent audit, a multisig upgrade authority, a second keeper and a dedicated RPC. The security
review and its findings are in [SECURITY.md](SECURITY.md). Any real-money launch also needs
jurisdiction-by-jurisdiction legal clearance first — for example India's Promotion and Regulation of
Online Gaming Act, 2025 (in force 1 May 2026) bans online money games
([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254606&lang=1&reg=3)). Strike today is
devnet-only with test USDC: no paid entry and no cash prizes are offered anywhere.

## Documentation

| Document | What it covers |
|---|---|
| [JUDGES.md](JUDGES.md) | Every claim, where it is in the code, and a transaction or test that proves it |
| [TESTING.md](TESTING.md) | Test strategy, commands and the results of the last run |
| [SECURITY.md](SECURITY.md) | Threat model, trust assumptions, findings and how to report an issue |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Every external system: purpose, config, failure handling |
| [docs/architecture.md](docs/architecture.md) | Components, one round step by step, failure handling |
| [docs/api.md](docs/api.md) | Public HTTP API for bots, sites and agents |
| [docs/operations.md](docs/operations.md) | Running the keeper and app, costs, monitoring, admin tasks |
| [docs/security.md](docs/security.md) | Checklist coverage and what a stranger can do |
| [docs/design.md](docs/design.md) | Design spec |
| [docs/demo-script.md](docs/demo-script.md) | Three-minute demo walkthrough |
| [docs/roadmap.md](docs/roadmap.md) | What comes next |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) | How to contribute, version history |

## Team

- **Arpit Singh** — solo builder ([GitHub: LSUDOKO](https://github.com/LSUDOKO)). Designed and built
  the full stack in this repo during the event window: the Anchor program, TypeScript SDK, keeper,
  Next.js app, MCP server and tests (verify authorship and history: `git shortlog -sn HEAD`,
  `git log --reverse --format='%h %ad %an %s' --date=short | head -3`).

## Credits

Built on [Predict pm-AMM](https://github.com/sparkfun-labs/pm-amm) (MIT) and [Pyth](https://pyth.network)
price feeds. Fonts: Archivo and Instrument Serif (SIL OFL). MIT licensed, see [LICENSE](LICENSE).

<div align="center">
<sub>Call the hour before it closes.</sub>
</div>
