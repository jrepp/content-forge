"""Offline structural checks for the generated Ashen Winter datapack."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

import nbtlib

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "generated"


def check(condition: bool, message: str) -> None:
    if not condition:
        raise SystemExit("FAIL: " + message)


def main() -> None:
    subprocess.run(["uv", "run", "--locked", "python", str(ROOT / "generate.py")], check=True)
    nbt_path = OUT / "winter_arena.nbt"
    blob = nbt_path.read_bytes()
    check(hashlib.sha256(blob).hexdigest() == hashlib.sha256(
        (ROOT / "src/main/resources/data/ashen_winter/structures/winter_arena.nbt").read_bytes()
    ).hexdigest(), "source integration NBT matches generated NBT")
    root = nbtlib.load(nbt_path)
    check(list(root["size"]) == [49, 25, 37], "expected 49x25x37 footprint")
    check(int(root["DataVersion"]) == 3700, "targets Java 1.20.4 data version")
    check(len(root["entities"]) == 0, "structure adds no entities")
    palette = root["palette"]
    check(all(str(p["Name"]).startswith("minecraft:") for p in palette), "all blocks are vanilla")
    check(len(root["blocks"]) > 7000, "arena has substantial block detail")
    # The south gate and duel lane stay walkable from player start up to throne dais.
    occupied = {tuple(int(v) for v in b["pos"]) for b in root["blocks"]}
    for z in range(17, 32):
        for x in range(22,27):
            check((x,0,z) in occupied, "solid footing")
            for y in range(1,7):
                check((x,y,z) not in occupied, f"boss and blade clearance at {x},{y},{z}")
    for block in root["blocks"]:
        if palette[int(block["state"])]["Name"] == "minecraft:soul_lantern":
            x,y,z=map(int,block["pos"])
            check((x,y-1,z) in occupied, f"unsupported soul lantern at {x},{y},{z}")
    with zipfile.ZipFile(OUT / "ashen-winter-datapack.zip") as zf:
        names = set(zf.namelist())
        check(names == {"pack.mcmeta", "data/ashen_winter/structures/winter_arena.nbt"}, "zip contains only datapack files")
        check(zf.read("data/ashen_winter/structures/winter_arena.nbt") == blob, "zip contains generated NBT")
        check(json.loads(zf.read("pack.mcmeta"))["pack"]["pack_format"] == 26, "datapack format is Java 1.20.4")
    preview = OUT / "winter_arena_preview.png"
    check(preview.is_file() and preview.stat().st_size > 10000, "rendered preview exists")
    print(f"PASS: {len(root['blocks'])} blocks, {len(palette)} vanilla states, 0 entities; Java 1.20.4 datapack and preview valid")


if __name__ == "__main__":
    main()
