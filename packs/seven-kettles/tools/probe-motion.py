#!/usr/bin/env python3
"""Observe real server motion, tell and release timing at each practice station."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import time

from rcon import run

TIERS = ["reedwife", "tallow_aunt", "briar_midwife", "glass_widow", "bellweather",
         "housewalker", "mother_midnight"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--player", default="KettleTester")
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z0-9_]{1,16}", args.player):
        parser.error("Invalid test player")
    root = args.run.resolve()
    out = args.output.resolve()
    out.mkdir()
    capture = root / "client" / "dojocapture"

    def command(*values):
        return list(run(root, values))

    if args.player not in command("list")[0]:
        raise ValueError("Reference client is offline")
    table = {}
    try:
        for number, tier in enumerate(TIERS, 1):
            selector = f"@e[type=seven_kettles:{tier},limit=1,sort=nearest]"
            _, _, started = command(f"witchdojo reset {number}",
                                    f"execute as {args.player} run witchdojo view {number}",
                                    f"execute as {args.player} run witchdojo practice {number}")
            if "encounter=" not in started:
                raise ValueError(f"Practice failed: {started}")
            first = command(f"execute at {args.player} run data get entity {selector} Pos")[0]
            time.sleep(.8)
            second = command(f"execute at {args.player} run data get entity {selector} Pos")[0]
            if first == second or "entity data" not in second:
                raise ValueError(f"No server motion observed at station {number}: {first}; {second}")
            samples = []
            for label, begin, end in (("tell", 25, 43), ("release", 62, 74)):
                deadline = time.monotonic() + 10
                while time.monotonic() < deadline:
                    status = command(f"witchdojo status {number}")[0]
                    fields = dict(re.findall(r"([a-z_]+)=([^ ]+)", status))
                    if fields.get("action") == "signature" and begin <= int(fields["tick"]) - int(fields["start"]) <= end:
                        break
                    time.sleep(.055)
                else:
                    raise TimeoutError(f"Missed {tier} {label}")
                name = f"{out.name}-{number}-{label}"
                request = capture / "request.txt"
                if request.exists():
                    raise ValueError("The reference client already has a pending request")
                pending = request.with_suffix(".pending")
                pending.write_text(f"capture {name}\n")
                pending.rename(request)
                meta = capture / f"{name}.json"
                deadline = time.monotonic() + 8
                while not meta.exists():
                    if time.monotonic() > deadline:
                        raise TimeoutError(f"Reference screenshot did not finish: {name}")
                    time.sleep(.055)
                png = capture / 'screenshots' / f"{name}.png"
                destination = out / f"{number}-{label}.png"
                shutil.copyfile(png, destination)
                samples.append({"status": status, "path": destination.name,
                                "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
                                "camera": json.loads(meta.read_text())})
            table[tier] = {"before": first, "after": second, "captures": samples}
            command(f"witchdojo reset {number}")
            print(f"{tier}: moved, told and released", flush=True)
    finally:
        command(*(f"witchdojo reset {number}" for number in range(1, 8)))
    artifact = next((root / "server" / "mods").glob("seven-kettles-dojo-*.jar"))
    (out / "manifest.json").write_text(json.dumps({
        "schema": 1, "jarSha256": hashlib.sha256(artifact.read_bytes()).hexdigest(), "stations": table,
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
