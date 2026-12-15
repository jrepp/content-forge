#!/usr/bin/env python3
"""Capture a dedicated dojo's live signature transition at client tick cadence."""
import argparse
import hashlib
import json
import re
import time
import uuid
from pathlib import Path

from rcon import run


def wait_for(test, description, seconds=12):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if result := test():
            return result
        time.sleep(.003)
    raise TimeoutError(description)


def fields(line):
    return dict(re.findall(r"([a-z_]+)=([^ ]+)", line))


def capture(root, out, tier, player):
    directory = root / "client/dojocapture"
    request = directory / "request.txt"
    if request.exists():
        raise RuntimeError("Another capture request is pending")
    prefix = "sequence-" + uuid.uuid4().hex[:12]
    def command(*args):
        return list(run(root, args))

    as_player = f"execute as {player} run witchdojo"
    if player not in command("list")[0]:
        raise RuntimeError("Reference client is offline")
    command(f"witchdojo reset {tier}", f"{as_player} view {tier}")
    time.sleep(1)
    initial = fields(command(f"{as_player} practice {tier}")[0])
    if initial.get("mode") != "practice":
        raise RuntimeError(f"Practice did not start at {tier}")
    log = root / "server/logs/latest.log"
    offset = log.stat().st_size
    frames = []
    try:
        # Start during travel so the first transition is present in the strip.
        time.sleep(.5)
        for i in range(111):
            name = f"{prefix}-{i:03d}"
            pending = request.with_suffix(".pending-" + prefix)
            pending.write_text(f"capture {name}\n")
            pending.rename(request)
            wait_for(lambda: not request.exists(), "Client stopped reading requests")
            frames.append(name)
        events = []
        with log.open() as stream:
            stream.seek(offset)
            for line in stream:
                if "SK_EVENT " in line and line.endswith("\n"):
                    event = json.loads(line.split("SK_EVENT ", 1)[1])
                    if event["encounter"] == initial["encounter"]:
                        events.append(event)
    finally:
        command(f"witchdojo reset {tier}")
    timeline = {e["event"]: e["tick"] for e in events}
    start = timeline["tell_started"]
    for event, offset_ticks in [("warning", 4), ("reveal", 20), ("release", 60), ("recovered", 80)]:
        if timeline.get(event) != start + offset_ticks:
            raise RuntimeError(f"Unexpected {event} timing at station {tier}")
    rows = []
    for name in frames:
        file = directory / (name + ".json")
        def metadata():
            try:
                return json.loads(file.read_text())
            except (FileNotFoundError, json.JSONDecodeError):
                return None
        meta = wait_for(metadata, name)
        png = directory / "screenshots" / (name + ".png")
        rows.append(dict(path=str(png.relative_to(root)), tick=meta["worldTick"] - start,
                         sha256=hashlib.sha256(png.read_bytes()).hexdigest(), camera=meta["camera"]))
    skips = [(a["tick"], b["tick"]) for a, b in zip(rows, rows[1:]) if b["tick"] != a["tick"] + 1]
    missing = sorted(set(range(81)) - {r["tick"] for r in rows})
    jar = next((root / "server/mods").glob("seven-kettles-dojo-*.jar"))
    record = dict(jarSha256=hashlib.sha256(jar.read_bytes()).hexdigest(), tier=tier, start=start, encounter=initial["encounter"], frames=rows,
                  renderer=meta["renderer"], frustum=meta["frustum"], irisActive=meta["irisActive"],
                  discontinuities=skips, missing=missing, events=events)
    (out / f"{tier}.json").write_text(json.dumps(record, indent=2) + "\n")
    print(tier, len(rows), rows[0]["tick"], rows[-1]["tick"], "missing", missing, flush=True)
    return not missing and not skips


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--tiers", type=int, nargs="+", choices=range(1, 8), default=list(range(1, 8)))
    parser.add_argument("--player", default="KettleTester")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9_]{1,16}", args.player):
        parser.error("Invalid player")
    args.output.mkdir()
    incomplete = [tier for tier in dict.fromkeys(args.tiers)
                  if not capture(args.run.resolve(), args.output, tier, args.player)]
    if incomplete:
        raise SystemExit(f"Discontinuous client capture, repeat stations {incomplete}")


if __name__ == "__main__":
    main()
