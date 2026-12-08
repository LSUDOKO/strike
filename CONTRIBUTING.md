# Contributing

Thanks for looking. Strike is a hackathon project on Solana devnet; issues and pull requests are welcome.

## Set up

Requirements: Rust 1.97 (pinned in `rust-toolchain.toml`), Solana CLI 4, Anchor 1.2, Node 22, pnpm 11.

```sh
pnpm install
anchor build
cargo test -p strike
pnpm -r test
```

Variables are listed in [`.env.example`](.env.example). Keep real values in Doppler or a git-ignored
`.env`; never commit keys, keypairs or API keys.

## Layout

| Path | What |
|---|---|
| `programs/strike` | Anchor program and its LiteSVM tests (`tests/`, with pm-AMM and Metaplex fixtures) |
| `sdk` | Shared TypeScript: PDAs, decoding, instruction builders, pricing, hedge sizing |
| `keeper` | Opens, settles, recycles and advances whatever is due |
| `app` | Next.js app and public API |
| `mcp` | MCP server for AI agents |
| `docs` | Architecture, API, operations, security, roadmap |

## Making a change

1. Open an issue first for anything larger than a fix.
2. Add or update a test: program rules in `programs/strike/tests`, maths in the SDK, planning in
   `keeper/test/plan.test.ts`.
3. Run `cargo test -p strike`, `pnpm -r test` and `pnpm -r lint` before pushing. CI runs the same.
4. Write commit messages in the imperative (`Fix …`, `feat(app): …`), one change per commit.
5. Program changes: say in the PR whether the change alters account layouts or needs a redeploy.

## Reporting security problems

Not in a public issue: see [SECURITY.md](SECURITY.md).

By contributing you agree your work is licensed under the [MIT License](LICENSE).
