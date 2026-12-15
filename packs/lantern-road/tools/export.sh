#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
test -f source/sources.json
if [[ $# -gt 1 || ($# -eq 1 && ! "$1" =~ ^[a-z_]+$) ]]; then
    echo "Usage: $0 [entity_id]" >&2
    exit 2
fi
if [[ $# -eq 1 ]]; then
    test -f "source/entities/$1/model.bbmodel"
    projects=("source/entities/$1")
else
    projects=(source/entities/*)
fi
mkdir -p build
output=$(mktemp -d build/rig-export.XXXXXX)
for d in "${projects[@]}"; do
    id=$(basename "$d")
    node ../../scripts/acceptance/gecko-fixture.mjs "$output/$id" --source "$d/model.bbmodel" --studio >"build/$id.log" 2>&1 || { tail -8 "build/$id.log";exit 1; }
    echo "$id"
done
uv run --locked python tools/stage-rigs.py "$output" "$@"
