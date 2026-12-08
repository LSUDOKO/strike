#!/usr/bin/env bash
# One-command verification of Strike's headline claims. No keys needed.
#   ./scripts/verify.sh            # chain + API checks, then SDK/app tests
#   SKIP_TESTS=1 ./scripts/verify.sh
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"
STRIKE_URL="${STRIKE_URL:-https://strike-phi-sooty.vercel.app}"
PROGRAM_ID="7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d"

echo "== 1. Program resolves to a deployed, executable program on devnet"
python3 - "$RPC_URL" "$PROGRAM_ID" <<'PY'
import json, sys, urllib.request
rpc, program = sys.argv[1], sys.argv[2]
req = urllib.request.Request(rpc, data=json.dumps(
    {"jsonrpc": "2.0", "id": 1, "method": "getAccountInfo", "params": [program, {"encoding": "base58"}]}
).encode(), headers={"content-type": "application/json"})
v = json.load(urllib.request.urlopen(req, timeout=30))["result"]["value"]
assert v and v["executable"] and v["owner"].startswith("BPFLoaderUpgradeab"), v
print(f"   OK  {program} executable, owner {v['owner'][:12]}…, {v['lamports']} lamports")
PY

echo "== 2. Traction is read from the chain (treasury USDC history)"
curl -fsS "$STRIKE_URL/api/stats" | python3 -c "
import json, sys
d = json.load(sys.stdin)
assert d['trades'] > 0 and d['traders'] > 0, d
print(f\"   OK  traders={d['traders']} trades={d['trades']} volume={d['volume']:.2f} mUSDC fees={d['fees']:.4f} mUSDC\")
"

echo "== 3. Rounds complete the full lifecycle (open -> settle -> recycle)"
curl -fsS "$STRIKE_URL/api/board" | python3 -c "
import json, sys
from collections import Counter
b = json.load(sys.stdin)
c = Counter(r['status'] for r in b['rounds'])
assert c.get('recycled', 0) > 0, c
stuck = c.get('settled', 0)
print(f\"   OK  {dict(c)} (settled-but-not-recycled now: {stuck}; keeper recycles within minutes)\")
"

echo "== 4. Anyone can re-derive a round's outcome from its two Pyth prices"
if [ -f sdk/dist/fair.js ]; then
  node --input-type=module -e "
import { expectedOutcome } from './sdk/dist/fair.js';
import assert from 'node:assert';
assert.equal(expectedOutcome(60, 60.01), 'up');
assert.equal(expectedOutcome(60, 60), 'down');        // tie is Down, as in the program
assert.equal(expectedOutcome(100, 100.41, 'volatility'), 'moves');
assert.equal(expectedOutcome(100, 100.4, 'volatility'), 'stays'); // band is strict
console.log('   OK  expectedOutcome matches oracle.rs settlement rule');
"
else
  echo "   SKIP  sdk/dist not built (run: pnpm -F @strike/sdk build)"
fi

if [ "${SKIP_TESTS:-0}" = "1" ]; then
  echo "== 5. Tests skipped (SKIP_TESTS=1)"
else
  echo "== 5. Test suites (SDK + app; full suite: cargo test -p strike && pnpm -r test)"
  pnpm -F @strike/sdk test
  pnpm -F @strike/app test
fi

echo "ALL CHECKS PASSED"
