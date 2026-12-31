"""Stage Forge Utilities structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_utilities"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "iron_storage_chest",
    "diamond_crystal_chest",
    "obsidian_blast_chest",
    "angel_block",
    "xp_drain_grate",
    "trash_void_can",
    "vector_plate",
    "draconic_energy_core",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_draconic_sanctum() -> bytes:
    """Build an 11x8x11 obsidian-and-quartz vault sanctum structure template."""
    width, height, length = 11, 8, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            corner = x in (0, width - 1) and z in (0, length - 1)
            pillar = (x in (0, 3, 7, 10) and z in (0, 10)) or (z in (0, 3, 7, 10) and x in (0, 10))
            inner_ring = 3 <= x <= 7 and 3 <= z <= 7

            # Floor (y=0)
            if edge:
                put(x, 0, z, "minecraft:obsidian")
            elif inner_ring:
                put(x, 0, z, "minecraft:smooth_quartz")
            else:
                put(x, 0, z, "minecraft:deepslate_tiles")

            # Walls (y=1..6)
            for y in range(1, 7):
                entrance = z == 0 and 4 <= x <= 6 and 1 <= y <= 3
                window = x in (0, width - 1) and 4 <= z <= 6 and 2 <= y <= 4
                if entrance or window:
                    put(x, y, z, "minecraft:air")
                elif edge:
                    if corner or y == 6:
                        put(x, y, z, "minecraft:crying_obsidian" if (corner and y in (2, 4)) else "minecraft:obsidian")
                    elif pillar:
                        put(x, y, z, "minecraft:polished_blackstone_bricks")
                    else:
                        put(x, y, z, "minecraft:deepslate_tiles")
                else:
                    put(x, y, z, "minecraft:air")

            # Roof (y=7)
            skylight = 4 <= x <= 6 and 4 <= z <= 6
            if skylight:
                put(x, 7, z, "minecraft:air")
            elif edge or corner:
                put(x, 7, z, "minecraft:polished_blackstone_bricks")
            else:
                put(x, 7, z, "minecraft:obsidian")

    # Hanging soul lanterns
    for lx, lz in [(2, 2), (8, 2), (2, 8), (8, 8)]:
        put(lx, 6, lz, "minecraft:soul_lantern", hanging="true", waterlogged="false")

    # Elevated obsidian altar + floating Draconic Energy Core & Angel Block stabilizers
    put(5, 1, 5, "minecraft:obsidian")
    put(5, 2, 5, f"{NS}:draconic_energy_core")
    put(3, 3, 5, f"{NS}:angel_block")
    put(7, 3, 5, f"{NS}:angel_block")

    # Vector plate walkway leading from entrance toward core
    put(5, 1, 1, f"{NS}:vector_plate", facing="south")
    put(5, 1, 2, f"{NS}:vector_plate", facing="south")
    put(5, 1, 3, f"{NS}:vector_plate", facing="south")

    # XP drain grate & trash void can utility bay
    put(4, 1, 4, f"{NS}:xp_drain_grate")
    put(6, 1, 4, f"{NS}:trash_void_can")

    # Tiered storage chest vault along the back wall (z=8)
    put(3, 1, 8, f"{NS}:iron_storage_chest", facing="north")
    put(5, 1, 8, f"{NS}:diamond_crystal_chest", facing="north")
    put(7, 1, 8, f"{NS}:obsidian_blast_chest", facing="north")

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
    nbt_path = DATA / "structures" / "draconic_sanctum.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_draconic_sanctum())

    struct_id = f"{NS}:draconic_sanctum"
    write_json(
        "worldgen/template_pool/draconic_sanctum.json",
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
        "worldgen/structure/draconic_sanctum.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:savanna", "minecraft:stony_peaks"],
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
        "worldgen/structure_set/draconic_sanctum.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 42,
                "separation": 16,
                "salt": 841207,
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
        "iron_storage_chest": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["III", "ICI", "III"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "C": {"item": "minecraft:chest"},
            },
            "result": {"item": f"{NS}:iron_storage_chest", "count": 1},
        },
        "diamond_crystal_chest": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["GDG", "DCD", "GDG"],
            "key": {
                "G": {"item": "minecraft:glass"},
                "D": {"item": "minecraft:diamond"},
                "C": {"item": f"{NS}:iron_storage_chest"},
            },
            "result": {"item": f"{NS}:diamond_crystal_chest", "count": 1},
        },
        "obsidian_blast_chest": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["OOO", "OCO", "OOO"],
            "key": {
                "O": {"item": "minecraft:obsidian"},
                "C": {"item": f"{NS}:diamond_crystal_chest"},
            },
            "result": {"item": f"{NS}:obsidian_blast_chest", "count": 1},
        },
        "angel_block": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["FGF", "GOG", "FGF"],
            "key": {
                "F": {"item": "minecraft:feather"},
                "G": {"item": "minecraft:gold_ingot"},
                "O": {"item": "minecraft:obsidian"},
            },
            "result": {"item": f"{NS}:angel_block", "count": 1},
        },
        "xp_drain_grate": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["IBI", "IEI", "IBI"],
            "key": {
                "I": {"item": "minecraft:iron_bars"},
                "B": {"item": "minecraft:iron_ingot"},
                "E": {"item": "minecraft:emerald"},
            },
            "result": {"item": f"{NS}:xp_drain_grate", "count": 1},
        },
        "trash_void_can": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["SSS", "C C", "CCC"],
            "key": {
                "S": {"item": "minecraft:stone_slab"},
                "C": {"item": "minecraft:cobblestone"},
            },
            "result": {"item": f"{NS}:trash_void_can", "count": 1},
        },
        "vector_plate": {
            "type": "minecraft:crafting_shaped",
            "category": "redstone",
            "pattern": ["IRI", "SSS"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "R": {"item": "minecraft:redstone"},
                "S": {"item": "minecraft:slime_ball"},
            },
            "result": {"item": f"{NS}:vector_plate", "count": 4},
        },
        "draconic_energy_core": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["ADA", "DND", "ADA"],
            "key": {
                "A": {"item": f"{NS}:awakened_draconium_ingot"},
                "D": {"item": f"{NS}:draconium_ingot"},
                "N": {"item": "minecraft:nether_star"},
            },
            "result": {"item": f"{NS}:draconic_energy_core", "count": 1},
        },
        "jetpack": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["I I", "CFC", "B B"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "C": {"item": "minecraft:copper_ingot"},
                "F": {"item": "minecraft:furnace"},
                "B": {"item": "minecraft:blast_furnace"},
            },
            "result": {"item": f"{NS}:jetpack", "count": 1},
        },
        "teleportation_wand": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["  E", " G ", "A  "],
            "key": {
                "E": {"item": "minecraft:ender_eye"},
                "G": {"item": "minecraft:gold_ingot"},
                "A": {"item": "minecraft:amethyst_shard"},
            },
            "result": {"item": f"{NS}:teleportation_wand", "count": 1},
        },
        "builders_wand": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["  G", " S ", "S  "],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "S": {"item": "minecraft:stick"},
            },
            "result": {"item": f"{NS}:builders_wand", "count": 1},
        },
        "angel_wing_ring": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["FNF", "GDG", "FGF"],
            "key": {
                "F": {"item": "minecraft:feather"},
                "N": {"item": "minecraft:nether_star"},
                "G": {"item": "minecraft:gold_ingot"},
                "D": {"item": f"{NS}:draconium_ingot"},
            },
            "result": {"item": f"{NS}:angel_wing_ring", "count": 1},
        },
        "wyvern_flux_capacitor": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["DRD", "RCR", "DRD"],
            "key": {
                "D": {"item": f"{NS}:draconium_ingot"},
                "R": {"item": "minecraft:redstone_block"},
                "C": {"item": "minecraft:ender_pearl"},
            },
            "result": {"item": f"{NS}:wyvern_flux_capacitor", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "draconium_ingot": ["minecraft:gold_ingot", "minecraft:end_stone", "minecraft:dragon_breath"],
        "awakened_draconium_ingot": [f"{NS}:draconium_ingot", "minecraft:nether_star", "minecraft:end_crystal"],
        "ender_pouch": ["minecraft:leather", "minecraft:string", "minecraft:ender_pearl"],
        "golden_lasso": ["minecraft:lead", "minecraft:gold_ingot", "minecraft:golden_carrot"],
        "xp_tome": ["minecraft:book", "minecraft:lapis_lazuli", "minecraft:emerald"],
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
    print(f"Staged Forge Utilities data into {DATA}")
