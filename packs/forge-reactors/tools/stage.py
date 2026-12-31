"""Stage Forge Reactors structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_reactors"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "reactor_casing",
    "reactor_controller",
    "reactor_glass",
    "fission_fuel_rod",
    "graphite_moderator",
    "cryotheum_cooler",
    "rf_power_tap",
    "solar_array_panel",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_research_reactor() -> bytes:
    """Build an 11x8x11 containment outpost housing a 5x5x5 fission chamber and roof solar panels."""
    width, height, length = 11, 8, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    # Outer containment shell (y=0..6) and open air on roof level (y=7)
    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            corner = x in (0, width - 1) and z in (0, length - 1)
            inner_pad = 2 <= x <= 8 and 2 <= z <= 8

            # Floor (y=0)
            if inner_pad and not edge:
                put(x, 0, z, f"{NS}:reactor_casing")
            else:
                put(x, 0, z, "minecraft:deepslate_bricks")

            # Outer walls & interior volume (y=1..5)
            for y in range(1, 6):
                doorway = z == 0 and 4 <= x <= 6 and 1 <= y <= 3
                side_window = x in (0, width - 1) and 4 <= z <= 6 and 2 <= y <= 3
                if doorway:
                    put(x, y, z, "minecraft:air")
                elif side_window:
                    put(x, y, z, f"{NS}:reactor_glass")
                elif edge:
                    if corner or y == 5:
                        put(x, y, z, f"{NS}:reactor_casing")
                    else:
                        put(x, y, z, "minecraft:deepslate_bricks")
                else:
                    put(x, y, z, "minecraft:air")

            # Roof deck (y=6)
            skylight = 4 <= x <= 6 and 4 <= z <= 6
            if skylight:
                put(x, 6, z, f"{NS}:reactor_glass")
            elif corner or x in (0, 3, 7, 10) or z in (0, 3, 7, 10):
                put(x, 6, z, f"{NS}:reactor_casing")
            else:
                put(x, 6, z, "minecraft:deepslate_bricks")

            # Roof-top air (y=7)
            put(x, 7, z, "minecraft:air")

    # 5x5x5 fission chamber at x=3..7, y=1..5, z=3..7
    for y in range(1, 6):
        for z in range(3, 8):
            for x in range(3, 8):
                on_x = x in (3, 7)
                on_z = z in (3, 7)
                on_y = y in (1, 5)
                if y == 1:
                    put(x, y, z, f"{NS}:reactor_casing")
                elif y == 5:
                    if x == 5 and z == 5:
                        put(x, y, z, f"{NS}:reactor_glass")
                    else:
                        put(x, y, z, f"{NS}:reactor_casing")
                elif on_x or on_z:
                    if on_x and on_z:
                        put(x, y, z, f"{NS}:reactor_casing")
                    else:
                        put(x, y, z, f"{NS}:reactor_glass")

    # Reactor control & power bus on north face of the 5x5x5 chamber (z=3)
    put(4, 2, 3, f"{NS}:reactor_controller", facing="north")
    put(6, 2, 3, f"{NS}:rf_power_tap", facing="north")

    # 3x3x3 fission core assemblies (x=4..6, y=2..4, z=4..6)
    for y in range(2, 5):
        put(5, y, 5, f"{NS}:fission_fuel_rod")
        put(4, y, 4, f"{NS}:fission_fuel_rod")
        put(6, y, 6, f"{NS}:fission_fuel_rod")
        put(5, y, 4, f"{NS}:graphite_moderator")
        put(5, y, 6, f"{NS}:graphite_moderator")
        put(4, y, 5, f"{NS}:cryotheum_cooler")
        put(6, y, 5, f"{NS}:cryotheum_cooler")
        put(4, y, 6, f"{NS}:cryotheum_cooler")
        put(6, y, 4, f"{NS}:cryotheum_cooler")

    # Roof photovoltaic solar arrays (y=7)
    for sx, sz in [(2, 2), (8, 2), (2, 5), (8, 5), (2, 8), (8, 8)]:
        put(sx, 7, sz, f"{NS}:solar_array_panel")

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
    nbt_path = DATA / "structures" / "research_reactor.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_research_reactor())

    struct_id = f"{NS}:research_reactor"
    write_json(
        "worldgen/template_pool/research_reactor.json",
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
        "worldgen/structure/research_reactor.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:taiga", "minecraft:savanna"],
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
        "worldgen/structure_set/research_reactor.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 38,
                "separation": 15,
                "salt": 841205,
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
        "reactor_casing": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["IGI", "GTG", "IGI"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "G": {"item": f"{NS}:graphite_bar"},
                "T": {"item": f"{NS}:thorium_ingot"},
            },
            "result": {"item": f"{NS}:reactor_casing", "count": 4},
        },
        "reactor_controller": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CRC", "UDS", "CRC"],
            "key": {
                "C": {"item": f"{NS}:reactor_casing"},
                "R": {"item": "minecraft:redstone"},
                "U": {"item": f"{NS}:uranium_ingot"},
                "D": {"item": f"{NS}:dimensional_shard"},
                "S": {"item": "minecraft:redstone_block"},
            },
            "result": {"item": f"{NS}:reactor_controller", "count": 1},
        },
        "reactor_glass": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["TGT", "GIG", "TGT"],
            "key": {
                "T": {"item": f"{NS}:thorium_ingot"},
                "G": {"item": "minecraft:glass"},
                "I": {"item": f"{NS}:reactor_casing"},
            },
            "result": {"item": f"{NS}:reactor_glass", "count": 4},
        },
        "fission_fuel_rod": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["TYT", "GYG", "TYT"],
            "key": {
                "T": {"item": f"{NS}:thorium_ingot"},
                "Y": {"item": f"{NS}:yellorium_fuel_pellet"},
                "G": {"item": f"{NS}:graphite_bar"},
            },
            "result": {"item": f"{NS}:fission_fuel_rod", "count": 1},
        },
        "graphite_moderator": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["GGG", "GCG", "GGG"],
            "key": {
                "G": {"item": f"{NS}:graphite_bar"},
                "C": {"item": f"{NS}:cyanite_reprocessed_ingot"},
            },
            "result": {"item": f"{NS}:graphite_moderator", "count": 2},
        },
        "cryotheum_cooler": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CGC", "BDB", "CGC"],
            "key": {
                "C": {"item": f"{NS}:reactor_casing"},
                "G": {"item": f"{NS}:cyanite_reprocessed_ingot"},
                "B": {"item": "minecraft:blue_ice"},
                "D": {"item": f"{NS}:dimensional_shard"},
            },
            "result": {"item": f"{NS}:cryotheum_cooler", "count": 1},
        },
        "rf_power_tap": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CRC", "KDK", "CRC"],
            "key": {
                "C": {"item": f"{NS}:reactor_casing"},
                "R": {"item": "minecraft:redstone_block"},
                "K": {"item": "minecraft:copper_ingot"},
                "D": {"item": f"{NS}:cyanite_reprocessed_ingot"},
            },
            "result": {"item": f"{NS}:rf_power_tap", "count": 1},
        },
        "solar_array_panel": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["LLL", "SDS", " C "],
            "key": {
                "L": {"item": "minecraft:lapis_lazuli"},
                "S": {"item": f"{NS}:thorium_ingot"},
                "D": {"item": f"{NS}:dimensional_shard"},
                "C": {"item": f"{NS}:reactor_casing"},
            },
            "result": {"item": f"{NS}:solar_array_panel", "count": 1},
        },
        "yellorium_fuel_pellet": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" U ", "UGU", " U "],
            "key": {
                "U": {"item": f"{NS}:uranium_ingot"},
                "G": {"item": "minecraft:glowstone_dust"},
            },
            "result": {"item": f"{NS}:yellorium_fuel_pellet", "count": 2},
        },
        "radiation_dosimeter": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": [" G ", "RUR", " T "],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "R": {"item": "minecraft:redstone"},
                "U": {"item": f"{NS}:uranium_ingot"},
                "T": {"item": f"{NS}:thorium_ingot"},
            },
            "result": {"item": f"{NS}:radiation_dosimeter", "count": 1},
        },
        "reactor_calibrator": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["  D", " T ", "G  "],
            "key": {
                "D": {"item": f"{NS}:dimensional_shard"},
                "T": {"item": f"{NS}:thorium_ingot"},
                "G": {"item": "minecraft:gold_ingot"},
            },
            "result": {"item": f"{NS}:reactor_calibrator", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "graphite_bar": ["minecraft:coal", "minecraft:charcoal", "minecraft:clay_ball"],
        "uranium_ingot": ["minecraft:iron_ingot", "minecraft:glowstone_dust", "minecraft:lime_dye", f"{NS}:graphite_bar"],
        "thorium_ingot": [f"{NS}:graphite_bar", "minecraft:copper_ingot", "minecraft:ghast_tear"],
        "cyanite_reprocessed_ingot": [f"{NS}:uranium_ingot", f"{NS}:graphite_bar", "minecraft:lapis_lazuli"],
        "dimensional_shard": ["minecraft:amethyst_shard", "minecraft:ender_eye", f"{NS}:cyanite_reprocessed_ingot"],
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
    print(f"Staged Forge Reactors data into {DATA}")
