"""Stage Forge Smeltery structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_smeltery"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "seared_bricks",
    "smeltery_controller",
    "seared_drain",
    "seared_faucet",
    "casting_table",
    "casting_basin",
    "seared_fuel_tank",
    "tool_forge",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_foundry_kiln() -> bytes:
    """Build an 11x7x11 multiblock seared smeltery yard structure template."""
    width, height, length = 11, 7, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    # Initialize entire volume with air, stone_bricks perimeter floor, and seared yard pad
    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            corner = x in (0, width - 1) and z in (0, length - 1)
            inner_pad = 2 <= x <= 8 and 2 <= z <= 8

            if inner_pad:
                put(x, 0, z, f"{NS}:seared_bricks")
            else:
                put(x, 0, z, "minecraft:deepslate_bricks")

            for y in range(1, height):
                entryway = z == 0 and 4 <= x <= 6
                if corner and 1 <= y <= 4:
                    put(x, y, z, f"{NS}:seared_bricks")
                elif edge and not entryway and y == 1:
                    put(x, y, z, "minecraft:deepslate_bricks")
                else:
                    put(x, y, z, "minecraft:air")

    # Central 5x5 seared smeltery multiblock (x=3..7, z=4..8, y=1..3) with a 3x3 hollow pit (x=4..6, z=5..7)
    for y in range(1, 4):
        for x in range(3, 8):
            for z in range(4, 9):
                wall = x in (3, 7) or z in (4, 8)
                if wall:
                    put(x, y, z, f"{NS}:seared_bricks")
                else:
                    put(x, y, z, "minecraft:air")

    # Front smeltery face (z=4, facing north toward yard entrance)
    put(5, 1, 4, f"{NS}:smeltery_controller", facing="north")
    put(4, 1, 4, f"{NS}:seared_fuel_tank")
    put(6, 1, 4, f"{NS}:seared_fuel_tank")
    put(4, 2, 4, f"{NS}:seared_drain", facing="north")
    put(6, 2, 4, f"{NS}:seared_drain", facing="north")

    # Pouring faucets mounted on drains above casting table & casting basin
    put(4, 2, 3, f"{NS}:seared_faucet", facing="north")
    put(4, 1, 3, f"{NS}:casting_table")
    put(6, 2, 3, f"{NS}:seared_faucet", facing="north")
    put(6, 1, 3, f"{NS}:casting_basin")

    # Side tool-forging workstation & spare casting bench
    put(2, 1, 2, f"{NS}:tool_forge")
    put(8, 1, 2, f"{NS}:casting_table")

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
    nbt_path = DATA / "structures" / "foundry_kiln.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_foundry_kiln())

    struct_id = f"{NS}:foundry_kiln"
    write_json(
        "worldgen/template_pool/foundry_kiln.json",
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
        "worldgen/structure/foundry_kiln.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:savanna", "minecraft:meadow"],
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
        "worldgen/structure_set/foundry_kiln.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 34,
                "separation": 13,
                "salt": 841204,
            },
        },
    )


def stage_loot_and_recipes() -> None:
    for block in BLOCKS:
        drop = {"type": "minecraft:item", "name": f"{NS}:{block}"}
        if block in ("smeltery_controller", "seared_fuel_tank"):
            keys = ["Metal", "Molten"] if block == "smeltery_controller" else ["Lava"]
            drop["functions"] = [{
                "function": "minecraft:copy_nbt", "source": "block_entity",
                "ops": [{"source": k, "target": f"BlockEntityTag.{k}", "op": "replace"} for k in keys],
            }]
        write_json(
            f"loot_tables/blocks/{block}.json",
            {
                "type": "minecraft:block",
                "pools": [
                    {
                        "rolls": 1,
                        "entries": [drop],
                        "conditions": [{"condition": "minecraft:survives_explosion"}],
                    }
                ],
            },
        )

    recipes = {
        "grout_blend": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": "minecraft:sand"},
                {"item": "minecraft:gravel"},
                {"item": "minecraft:clay_ball"},
            ],
            "result": {"item": f"{NS}:grout_blend", "count": 2},
        },
        "seared_brick_smelting": {
            "type": "minecraft:smelting",
            "category": "misc",
            "ingredient": {"item": f"{NS}:grout_blend"},
            "result": f"{NS}:seared_brick",
            "experience": 0.3,
            "cookingtime": 200,
        },
        "seared_bricks": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["BB", "BB"],
            "key": {"B": {"item": f"{NS}:seared_brick"}},
            "result": {"item": f"{NS}:seared_bricks", "count": 1},
        },
        "smeltery_controller": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["BBB", "BFB", "BBB"],
            "key": {
                "B": {"item": f"{NS}:seared_bricks"},
                "F": {"item": "minecraft:furnace"},
            },
            "result": {"item": f"{NS}:smeltery_controller", "count": 1},
        },
        "seared_drain": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["B B", "I I", "B B"],
            "key": {
                "B": {"item": f"{NS}:seared_bricks"},
                "I": {"item": "minecraft:iron_ingot"},
            },
            "result": {"item": f"{NS}:seared_drain", "count": 1},
        },
        "seared_faucet": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["B B", " B "],
            "key": {"B": {"item": f"{NS}:seared_brick"}},
            "result": {"item": f"{NS}:seared_faucet", "count": 1},
        },
        "casting_table": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["BBB", "B B", "B B"],
            "key": {"B": {"item": f"{NS}:seared_bricks"}},
            "result": {"item": f"{NS}:casting_table", "count": 1},
        },
        "casting_basin": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["B B", "B B", "BBB"],
            "key": {"B": {"item": f"{NS}:seared_bricks"}},
            "result": {"item": f"{NS}:casting_basin", "count": 1},
        },
        "seared_fuel_tank": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["BBB", "BGB", "BBB"],
            "key": {
                "B": {"item": f"{NS}:seared_bricks"},
                "G": {"item": "minecraft:glass"},
            },
            "result": {"item": f"{NS}:seared_fuel_tank", "count": 1},
        },
        "tool_forge": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["III", "BTB", "B B"],
            "key": {
                "I": {"item": "minecraft:iron_block"},
                "B": {"item": f"{NS}:seared_bricks"},
                "T": {"item": "minecraft:crafting_table"},
            },
            "result": {"item": f"{NS}:tool_forge", "count": 1},
        },
        "manyullyn_cleaver": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["CA ", "CA ", " S "],
            "key": {
                "C": {"item": f"{NS}:cobalt_ingot"},
                "A": {"item": f"{NS}:ardite_ingot"},
                "S": {"item": f"{NS}:seared_brick"},
            },
            "result": {"item": f"{NS}:manyullyn_cleaver", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "ardite_ingot": ["minecraft:gold_ingot", "minecraft:magma_cream", "minecraft:nether_brick"],
        "cobalt_ingot": ["minecraft:iron_ingot", "minecraft:lapis_lazuli", "minecraft:blaze_powder"],
        "blank_wood_pattern": ["minecraft:stick", "minecraft:stick", "minecraft:oak_planks", "minecraft:oak_planks"],
        "gold_ingot_cast": [f"{NS}:blank_wood_pattern", "minecraft:gold_ingot", "minecraft:gold_ingot", "minecraft:iron_ingot"],
        "gold_pickaxe_cast": [f"{NS}:blank_wood_pattern", "minecraft:gold_ingot", "minecraft:gold_ingot", "minecraft:iron_pickaxe"],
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
    print(f"Staged Forge Smeltery data into {DATA}")
