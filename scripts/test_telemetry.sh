#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
BASE=frontend/src/components/telemetry-explorer
TSC="frontend/node_modules/.bin/tsc"; [[ -x "$TSC" ]] || TSC=tsc
"$TSC" --target ES2020 --lib es2020,dom --module commonjs --moduleResolution node --outDir "$TMP_DIR" \
  "$BASE/types.ts" "$BASE/catalog.ts" "$BASE/csv.ts" "$BASE/mapping.ts" "$BASE/analysis.ts"
FLAME_TEST_JS="$TMP_DIR" node tests/test_telemetry.cjs
