#!/usr/bin/env bash
# Builds and deploys the Strike program to devnet with the default Solana CLI wallet.
# Usage: scripts/deploy-devnet.sh [rpc-url]
set -euo pipefail
cd "$(dirname "$0")/.."
RPC="${1:-https://api.devnet.solana.com}"

anchor build
solana program deploy target/deploy/strike.so \
  --program-id target/deploy/strike-keypair.json \
  --url "$RPC" \
  --with-compute-unit-price 10000 \
  --max-sign-attempts 50
solana program show "$(solana address -k target/deploy/strike-keypair.json)" --url "$RPC"
