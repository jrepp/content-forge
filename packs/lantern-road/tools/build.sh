#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
deps="${FORGE_FABRIC_DEPS:-$PWD/../../work/seven-kettles-state-final/dependencies}"
gradle_bin="${DOJO_GRADLE:-$(command -v gradle || true)}"
if [[ -z "$gradle_bin" ]]; then
    candidates=("$HOME"/.gradle/wrapper/dists/gradle-9.5.0-bin/*/gradle-9.5.0/bin/gradle)
    gradle_bin="${candidates[0]}"
fi
if [[ -z "${JAVA_HOME:-}" && -x /usr/libexec/java_home ]]; then
    export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
fi
exec "$gradle_bin" -PgeckoJar="$deps/geckolib-fabric-1.20.4-4.4.4.jar" -PmclibJar="$deps/mclib-20.jar" "$@"
