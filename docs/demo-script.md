# Demo script (about 3½ minutes)

Record on devnet with a wallet that holds devnet SOL. Start a few minutes after the hour so a round is
open, and have one settled round on the Settled rounds page.

## 0:00 – 0:15 · What it is

On the trade page.

> Strike runs hourly Up/Down markets for SOL, BTC and ETH on Solana. Every hour a round opens at the Pyth
> price, trades on the pm-AMM, and settles itself from Pyth at the end of the hour. Nobody picks the
> strike or the result.

## 0:15 – 0:50 · The live round

- Point at the question: "Will SOL close above $X at 12:00 UTC?"
- Point at the dial: the arc is how much of the hour has gone; green or red is whether the price is above
  or below the strike right now.
- Read the line under it: the strike is the first Pyth price published at or after the hour, and it
  landed at `:00:00`.

## 0:50 – 1:30 · Bet

- Click **Get test USDC** if the wallet is empty.
- Pick **Up**, type 10. The quote loses "(estimate)" once the app has simulated the swap: that is the
  exact number of Up tokens the pool will mint.
- Click **Buy Up**, approve in the wallet, open the transaction link.

> The fee is 2%: half to the pm-AMM protocol, half to Strike's treasury, which seeds every round.

## 1:30 – 2:00 · Hedge a Phoenix perp

- Scroll to **Hedge a Phoenix perp**. Paste a wallet that holds a SOL perp on Phoenix.
- Read the suggestion: a long is hedged with Down, sized to pay back what a 1% drop would cost it.
- Click **Fill in … on Down**: the bet form switches to Down with that amount.

> It pays on the close at the end of the hour, not on moves inside it.

## 2:00 – 2:30 · Faster rounds, a volatility round and a parlay

- Switch the market picker to **15 minutes**: the same market, settled every quarter hour.
- Switch to **Big move** (SOL): a volatility round. It asks whether SOL ends more than 0.40% away from the
  strike in either direction, so it pays on a big move, not a direction.
- Scroll to **Let it ride**. Pick SOL Up this hour and SOL Up next hour, stake 2, place it.

> If the first hour wins, the program uses the whole payout to buy the next hour's side on-chain, with
> no click from the owner. One loss ends it; if the next round never opens, it cashes out.

## 2:30 – 2:50 · Positions

- Open **Your positions**. The new Up position shows its value at current odds and a **Sell Up** button.
- On a settled round, click **Claim**: 1 mUSDC per winning token.

## 2:50 – 3:20 · Why you can trust the result

- Open **Settled rounds**. Each row shows the strike and close with their Pyth publish times.
- Click **Market** on a row: on the explorer the pm-AMM market's authority is Strike's treasury PDA,
  not a person.
- Open the settle transaction from [JUDGES.md](../JUDGES.md): one transaction posts the Pyth update,
  runs `settle_round`, and resolves the market by CPI.

> The keeper only sends instructions anyone can send. If it stops, anyone can settle.

## 3:20 – 3:30 · Close

> Strike gives the pm-AMM the oracle resolver it lacks, and gives perp traders an hourly hedge. Code,
> tests and every transaction are in the repo.
