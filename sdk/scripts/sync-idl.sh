#!/usr/bin/env bash
# Copies the IDL and types `anchor build` generates into the SDK.
set -euo pipefail
cd "$(dirname "$0")/../.."
cp target/idl/strike.json sdk/src/idl/strike.json
cp target/types/strike.ts sdk/src/idl/strike.ts
