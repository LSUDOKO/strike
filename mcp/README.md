# @strike/mcp

An MCP server that gives an AI agent four Strike tools. It reads the public app API and holds no key:
a bet comes back as an unsigned transaction for the wallet's owner to sign.

| Tool | What it returns |
|---|---|
| `list_live_rounds` | Open rounds with strike, live price, seconds left, the pool's Up odds and the model's |
| `list_settled_rounds` | Recent results with strike and close |
| `prepare_bet` | An unsigned bet transaction for `symbol`, `side`, `amount` and `wallet` |
| `prepare_level_round` | Unsigned transactions that open a new market: will `symbol` close above the live price moved by `offsetPct`, `hoursAhead` hours from now? Pyth settles it |

Add it to an MCP client (Claude Code shown):

```sh
claude mcp add strike -- pnpm --dir /path/to/strike/mcp start
```

`STRIKE_URL` points it at another deployment; it defaults to the live devnet app.
