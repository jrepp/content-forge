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
    JAVA_HOME="$(/usr/libexec/java_home -F -v 21 2>/dev/null || true)"
    if [[ -z "$JAVA_HOME" && -x /opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/java ]]; then
        JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
    fi
    export JAVA_HOME
fi

gecko_jar="$deps/geckolib-fabric-1.20.4-4.4.4.jar"
if [[ ! -r "$gecko_jar" ]]; then
    echo "Set FORGE_FABRIC_DEPS to the directory containing geckolib-fabric-1.20.4-4.4.4.jar." >&2
    exit 1
fi
# Loom's development classpath needs the library nested in the published GeckoLib mod.
mkdir -p .gradle/ashen-winter-dependencies
mclib_jar="$PWD/.gradle/ashen-winter-dependencies/mclib-20.jar"
mclib_temp="$(mktemp "${mclib_jar}.XXXXXX")"
trap 'rm -f "$mclib_temp"' EXIT
unzip -p "$gecko_jar" META-INF/jars/mclib-20.jar > "$mclib_temp"
mv "$mclib_temp" "$mclib_jar"
exec "$gradle_bin" -PgeckoJar="$gecko_jar" -PmclibJar="$mclib_jar" "$@"
