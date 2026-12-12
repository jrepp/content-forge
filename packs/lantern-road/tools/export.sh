#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
test -f source/sources.json
mkdir -p build
output=$(mktemp -d build/rig-export.XXXXXX)
for d in source/entities/*; do
    id=$(basename "$d")
    node ../../scripts/acceptance/gecko-fixture.mjs "$output/$id" --source "$d/model.bbmodel" --studio >"build/$id.log" 2>&1 || { tail -8 "build/$id.log";exit 1; }
    echo "$id"
done
uv run --locked python tools/stage-rigs.py "$output"
