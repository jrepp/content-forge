#!/usr/bin/env python3
"""Capture a repeated reference matrix from the isolated dojo's fixed-pose stations."""
import argparse
import hashlib
from html import escape
import json
from pathlib import Path
import re
import shutil
import time

from rcon import run


def wait_for(test, seconds=20):
    deadline = time.monotonic() + seconds
    while not test():
        if time.monotonic() >= deadline:
            raise TimeoutError("The isolated reference client did not acknowledge the capture request")
        time.sleep(.1)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--player", default="KettleTester")
    parser.add_argument("--tiers", type=int, nargs="+", choices=range(8), default=list(range(8)))
    parser.add_argument("--pose", choices=("idle", "walk", "signature", "still_bell", "stitch_dawn"), default="idle")
    parser.add_argument("--tick", type=int, choices=range(81), default=0)
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z0-9_]{1,16}", args.player):
        parser.error("Invalid player name")
    run_dir = args.run.resolve()
    output = args.output.resolve()
    capture = run_dir / "client" / "dojocapture"
    request_file = capture / "request.txt"
    run_info = json.loads((run_dir / "run.json").read_text())
    profile = json.loads(Path(__file__).resolve().parent.parent.joinpath("profile.json").read_text())
    archives = run_info["runtimeArtifacts"]
    for key, file in archives.items():
        if hashlib.sha512((run_dir / file).read_bytes()).hexdigest() != profile["artifacts"][key]["sha512"]:
            raise ValueError(f"Runtime artifact digest changed: {key}")

    def command(*values):
        return list(run(run_dir, values))

    def request(value):
        if request_file.exists():
            raise ValueError("A previous reference client request is still pending")
        temporary = request_file.with_suffix(".pending")
        temporary.write_text(value + "\n")
        temporary.rename(request_file)

    def set_shader(mode):
        status = capture / "shader.status"
        request(f"shader {mode}")
        wait_for(lambda: not request_file.exists() and status.exists() and status.read_text().strip() == mode, 60)

    def position(tier):
        reply = command(f"execute as {args.player} run witchdojo view {tier}")[0]
        if not reply:
            raise ValueError(f"View command failed for station {tier}")

    if args.player not in command("list")[0]:
        raise ValueError("The reference client is offline")
    output.mkdir()
    shots = {}
    for mode in ("native", "bliss"):
        set_shader(mode)
        for light, day_tick in (("day", 6000), ("night", 18000)):
            command(f"witchdojo light {light}")
            for tier in args.tiers:
                position(tier)
                if tier:
                    reset, pose = command(f"witchdojo reset {tier}",
                                          f"execute as {args.player} run witchdojo pose {tier} {args.pose} {args.tick}")
                    if "reset" not in reset or "encounter=" not in pose:
                        raise ValueError(f"Station {tier} could not install the requested pose: {pose}")
                else:
                    pose = "Vanilla control"
                time.sleep(1.5)
                tag = f"{output.name}-station-{tier}-{mode}-{light}"
                if not re.fullmatch("[a-zA-Z0-9_-]{1,80}", tag):
                    raise ValueError("Use a short alphanumeric output directory name")
                request(f"capture {tag}")
                state_file = capture / f"{tag}.json"
                frame = capture / "screenshots" / f"{tag}.png"
                wait_for(lambda: state_file.exists() and frame.exists())
                state = json.loads(state_file.read_text())
                expected = mode == "bliss"
                if state["irisActive"] != expected or state["timeOfDay"] % 24000 != day_tick:
                    raise ValueError(f"Unexpected presentation at {tag}: {state}")
                expected_x = tier * 28 + .5
                if abs(state["camera"][0] - expected_x) > .01:
                    raise ValueError(f"Unexpected camera at {tag}: {state['camera']}")
                name = f"station-{tier}-{mode}-{light}.png"
                shutil.copyfile(frame, output / name)
                shots[name] = {"fileSha256": sha(output / name), "status": pose, "presentation": state}
                print(name, flush=True)
                if tier:
                    command(f"witchdojo reset {tier}")
    validation = {}
    for tier in args.tiers:
        for light in ("day", "night"):
            a = shots[f"station-{tier}-native-{light}.png"]["presentation"]
            b = shots[f"station-{tier}-bliss-{light}.png"]["presentation"]
            match = all(a[key] == b[key] for key in ("fov", "frustum", "camera", "timeOfDay"))
            validation[f"station-{tier}-{light}"] = {"matchedCameraAndTime": match}
    command("witchdojo light day")
    set_shader("native")
    metadata = {
        "schema": 1, "profile": profile, "pose": args.pose, "poseTick": args.tick,
        "gameJarSha256": sha(next((run_dir / "server" / "mods").glob("seven-kettles-dojo-*.jar"))),
        "shaderOptions": (run_dir / "client" / "config" / "iris.properties").read_text(),
        "match": validation, "captures": shots,
    }
    (output / "manifest.json").write_text(json.dumps(metadata, indent=2) + "\n")
    names = ("Vanilla hut", "Reedwife", "Tallow Aunt", "Briar Midwife", "Looking-Glass Widow",
             "Bellweather", "Housewalker", "Mother of Midnight")
    panels = []
    for tier in args.tiers:
        cells = []
        for light in ("day", "night"):
            for mode in ("native", "bliss"):
                label = f"{light.title()} · {'Shader off' if mode == 'native' else 'Bliss 2.1.0'}"
                filename = f"station-{tier}-{mode}-{light}.png"
                cells.append(f'<figure><a href="{filename}"><img src="{filename}" loading="lazy" alt="{escape(names[tier])}, {label}"></a><figcaption>{label}</figcaption></figure>')
        panels.append(f'<section><h2>{escape(names[tier])}</h2><div class="pairs">{"".join(cells)}</div></section>')
    (output / "index.html").write_text("""<!doctype html><meta charset="utf-8"><title>Seven Kettles reference</title>
<style>body{font:16px system-ui;color:#eee;background:#202322;margin:2rem}a{color:#a8d5bb}
.pairs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}figure{margin:0}
img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#161816}
figcaption{padding:.35rem 0}section{margin:2rem 0}</style>
<h1>Seven Kettles reference</h1><p><a href="manifest.json">Capture manifest</a></p>
""" + "\n".join(panels))
    if not all(pair["matchedCameraAndTime"] for pair in validation.values()):
        raise ValueError("One or more capture pairs differed in camera, time, or projection")


if __name__ == "__main__":
    main()
