#!/usr/bin/env bash
set -euo pipefail
pack="$(cd "$(dirname "$0")/.." && pwd)"
usage() {
    echo "Usage: $0 {build|server|reference} PREPARED_DOJO"
    echo "Set DOJO_GRADLE and JAVA_HOME for build/reference, and optionally DOJO_GAME_JAVA."
    exit 2
}
[[ $# == 2 ]] || usage
action="$1"
run="$(cd "$2" && pwd)"
[[ -s "$run/run.json" && -d "$run/dependencies" ]] || usage
deps="$run/dependencies"
game_java="${DOJO_GAME_JAVA:-java}"
core=(
    "-PsevenKettlesGeckoJar=$deps/geckolib-fabric-1.20.4-4.4.4.jar"
    "-PsevenKettlesGameJava=$game_java"
)
case "$action" in
    build)
        "${DOJO_GRADLE:?Set DOJO_GRADLE to the Gradle 9.5 launcher or Minosoft gradlew}" -p "$pack" "${core[@]}" build
        install -m 644 "$pack/build/libs/seven-kettles-dojo-0.1.0.jar" "$run/server/mods/seven-kettles-dojo-0.1.0.jar"
        ;;
    server)
        [[ -s "$run/server/mods/seven-kettles-dojo-0.1.0.jar" && -s "$run/server/fabric-server.jar" ]] || usage
        cd "$run/server"
        exec "$game_java" -Xmx2G -Dseven_kettles.lab=true -jar fabric-server.jar nogui
        ;;
    reference)
        address="$(uv run --locked --project "$pack/../.." python -c 'import json,sys; print(json.load(open(sys.argv[1]))["server"])' "$run/run.json")"
        [[ "$address" == 127.0.0.1:* ]] || usage
        if [[ -n "${LANTERN_ROAD_JAR:-}" ]]; then
            core+=("-PlanternRoadJar=$LANTERN_ROAD_JAR")
        fi
        iris_libs="$deps/antlr4-runtime-4.13.1.jar:$deps/glsl-transformer-2.0.1.jar:$deps/jcpp-1.4.14.jar"
        exec "${DOJO_GRADLE:?Set DOJO_GRADLE to the Gradle 9.5 launcher or Minosoft gradlew}" -p "$pack" "${core[@]}" \
            "-PsevenKettlesMclibJar=$deps/mclib-20.jar" \
            "-PsevenKettlesIrisJar=$deps/iris-1.7.2+mc1.20.4.jar" \
            "-PsevenKettlesSodiumJar=$deps/sodium-fabric-0.5.8+mc1.20.4.jar" \
            "-PsevenKettlesIrisLibraries=$iris_libs" \
            "-PsevenKettlesClientDir=$run/client" "-PsevenKettlesAddress=$address" runClient
        ;;
    *) usage ;;
esac
