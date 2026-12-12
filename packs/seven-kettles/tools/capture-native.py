#!/usr/bin/env python3
"""Capture fixed-station Minosoft frames from the isolated dojo client."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import time

from rcon import run

TIERS = ["baseline", "reedwife", "tallow_aunt", "briar_midwife", "glass_widow", "bellweather",
         "housewalker", "mother_midnight"]
TRAJECTORY = "seven-kettles-dojo-native"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--java", required=True)
    parser.add_argument("--play-libraries", required=True)
    parser.add_argument("--worktree", type=Path, required=True)
    parser.add_argument("--player", required=True)
    parser.add_argument("--tiers", type=int, nargs="+", choices=range(1, 8), default=[1])
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z0-9_]{1,16}", args.player):
        parser.error("Invalid native player name")
    root = args.run.resolve()
    out = args.output.resolve()
    out.mkdir()
    selection = ["--role", "client", "--trajectory", TRAJECTORY, "--json"]

    def debug(*command):
        result = subprocess.run([
            args.java, f"-Dminosoft.project={args.worktree.resolve()}", "-cp", args.play_libraries,
            "Play", "debug", *command, *selection,
        ], check=True, capture_output=True, text=True, timeout=40)
        return json.loads(result.stdout)

    def command(*values):
        return list(run(root, values))

    def request(name, arguments=None):
        return debug("request", name, json.dumps(arguments or {}))

    shader = next((root / "dependencies").glob("Bliss*.zip"))
    linked = root / "minosoft" / "profiles" / "shaderpacks" / shader.name
    linked.parent.mkdir(exist_ok=True)
    if linked.exists() and hashlib.sha512(linked.read_bytes()).digest() != hashlib.sha512(shader.read_bytes()).digest():
        raise ValueError("The native shader path contains different bytes")
    if not linked.exists():
        shutil.copyfile(shader, linked)
    initial = request("mods.iris.presentation")
    if initial.get("installed") is True:
        raise ValueError("Start with the native client's shader disabled")
    request("visual.prepare-reference", {"hideArm": True})
    manifest = {}
    presentation_prepared = False
    try:
        for mode in ("native", "bliss"):
            if mode == "bliss":
                presentation = request("mods.iris.presentation", {"enabled": True})
                if presentation.get("installed") is not True or presentation.get("shaderPack") != linked.name:
                    presentation = request("mods.iris.select-pack", {"path": str(linked)})
                    if presentation.get("presentationInstalled") is not True:
                        raise ValueError(f"Bliss did not publish a shader pipeline: {presentation}")
            for light in ("day", "night"):
                command(f"witchdojo light {light}")
                for tier in args.tiers:
                    _, _, started = command(f"witchdojo reset {tier}",
                        f"execute as {args.player} run witchdojo view {tier}",
                        f"execute as {args.player} run witchdojo pose {tier} idle 0")
                    if "encounter=" not in started:
                        raise ValueError(f"Could not pose {TIERS[tier]}: {started}")
                    expected = f"seven_kettles:{TIERS[tier]}"
                    # The floating court lies below the player's gaze. Prime the
                    # existing terrain page planner with a down-facing pass,
                    # then restore exactly the canonical dojo camera.
                    view_z = 8.5 if tier == 7 else 5.5
                    command(f"tp {args.player} {tier * 28 + .5} 72.02 {view_z} 180 55")
                    deadline = time.monotonic() + 20
                    while time.monotonic() < deadline:
                        terrain = request("render.substrate").get("terrain", {}).get("productionRuntime", {})
                        if terrain.get("visibleSections", 0) > 0 and terrain.get("pendingUploads") == 0:
                            break
                        time.sleep(.25)
                    else:
                        raise ValueError(f"Terrain did not warm up at station {tier}")
                    command(f"execute as {args.player} run witchdojo view {tier}")
                    expected_time = 6000 if light == "day" else 18000
                    preparation = request("visual.prepare-reference", {
                        "hideArm": True, "timeOfDay": expected_time, "clearWeather": True,
                    })
                    presentation_prepared = True
                    if not preparation.get("overlaysCleared") or preparation.get("hudEnabled") is not False:
                        raise ValueError("Minosoft reference presentation is obstructed")
                    deadline = time.monotonic() + 20
                    while time.monotonic() < deadline:
                        entities = debug("state", "client.entities").get("entities", [])
                        entry = next((entity for entity in entities if entity.get("type") == expected
                                      and entity.get("contentControllers") and entity.get("visibility") == "visible"), None)
                        if entry:
                            break
                        time.sleep(.25)
                    else:
                        raise ValueError(f"{expected} did not become visible with an active native controller")
                    world = debug("state", "client.world")
                    if world["worldState"]["presentationTime"] != expected_time:
                        raise ValueError(f"Unexpected native visual time at station {tier}")
                    player = world["player"]
                    context = request("render.substrate")
                    if context.get("terrain", {}).get("productionRuntime", {}).get("visibleSections", 0) == 0:
                        raise ValueError(f"Terrain disappeared at the canonical station {tier} camera")
                    if mode == "bliss" and context.get("shaderPack") != linked.name:
                        raise ValueError(f"Unexpected shader pack in active framebuffer: {context.get('shaderPack')}")
                    name = f"station-{tier}-{mode}-{light}"
                    target = out / f"{name}.png"
                    frame = debug("visual", "capture", str(target), "--scene")
                    digest = hashlib.sha256(target.read_bytes()).hexdigest()
                    if frame.get("sha256") != digest or frame.get("verifiedSha256") != digest:
                        raise ValueError(f"Native capture hash differs for {name}")
                    manifest[name] = {"sha256": digest, "player": player, "witch": entry,
                                      "render": context, "frame": frame, "status": started, "world": world["worldState"]}
                    print(name, flush=True)
                    command(f"witchdojo reset {tier}")
    finally:
        command("witchdojo light day", *(f"witchdojo reset {tier}" for tier in args.tiers))
        request("mods.iris.presentation", {"enabled": False})
        if presentation_prepared:
            request("visual.prepare-reference", {
                "restoreTime": True, "restoreWeather": True, "hideHud": False,
                "hideClouds": False, "hideArm": False,
            })
    (out / "manifest.json").write_text(json.dumps({
        "schema": 1, "trajectory": TRAJECTORY, "shaderSha512": hashlib.sha512(shader.read_bytes()).hexdigest(),
        "jarSha256": root.joinpath("minosoft", "jar.sha256").read_text().strip(),
        "observations": manifest,
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
