#!/usr/bin/env python3
"""Exercise the dedicated dojo's authoritative progression with a reference client.

Acknowledge that this consumes the test player's first-clear entitlements.
The isolated test world is expected to use an empty progression store.
"""
import argparse
import re
import time
from pathlib import Path

from rcon import run

TIERS = ["reedwife", "tallow_aunt", "briar_midwife", "glass_widow", "bellweather",
         "housewalker", "mother_midnight"]
TOOLS = [None, "snuffer", "unpicker", "trueglass", "mute_bobbin", "hobble", "dawn_spindle"]
HARVEST = ["reed_wick", "cold_tallow", "heart_knot", "silvered_tear", "silent_tongue", "threshold_key"]


def status(text):
    return dict(re.findall(r"([a-z_]+)=([^ ]+)", text))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--player", default="KettleTester")
    parser.add_argument("--from-tier", type=int, choices=range(1, 8), default=1)
    parser.add_argument("--through-tier", type=int, choices=range(1, 8), default=7)
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z0-9_]{1,16}", args.player):
        parser.error("Invalid reference player name")
    directory = args.directory.resolve()
    capture = directory / "client" / "dojocapture"
    request = capture / "request.txt"

    def command(value):
        answer, = run(directory, [value])
        return answer

    def as_player(value):
        return command(f"execute as {args.player} run {value}")

    def require(condition, message):
        if not condition:
            raise ValueError(message)

    def counter(tier, clip):
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            state = status(command(f"witchdojo status {tier}"))
            if state.get("action") == clip and 24 <= int(state["tick"]) - int(state["start"]) <= 42:
                if request.exists():
                    raise ValueError("Reference client already has a pending request")
                pending = request.with_suffix(".pending")
                pending.write_text(f"counter {tier}\n")
                pending.rename(request)
                break
            time.sleep(.08)
        else:
            raise ValueError(f"Station {tier} did not reach {clip}")
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            answer = command(f"witchdojo status {tier}")
            if status(answer).get("action") == "break_ward":
                print(f"Counter accepted for {clip}: {answer}", flush=True)
                return
            time.sleep(.05)
        raise ValueError(f"Station {tier} did not accept the {clip} counter: {answer}")

    require(args.player in command("list"), "Reference player is offline")
    for tier in range(args.from_tier, args.through_tier + 1):
        witch = TIERS[tier - 1]
        target = f"@e[type=seven_kettles:{witch},limit=1]"
        print(command(f"witchdojo reset {tier}"), flush=True)
        require(as_player(f"witchdojo view {tier}") == witch, f"Could not visit {witch}")
        if tier == 7:
            command(f"execute as {args.player} at @s run tp @s ~ ~ ~-1.5")
        if tier > 1:
            recipe = as_player(f"recipe give @s seven_kettles:{TOOLS[tier-1]}")
            print(f"Recipe access: {recipe}", flush=True)
            command(f"item replace entity {args.player} weapon.mainhand with seven_kettles:{TOOLS[tier - 1]}")
        initial = as_player(f"witchdojo start {tier}")
        require("encounter=" in initial, f"Could not start {witch}: {initial}")
        print(initial, flush=True)
        blocked = command(f"damage {target} 12 minecraft:generic")
        require("invulnerable" in blocked, f"Generic damage reached {witch}: {blocked}")
        if tier > 1:
            blocked = command(f"damage {target} 12 minecraft:player_attack by {args.player}")
            require("invulnerable" in blocked, f"Shielded damage reached {witch}: {blocked}")
            counter(tier, "signature")
        attack = f"damage {target} 500 minecraft:player_attack by {args.player}"
        attack_result = command(attack)
        require("Applied" in attack_result, attack_result)
        if tier == 7:
            for phase, cue, floor in ((2, "still_bell", 320 * 2 / 3), (3, "stitch_dawn", 320 / 3)):
                state = status(command(f"witchdojo status {tier}"))
                require(state.get("phase") == str(phase) and abs(float(state.get("hp", 0)) - floor) < .01,
                        f"Phase {phase} floor failed: {state}")
                print(f"Damage clamped at phase {phase}: {state['hp']}", flush=True)
                require("invulnerable" in command(attack), f"Phase {phase} allowed shielded damage")
                counter(tier, cue)
                require("Applied" in command(attack), f"Phase {phase} refused valid damage")
        as_player("witchdojo claim")
        reward = HARVEST[tier - 1] if tier < 7 else "midnight_crown"
        inventory = command(f"data get entity {args.player} Inventory")
        require(f"seven_kettles:{reward}" in inventory, f"Claim did not deliver {reward}")
        if tier == 7:
            for id_ in ("seven_kettles:everfull_kettle", "minecraft:diamond", "minecraft:enchanted_golden_apple"):
                require(id_ in inventory, f"Finale claim did not deliver {id_}")
        as_player("witchdojo claim")
        require(command(f"data get entity {args.player} Inventory") == inventory, "Repeated claim changed inventory")
        print(f"Claim delivered {reward}; repeat claim preserved inventory.", flush=True)
        command(f"witchdojo reset {tier}")


if __name__ == "__main__":
    main()
