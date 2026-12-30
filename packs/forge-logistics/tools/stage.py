"""Stage Forge Logistics structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_logistics"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "me_controller",
    "me_drive",
    "crafting_terminal",
    "item_drawer_oak",
    "compacting_drawer",
    "fluix_glass_cable",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_relay_vault() -> bytes:
    """Build a 9x6x9 data relay chamber structure template."""
    width, height, length = 9, 6, 9
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            # Floor (y=0)
            put(x, 0, z, "minecraft:polished_deepslate")

            # Walls (y=1..4)
            for y in range(1, 5):
                doorway = z == 0 and 3 <= x <= 5 and 1 <= y <= 3
                vent = x in (0, width - 1) and z == 4 and 2 <= y <= 3
                if doorway or vent:
                    put(x, y, z, "minecraft:air")
                elif edge:
                    put(x, y, z, "minecraft:polished_deepslate")
                else:
                    put(x, y, z, "minecraft:air")

            # Roof (y=5)
            skylight = 3 <= x <= 5 and 3 <= z <= 5
            put(x, 5, z, "minecraft:air" if skylight else "minecraft:polished_deepslate")

    # Core ME Controller + twin ME Drives + Crafting Terminal
    put(4, 1, 6, f"{NS}:me_controller")
    put(3, 1, 6, f"{NS}:me_drive", facing="north")
    put(5, 1, 6, f"{NS}:me_drive", facing="north")
    put(4, 1, 5, f"{NS}:crafting_terminal", facing="north")

    # Side oak item drawer banks
    for z in (3, 4, 5):
        put(2, 1, z, f"{NS}:item_drawer_oak", facing="east")
        put(6, 1, z, f"{NS}:item_drawer_oak", facing="west")

    # Upper compacting drawer bank & ME controller bus (y=2)
    put(4, 2, 6, f"{NS}:me_controller")
    put(3, 2, 6, f"{NS}:compacting_drawer", facing="north")
    put(5, 2, 6, f"{NS}:compacting_drawer", facing="north")
    put(2, 2, 5, f"{NS}:compacting_drawer", facing="east")
    put(6, 2, 5, f"{NS}:compacting_drawer", facing="west")

    palette_map: dict[tuple[str, tuple[tuple[str, str], ...]], int] = {}
    palette_entries = []
    block_entries = []
    for y in range(height):
        for z in range(length):
            for x in range(width):
                state = cells[(x, y, z)]
                if state not in palette_map:
                    palette_map[state] = len(palette_entries)
                    comp = Compound(Name=String(state[0]))
                    if state[1]:
                        comp["Properties"] = Compound({k: String(v) for k, v in state[1]})
                    palette_entries.append(comp)
                block_entries.append(Compound(pos=List[Int]([x, y, z]), state=Int(palette_map[state])))

    nbt = nbtlib.File(
        {
            "DataVersion": Int(3700),
            "size": List[Int]([width, height, length]),
            "palette": List[Compound](palette_entries),
            "blocks": List[Compound](block_entries),
            "entities": List[Compound](),
        }
    )
    buf = io.BytesIO()
    nbt.write(buf)
    return gzip.compress(buf.getvalue(), mtime=0)


def stage_worldgen() -> None:
    nbt_path = DATA / "structures" / "relay_vault.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_relay_vault())

    struct_id = f"{NS}:relay_vault"
    write_json(
        "worldgen/template_pool/relay_vault.json",
        {
            "name": struct_id,
            "fallback": "minecraft:empty",
            "elements": [
                {
                    "weight": 1,
                    "element": {
                        "element_type": "minecraft:single_pool_element",
                        "location": struct_id,
                        "processors": "minecraft:empty",
                        "projection": "rigid",
                    },
                }
            ],
        },
    )
    write_json(
        "worldgen/structure/relay_vault.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:forest", "minecraft:taiga"],
            "step": "surface_structures",
            "spawn_overrides": {},
            "terrain_adaptation": "beard_thin",
            "start_pool": struct_id,
            "size": 1,
            "start_height": {"absolute": 0},
            "project_start_to_heightmap": "WORLD_SURFACE_WG",
            "max_distance_from_center": 32,
            "use_expansion_hack": False,
        },
    )
    write_json(
        "worldgen/structure_set/relay_vault.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 36,
                "separation": 14,
                "salt": 841202,
            },
        },
    )


def stage_loot_and_recipes() -> None:
    for block in BLOCKS:
        write_json(
            f"loot_tables/blocks/{block}.json",
            {
                "type": "minecraft:block",
                "pools": [
                    {
                        "rolls": 1,
                        "entries": [{"type": "minecraft:item", "name": f"{NS}:{block}"}],
                        "conditions": [{"condition": "minecraft:survives_explosion"}],
                    }
                ],
            },
        )

    recipes = {
        "me_controller": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["DFD", "FEF", "DFD"],
            "key": {
                "D": {"item": "minecraft:polished_deepslate"},
                "F": {"item": f"{NS}:fluix_crystal"},
                "E": {"item": f"{NS}:engineering_processor"},
            },
            "result": {"item": f"{NS}:me_controller", "count": 1},
        },
        "me_drive": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["IEI", "C C", "IEI"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "E": {"item": f"{NS}:engineering_processor"},
                "C": {"item": f"{NS}:fluix_glass_cable"},
            },
            "result": {"item": f"{NS}:me_drive", "count": 1},
        },
        "crafting_terminal": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GLG", "FCF", "GLG"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "L": {"item": f"{NS}:logic_processor"},
                "F": {"item": f"{NS}:fluix_crystal"},
                "C": {"item": "minecraft:crafting_table"},
            },
            "result": {"item": f"{NS}:crafting_terminal", "count": 1},
        },
        "item_drawer_oak": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["PPP", "C C", "PPP"],
            "key": {
                "P": {"item": "minecraft:oak_planks"},
                "C": {"item": "minecraft:chest"},
            },
            "result": {"item": f"{NS}:item_drawer_oak", "count": 2},
        },
        "compacting_drawer": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["III", "PDP", "III"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "P": {"item": "minecraft:piston"},
                "D": {"item": f"{NS}:item_drawer_oak"},
            },
            "result": {"item": f"{NS}:compacting_drawer", "count": 1},
        },
        "fluix_glass_cable": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GGG", "FFF", "GGG"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "F": {"item": f"{NS}:fluix_crystal"},
            },
            "result": {"item": f"{NS}:fluix_glass_cable", "count": 4},
        },
        "fluix_crystal": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": f"{NS}:certus_quartz_crystal"},
                {"item": "minecraft:redstone"},
                {"item": "minecraft:quartz"},
            ],
            "result": {"item": f"{NS}:fluix_crystal", "count": 2},
        },
        "logic_processor": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": "minecraft:gold_ingot"},
                {"item": "minecraft:redstone"},
                {"item": f"{NS}:certus_quartz_crystal"},
            ],
            "result": {"item": f"{NS}:logic_processor", "count": 1},
        },
        "engineering_processor": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": "minecraft:diamond"},
                {"item": "minecraft:redstone"},
                {"item": f"{NS}:certus_quartz_crystal"},
            ],
            "result": {"item": f"{NS}:engineering_processor", "count": 1},
        },
        "storage_cell_1k": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GRG", "CLC", "III"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "R": {"item": "minecraft:redstone"},
                "C": {"item": f"{NS}:certus_quartz_crystal"},
                "L": {"item": f"{NS}:logic_processor"},
                "I": {"item": "minecraft:iron_ingot"},
            },
            "result": {"item": f"{NS}:storage_cell_1k", "count": 1},
        },
        "storage_cell_4k": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GRG", "SES", "III"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "R": {"item": "minecraft:redstone"},
                "S": {"item": f"{NS}:storage_cell_1k"},
                "E": {"item": f"{NS}:engineering_processor"},
                "I": {"item": "minecraft:gold_ingot"},
            },
            "result": {"item": f"{NS}:storage_cell_4k", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "certus_quartz_crystal": ["minecraft:quartz", "minecraft:amethyst_shard", "minecraft:redstone"],
    }
    for name, ingredients in starter_recipes.items():
        if name in recipes:
            raise ValueError(f"Duplicate recipe: {NS}:{name}")
        recipes[name] = {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [{"item": ingredient} for ingredient in ingredients],
            "result": {"item": f"{NS}:{name}", "count": 1},
        }

    for name, recipe in recipes.items():
        write_json(f"recipes/{name}.json", recipe)


if __name__ == "__main__":
    stage_worldgen()
    stage_loot_and_recipes()
    print(f"Staged Forge Logistics data into {DATA}")
