# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Import the MIT licensed Mekanism 1.12 item art and stage the crafting recipes of these items.

Usage: python3 packs/forge-machinery/tools/mekanism.py TEXTURES
TEXTURES is src/main/resources/assets/mekanism/textures/items of branch 1.12 of https://github.com/mekanism/Mekanism.
Run it after assets.mjs, which writes the language file anew. Machine recipes are in forge_machinery-machines.json.
"""

import json
import shutil
import sys
from pathlib import Path

NS = "forge_machinery"
RES = Path(__file__).resolve().parent.parent / "src" / "main" / "resources"
ASSETS, DATA = RES / "assets" / NS, RES / "data" / NS

# Item, file of the original and name
ITEMS = {
    "gold_dust": ("golddust", "Gold Dust"),
    "osmium_dust": ("osmiumdust", "Osmium Dust"),
    "diamond_dust": ("diamonddust", "Diamond Dust"),
    "obsidian_dust": ("obsidiandust", "Obsidian Dust"),
    "refined_obsidian_dust": ("refinedobsidiandust", "Refined Obsidian Dust"),
    "enriched_alloy": ("enrichedalloy", "Enriched Alloy"),
    "reinforced_alloy": ("reinforcedalloy", "Reinforced Alloy"),
    "atomic_alloy": ("atomicalloy", "Atomic Alloy"),
    "advanced_control_circuit": ("advancedcontrolcircuit", "Advanced Control Circuit"),
    "elite_control_circuit": ("elitecontrolcircuit", "Elite Control Circuit"),
    "ultimate_control_circuit": ("ultimatecontrolcircuit", "Ultimate Control Circuit"),
    "speed_upgrade": ("speedupgrade", "Speed Upgrade"),
    "energy_upgrade": ("energyupgrade", "Energy Upgrade"),
    "gas_upgrade": ("gasupgrade", "Gas Upgrade"),
}
CIRCUITS = (
    ("advanced", "basic", "enriched"), ("elite", "advanced", "reinforced"), ("ultimate", "elite", "atomic"),
)
UPGRADES = {"speed": "osmium_dust", "energy": "gold_dust", "gas": "crushed_iron_dust"}


def write(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def recipe(name: str, pattern: list, **key: str) -> None:
    write(DATA / f"recipes/{name}.json", {
        "type": "minecraft:crafting_shaped", "category": "misc", "pattern": pattern,
        "key": {k: {"item": v if ":" in v else f"{NS}:{v}"} for k, v in key.items()},
        "result": {"item": f"{NS}:{name}", "count": 1},
    })


def main(textures: Path) -> None:
    registry_file, lang_file = RES / f"{NS}-registry.json", ASSETS / "lang/en_us.json"
    registry, lang = json.loads(registry_file.read_text()), json.loads(lang_file.read_text())
    for name, (source, label) in ITEMS.items():
        shutil.copyfile(textures / f"{source}.png", ASSETS / f"textures/item/{name}.png")
        write(ASSETS / f"models/item/{name}.json",
              {"parent": "minecraft:builtin/generated", "textures": {"layer0": f"{NS}:item/{name}"}})
        lang[f"item.{NS}.{name}"] = label
        if name not in registry["items"]:
            registry["items"].append(name)
    write(registry_file, registry)
    write(lang_file, lang)
    for name, before, alloy in CIRCUITS:
        recipe(f"{name}_control_circuit", ["ACA"], A=f"{alloy}_alloy", C=f"{before}_control_circuit")
    for name, dust in UPGRADES.items():
        recipe(f"{name}_upgrade", [" G ", "ADA", " G "], G="minecraft:glass", A="enriched_alloy", D=dust)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
