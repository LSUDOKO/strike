# Operations

How to run Strike on a cluster and keep it running. Commands assume the repo root and devnet.

## What must be running

| Process | Command | Needs |
|---|---|---|
| Keeper | `pnpm -F @strike/keeper start` | `PYTH_API_KEY`; a funded keypair (`KEEPER_KEYPAIR`, default `~/.config/solana/id.json`); optional `RPC_URL`, `CLUSTER`, `INTERVAL_SECS` |
| App | `pnpm -F @strike/app build && pnpm -F @strike/app start` | `PYTH_API_KEY` on the server; optional `NEXT_PUBLIC_RPC_URL` |

Secrets come from Doppler: `doppler run --project strike --config dev -- <command>`. The Hermes key is
read only by the keeper and by the app's route handlers; it never has a `NEXT_PUBLIC_` name.

The keeper pays transaction fees and the rent of the Pyth update accounts it posts (reclaimed in the same
flow). Any funded keypair works: the keeper needs no admin rights.

## Hosted keeper

`.github/workflows/keeper.yml` runs the keeper on GitHub Actions across every hour boundary (from :48
until five past). Set two repository secrets and it starts on the next schedule:

```sh
gh secret set KEEPER_KEYPAIR < path/to/funded-keeper-keypair.json
gh secret set PYTH_API_KEY          # paste the Hermes key when asked
```

Use a dedicated keypair with a little SOL for fees, not the admin key: the keeper needs no rights.
Scheduled workflows can start late; the run always covers the next boundary, and a boundary that is
missed entirely skips that hour's rounds and settles on the next run. A private repository has a
monthly minutes limit, a public one does not.

## What it costs

- Each round leaves about 0.028 SOL of rent in pm-AMM accounts, paid by the treasury. Three assets every
  hour is about 2 SOL a day.
- Each round borrows the seed (50 mUSDC on devnet) from the treasury and returns what is left at recycle.
- The keeper will not open a round the treasury cannot pay for; it keeps settling and recycling.

## Watching it

The keeper writes one JSON line per event. Every five minutes it writes a heartbeat:

```json
{"event":"heartbeat","treasurySol":1.5377597,"treasuryUsdc":825.552467,"openRounds":3,"runwayHours":14}
```

Point an uptime monitor (UptimeRobot, Better Stack or similar) at `GET /api/health` on the app: it
answers 503 with the reason when an active asset has no round for the current hour or the treasury has
under three hours of rent left.

Set `ALERT_WEBHOOK_URL` (a Discord or Slack incoming webhook, or any URL that accepts JSON) and the keeper
posts a line there for a low treasury, a failed action or a failed tick.

- No heartbeat for ten minutes: the keeper is down or the RPC is unreachable.
- `"warning":"treasury_low"`: under six hours of rent left. Fund the treasury or pause assets.
- `"ok":false` on an action: the error text is in `error`. RPC errors that pass on retry are retried three
  times before they are logged; a failed open inside the 120 s window is retried on the next tick.

## Admin tasks

```sh
pnpm -F @strike/sdk exec tsx scripts/admin.ts status       # treasury, seed, assets, round counts
pnpm -F @strike/sdk exec tsx scripts/admin.ts pause ETH    # stop opening ETH rounds
pnpm -F @strike/sdk exec tsx scripts/admin.ts resume ETH
```

The script signs with `ADMIN_KEYPAIR` (default `~/.config/solana/id.json`), which must be the config's
admin. Pausing only stops new rounds; open rounds still settle and recycle.

Fund the treasury with a plain transfer to the treasury address in `deployments/devnet.json`:

```sh
solana transfer 5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs 1 -u d --allow-unfunded-recipient
```

## Deploying a new program build

```sh
scripts/deploy-devnet.sh
```

It runs `anchor build`, upgrades the program and prints `solana program show`. If the build grew, extend
the program account first (`solana program extend <program id> 10240 -u d`; the loader refuses less than
10,240 bytes, and the upgrade fails with "invalid program argument" until the account is big enough). After any change to the
program's interface run `pnpm -F @strike/sdk sync-idl` and commit the IDL.

The program keypair is not in the repository. Keep the upgrade authority offline or in a multisig on
mainnet.

## If the keeper was down

- Rounds that ended while it was down: start the keeper; it settles and recycles every one of them,
  because the close is the first Pyth update at or after the end, whenever it is fetched.
- Hours it missed entirely are skipped. `open_round` refuses opens more than 120 s after the hour.
