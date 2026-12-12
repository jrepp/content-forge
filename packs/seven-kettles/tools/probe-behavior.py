#!/usr/bin/env python3
"""Exercise all Seven Kettles parent states against a dedicated reference client."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import time

from rcon import run

WITCHES = ("reedwife", "tallow_aunt", "briar_midwife", "glass_widow",
           "bellweather", "housewalker", "mother_midnight")
DIMENSIONS = ((.75, 2.25), (.75, 2.4), (.75, 2.35), (.75, 2.2),
              (.75, 2.2), (.75, 2.65), (2.4, 7.2))
EFFECTS = ("alchemy_brew", "candle_fire", "nature_root", "lunar_illusion",
           "blood_siphon", "house_footfall", "cosmic_wax")


def read_events(log, offset):
    with log.open() as f:
        f.seek(offset)
        return [json.loads(line.split("SK_EVENT ", 1)[1])
                for line in f if "SK_EVENT " in line and line.endswith("\n")]


def fields(status):
    return dict(re.findall(r"([a-z_]+)=([^ ]+)", status))


def check(condition, description):
    if not condition:
        raise ValueError(description)


def close(value, expected):
    return abs(value - expected) < .001


def verify_collision(sample, variant, dimensions, entity):
    check(sample["variant"] == variant and sample["entity"] == entity, f"Wrong collision body: {sample}")
    width, height = dimensions
    check(close(sample["width"], width) and close(sample["depth"], width)
          and close(sample["height"], height), f"Unexpected bounding box: {sample}")
    check(close(sample["floorMovement"], -.02), f"Floor failed to clip downward motion: {sample}")
    check(close(sample["wallMovement"], 1.2), f"Wall failed to clip sideways motion: {sample}")
    check(close(sample["freeMovement"], 1), f"Clear movement was unexpectedly clipped: {sample}")
    check(sample["rayEntity"] == entity and 0 < sample["rayDistance"] <= 2.7,
          f"Body ray missed the registered entity: {sample}")
    check(sample["pushable"] and sample["solidBodyShapes"] == 0
          and close(sample["actualBodyMovement"], sample["requestedBodyMovement"]),
          f"Expected a soft living entity without a solid-body shape: {sample}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--player", default="KettleTester")
    args = parser.parse_args()
    check(re.fullmatch("[a-zA-Z0-9_]{1,16}", args.player), "Invalid test player")
    root = args.run.resolve()
    output = args.output.resolve()
    log = root / "server" / "logs" / "latest.log"
    offset = log.stat().st_size

    def command(*values):
        return list(run(root, values))

    def player(value):
        return f"execute as {args.player} run {value}"

    check(args.player in command("list")[0], "Reference player is offline")
    output.mkdir()
    samples = {}
    for tier, (variant, dimensions, effect) in enumerate(zip(WITCHES, DIMENSIONS, EFFECTS), 1):
        _, _, posed = command(f"witchdojo reset {tier}", player(f"witchdojo view {tier}"),
                               player(f"witchdojo pose {tier} idle 0"))
        pose = fields(posed)
        check(pose.get("mode") == "pose" and pose.get("state") == "frozen",
              f"Expected a frozen capture station: {posed}")
        collision = json.loads(command(player(f"witchdojo collision {tier}"))[0])
        verify_collision(collision, variant, dimensions, int(pose["target"]))
        time.sleep(.1)
        _, practice = command(f"witchdojo reset {tier}", player(f"witchdojo practice {tier}"))
        active = fields(practice)
        if tier == 6:
            command(f"tp {args.player} {tier * 28 + .5} 72.02 3.5 180 4")
        check(active.get("mode") == "practice" and active.get("state") == "ready",
              f"Expected a running practice station: {practice}")
        deadline = time.monotonic() + 15
        status_samples = 0
        while time.monotonic() < deadline:
            observed = command(f"witchdojo status {tier}")[0]
            check(fields(observed).get("encounter") == active["encounter"],
                  f"Status selected a projection or wrong encounter: {observed}")
            status_samples += 1
            events = [row for row in read_events(log, offset) if row["encounter"] == active["encounter"]]
            if any(row["event"] == "recovered" for row in events) and any(
                    row["event"] == "effect" and row.get("effect", {}).get("kind") == effect for row in events):
                moving = [row["movement"] for row in events if row["event"] == "movement"]
                check(any(sum(component ** 2 for component in motion["actual"].values()) > 0
                          for motion in moving), f"{variant} had no positive actual movement delta")
                break
            time.sleep(.12)
        else:
            raise TimeoutError(f"{variant} did not complete a practice cycle with an authored effect")
        command(f"witchdojo reset {tier}")
        samples[variant] = {"collision": collision, "frozenEncounter": pose["encounter"],
                            "activeEncounter": active["encounter"], "statusIdentitySamples": status_samples}
        print(f"{variant}: world clipping, body ray, soft push contract, complete practice cycle", flush=True)

    rows = read_events(log, offset)
    known = {entity for sample in samples.values() for entity in (sample["frozenEncounter"], sample["activeEncounter"])}
    rows = [row for row in rows if row["encounter"] in known]
    (output / "scene-trace.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
    artifact = next((root / "server" / "mods").glob("seven-kettles-dojo-*.jar"))
    (output / "collision.json").write_text(json.dumps({
        "schema": 1, "world": "dedicated Seven Kettles Dojo", "samples": samples,
        "jarSha256": hashlib.sha256(artifact.read_bytes()).hexdigest(),
        "collisionMethod": "Minecraft movement clipper with live world and real player collision context",
        "bodyMethod": "Live entity bounding box, ProjectileUtil hit and ordinary pushability",
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
