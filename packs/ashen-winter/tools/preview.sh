#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
deps="${FORGE_FABRIC_DEPS:-$PWD/work/seven-kettles-creative/dependencies}"
client="$PWD/work/ashen-winter-creative/client"
mkdir -p "$client"/{config,shaderpacks}
shader='Bliss_v2.1.0_(Chocapic13_Shaders_edit).zip'
cp "$deps/$shader" "$client/shaderpacks/"
printf 'enableShaders=true\nshaderPack=%s\nmaxShadowRenderDistance=32\n' "$shader" > "$client/config/iris.properties"
if [[ ! -e "$client/options.txt" ]]; then
    printf 'version:3700\nonboardAccessibility:false\ntutorialStep:none\nskipMultiplayerWarning:true\njoinedFirstServer:true\npauseOnLostFocus:false\nrenderDistance:10\nmaxFps:60\nguiScale:3\n' > "$client/options.txt"
fi
export FORGE_FABRIC_DEPS="$deps"
exec packs/ashen-winter/tools/build.sh --offline -PwinterPreview=127.0.0.1:25616 -PwinterDependencies="$deps" "${@:-runClient}"
