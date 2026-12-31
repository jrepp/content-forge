"""Stage Forge Agrarian structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_agrarian"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "apiary_hive",
    "carpenter_bench",
    "thermionic_fabricator",
    "seed_reprocessor",
    "cooking_pot",
    "presser_vat",
    "treated_wood_planks",
    "essence_farmland",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_apiary_pavilion() -> bytes:
    """Build an 11x7x11 timber-framed greenhouse and apiary pavilion structure template."""
    width, height, length = 11, 7, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            corner = x in (0, width - 1) and z in (0, length - 1)

            # Floor (y=0): treated wood frame & walkways with twin essence_farmland beds
            west_bed = 2 <= x <= 4 and 2 <= z <= 3
            east_bed = 6 <= x <= 8 and 2 <= z <= 3
            water_well = x == 5 and z == 3
            if water_well:
                put(x, 0, z, "minecraft:water", level="0")
            elif west_bed or east_bed:
                put(x, 0, z, f"{NS}:essence_farmland")
            else:
                put(x, 0, z, f"{NS}:treated_wood_planks")

            # Walls (y=1..4)
            for y in range(1, 5):
                doorway = z == 0 and 4 <= x <= 6 and 1 <= y <= 3
                if doorway:
                    put(x, y, z, "minecraft:air")
                elif edge:
                    if corner or y in (1, 4):
                        put(x, y, z, f"{NS}:treated_wood_planks")
                    else:
                        put(x, y, z, "minecraft:dark_oak_fence")
                else:
                    put(x, y, z, "minecraft:air")

            # Roof eaves & open-air apiary skylight (y=5..6)
            if edge or x in (1, 9) or z in (1, 9):
                put(x, 5, z, f"{NS}:treated_wood_planks")
            else:
                put(x, 5, z, "minecraft:air")

            if 3 <= x <= 7 and 3 <= z <= 7:
                if x in (3, 7) or z in (3, 7):
                    put(x, 6, z, f"{NS}:treated_wood_planks")
                else:
                    put(x, 6, z, "minecraft:air")
            else:
                put(x, 6, z, "minecraft:air")

    # Apiary hive bays along east and west interior aisles
    put(1, 1, 5, f"{NS}:apiary_hive", facing="east")
    put(1, 1, 6, f"{NS}:apiary_hive", facing="east")
    put(9, 1, 5, f"{NS}:apiary_hive", facing="west")
    put(9, 1, 6, f"{NS}:apiary_hive", facing="west")

    # South carpentry, glassworks, seed processing, and culinary stations (z=8, facing north)
    put(2, 1, 8, f"{NS}:carpenter_bench", facing="north")
    put(3, 1, 8, f"{NS}:thermionic_fabricator", facing="north")
    put(4, 1, 8, f"{NS}:seed_reprocessor", facing="north")
    put(6, 1, 8, f"{NS}:presser_vat", facing="north")
    put(7, 1, 8, f"{NS}:treated_wood_planks")
    put(7, 2, 8, f"{NS}:cooking_pot")
    put(8, 1, 8, f"{NS}:treated_wood_planks")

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
    nbt_path = DATA / "structures" / "apiary_pavilion.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_apiary_pavilion())

    struct_id = f"{NS}:apiary_pavilion"
    write_json(
        "worldgen/template_pool/apiary_pavilion.json",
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
        "worldgen/structure/apiary_pavilion.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:meadow", "minecraft:flower_forest"],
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
        "worldgen/structure_set/apiary_pavilion.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 30,
                "separation": 11,
                "salt": 841206,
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
        "treated_wood_planks": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["PPP", "POP", "PPP"],
            "key": {
                "P": {"item": "minecraft:oak_planks"},
                "O": {"item": f"{NS}:seed_oil_bottle"},
            },
            "result": {"item": f"{NS}:treated_wood_planks", "count": 8},
        },
        "impregnated_stick": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["P", "P"],
            "key": {
                "P": {"item": f"{NS}:treated_wood_planks"},
            },
            "result": {"item": f"{NS}:impregnated_stick", "count": 4},
        },
        "apiary_hive": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["PSP", "SCS", "PSP"],
            "key": {
                "P": {"item": f"{NS}:treated_wood_planks"},
                "S": {"item": f"{NS}:impregnated_stick"},
                "C": {"item": f"{NS}:beeswax_comb"},
            },
            "result": {"item": f"{NS}:apiary_hive", "count": 1},
        },
        "carpenter_bench": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GCG", "PTP", "SOS"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "C": {"item": "minecraft:copper_ingot"},
                "P": {"item": f"{NS}:treated_wood_planks"},
                "T": {"item": "minecraft:crafting_table"},
                "S": {"item": f"{NS}:impregnated_stick"},
                "O": {"item": f"{NS}:seed_oil_bottle"},
            },
            "result": {"item": f"{NS}:carpenter_bench", "count": 1},
        },
        "thermionic_fabricator": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CGC", "RPR", "CBC"],
            "key": {
                "C": {"item": "minecraft:copper_ingot"},
                "G": {"item": "minecraft:glass"},
                "R": {"item": "minecraft:redstone"},
                "P": {"item": f"{NS}:treated_wood_planks"},
                "B": {"item": "minecraft:blaze_powder"},
            },
            "result": {"item": f"{NS}:thermionic_fabricator", "count": 1},
        },
        "seed_reprocessor": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["IWI", "EPE", "IPI"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "W": {"item": "minecraft:wheat_seeds"},
                "E": {"item": f"{NS}:inferium_essence"},
                "P": {"item": f"{NS}:treated_wood_planks"},
            },
            "result": {"item": f"{NS}:seed_reprocessor", "count": 1},
        },
        "cooking_pot": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["S S", "I I", "III"],
            "key": {
                "S": {"item": f"{NS}:impregnated_stick"},
                "I": {"item": "minecraft:iron_ingot"},
            },
            "result": {"item": f"{NS}:cooking_pot", "count": 1},
        },
        "presser_vat": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["ISI", "P P", "PPP"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "S": {"item": f"{NS}:impregnated_stick"},
                "P": {"item": f"{NS}:treated_wood_planks"},
            },
            "result": {"item": f"{NS}:presser_vat", "count": 1},
        },
        "essence_farmland": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": [" E ", "EDE", " E "],
            "key": {
                "E": {"item": f"{NS}:inferium_essence"},
                "D": {"item": "minecraft:dirt"},
            },
            "result": {"item": f"{NS}:essence_farmland", "count": 1},
        },
        "prudentium_essence": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" E ", "EJE", " E "],
            "key": {
                "E": {"item": f"{NS}:inferium_essence"},
                "J": {"item": f"{NS}:royal_jelly"},
            },
            "result": {"item": f"{NS}:prudentium_essence", "count": 1},
        },
        "harvest_feast_stew": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": "minecraft:bowl"},
                {"item": "minecraft:carrot"},
                {"item": "minecraft:potato"},
                {"item": "minecraft:beetroot"},
                {"item": f"{NS}:royal_jelly"},
            ],
            "result": {"item": f"{NS}:harvest_feast_stew", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "beeswax_comb": ["minecraft:honeycomb", "minecraft:yellow_dye"],
        "inferium_essence": ["minecraft:wheat_seeds", "minecraft:glowstone_dust", "minecraft:slime_ball"],
        "propolis_drop": ["minecraft:honeycomb", "minecraft:sugar", "minecraft:brown_mushroom"],
        "royal_jelly": ["minecraft:honey_bottle", "minecraft:golden_carrot", f"{NS}:propolis_drop", f"{NS}:beeswax_comb"],
        "seed_oil_bottle": ["minecraft:glass_bottle", "minecraft:wheat_seeds", "minecraft:beetroot_seeds", "minecraft:pumpkin_seeds", "minecraft:melon_seeds"],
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
    print(f"Staged Forge Agrarian data into {DATA}")
