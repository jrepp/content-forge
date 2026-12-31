"""Stage Forge Cybernetics structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_cybernetics"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "computer_case_tier3",
    "hologram_projector",
    "mining_turtle_unit",
    "pressure_chamber_wall",
    "air_compressor",
    "pneumatic_pressure_tube",
    "orbital_guidance_computer",
    "rocket_launch_pad",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_orbital_telemetry_station() -> bytes:
    """Build an 11x8x11 aerospace launchpad and computer telemetry bunker."""
    width, height, length = 11, 8, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    # Base terrain pad (y=0) and air volume (y=1..7)
    for x in range(width):
        for z in range(length):
            if 1 <= x <= 3 and 1 <= z <= 3:
                put(x, 0, z, "minecraft:deepslate_tiles")
            elif 5 <= x <= 9 and 4 <= z <= 9:
                put(x, 0, z, "minecraft:smooth_quartz")
            elif x in (0, width - 1) or z in (0, length - 1):
                put(x, 0, z, "minecraft:deepslate_bricks")
            else:
                put(x, 0, z, "minecraft:polished_deepslate")
            for y in range(1, height):
                put(x, y, z, "minecraft:air")

    # 3x3 Rocket Launch Pad apron (x=1..3, z=1..3, y=1)
    for x in range(1, 4):
        for z in range(1, 4):
            put(x, 1, z, f"{NS}:rocket_launch_pad")

    # Launchpad perimeter beacons & autonomous mining turtle maintenance unit
    put(4, 1, 1, "minecraft:deepslate_bricks")
    put(4, 2, 1, "minecraft:soul_lantern", hanging="false")
    put(0, 1, 4, "minecraft:deepslate_bricks")
    put(0, 2, 4, "minecraft:soul_lantern", hanging="false")
    put(4, 1, 2, f"{NS}:mining_turtle_unit", facing="west")

    # Pressurized telemetry bunker (x=5..9, z=4..9, y=1..5)
    for y in range(1, 5):
        for x in range(5, 10):
            for z in range(4, 10):
                bunker_wall = x in (5, 9) or z in (4, 9)
                doorway = x == 5 and z in (5, 6) and y in (1, 2)
                viewport = z == 4 and 6 <= x <= 8 and y in (2, 3)
                if bunker_wall and not doorway and not viewport:
                    if x in (5, 9) and z in (4, 9):
                        put(x, y, z, "minecraft:deepslate_bricks")
                    else:
                        put(x, y, z, f"{NS}:pressure_chamber_wall")

    # Bunker roof slab (y=5) and orbital comms antenna mast (y=6..7)
    for x in range(5, 10):
        for z in range(4, 10):
            edge = x in (5, 9) or z in (4, 9)
            put(x, 5, z, "minecraft:deepslate_bricks" if edge else "minecraft:calcite")

    put(7, 6, 7, "minecraft:polished_deepslate")
    put(7, 7, 7, "minecraft:soul_lantern", hanging="false")

    # Interior cybernetic, pneumatic, and orbital telemetry hardware
    put(7, 1, 6, f"{NS}:hologram_projector")
    put(8, 1, 5, f"{NS}:computer_case_tier3", facing="west")
    put(8, 1, 7, f"{NS}:orbital_guidance_computer", facing="west")
    put(6, 1, 8, f"{NS}:air_compressor", facing="north")
    put(6, 2, 8, f"{NS}:pneumatic_pressure_tube")
    put(6, 3, 8, f"{NS}:pneumatic_pressure_tube")
    put(7, 3, 8, f"{NS}:pneumatic_pressure_tube")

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
    nbt_path = DATA / "structures" / "orbital_telemetry_station.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_orbital_telemetry_station())

    struct_id = f"{NS}:orbital_telemetry_station"
    write_json(
        "worldgen/template_pool/orbital_telemetry_station.json",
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
        "worldgen/structure/orbital_telemetry_station.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:savanna", "minecraft:desert"],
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
        "worldgen/structure_set/orbital_telemetry_station.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 44,
                "separation": 17,
                "salt": 841208,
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
        "printed_circuit_board": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["RGR", "GCG", "RGR"],
            "key": {
                "R": {"item": "minecraft:redstone"},
                "G": {"item": "minecraft:gold_nugget"},
                "C": {"item": "minecraft:copper_ingot"},
            },
            "result": {"item": f"{NS}:printed_circuit_board", "count": 1},
        },
        "microchip_tier3": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GDG", "CPC", "GDG"],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "D": {"item": "minecraft:diamond"},
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "P": {"item": f"{NS}:printed_circuit_board"},
            },
            "result": {"item": f"{NS}:microchip_tier3", "count": 1},
        },
        "lua_floppy_disk": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["ILI", "RPR", "III"],
            "key": {
                "I": {"item": "minecraft:iron_nugget"},
                "L": {"item": "minecraft:lapis_lazuli"},
                "R": {"item": "minecraft:redstone"},
                "P": {"item": "minecraft:paper"},
            },
            "result": {"item": f"{NS}:lua_floppy_disk", "count": 1},
        },
        "pressure_gauge": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" G ", "GCG", " R "],
            "key": {
                "G": {"item": "minecraft:gold_nugget"},
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "R": {"item": "minecraft:redstone"},
            },
            "result": {"item": f"{NS}:pressure_gauge", "count": 1},
        },
        "pneumatic_wrench": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": [" C ", " GC", "O  "],
            "key": {
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "G": {"item": f"{NS}:pressure_gauge"},
                "O": {"item": "minecraft:orange_dye"},
            },
            "result": {"item": f"{NS}:pneumatic_wrench", "count": 1},
        },
        "computer_case_tier3": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GMG", "CPC", "GCG"],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "M": {"item": f"{NS}:microchip_tier3"},
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "P": {"item": f"{NS}:printed_circuit_board"},
            },
            "result": {"item": f"{NS}:computer_case_tier3", "count": 1},
        },
        "hologram_projector": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["DLD", "CPC", "TTT"],
            "key": {
                "D": {"item": "minecraft:diamond"},
                "L": {"item": "minecraft:glass"},
                "C": {"item": f"{NS}:microchip_tier3"},
                "P": {"item": f"{NS}:printed_circuit_board"},
                "T": {"item": f"{NS}:titanium_aluminide_ingot"},
            },
            "result": {"item": f"{NS}:hologram_projector", "count": 1},
        },
        "mining_turtle_unit": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CCC", "CPC", "GIG"],
            "key": {
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "P": {"item": "minecraft:diamond_pickaxe"},
                "G": {"item": "minecraft:gold_ingot"},
                "I": {"item": f"{NS}:computer_case_tier3"},
            },
            "result": {"item": f"{NS}:mining_turtle_unit", "count": 1},
        },
        "pressure_chamber_wall": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["CCC", "CIC", "CCC"],
            "key": {
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "I": {"item": "minecraft:iron_block"},
            },
            "result": {"item": f"{NS}:pressure_chamber_wall", "count": 4},
        },
        "air_compressor": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CGC", "CFC", "CPC"],
            "key": {
                "C": {"item": f"{NS}:compressed_iron_ingot"},
                "G": {"item": f"{NS}:pressure_gauge"},
                "F": {"item": "minecraft:furnace"},
                "P": {"item": f"{NS}:pneumatic_pressure_tube"},
            },
            "result": {"item": f"{NS}:air_compressor", "count": 1},
        },
        "orbital_guidance_computer": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["TOT", "GCG", "TMT"],
            "key": {
                "T": {"item": f"{NS}:titanium_aluminide_ingot"},
                "O": {"item": f"{NS}:orbital_tracking_chip"},
                "G": {"item": "minecraft:glass_pane"},
                "C": {"item": f"{NS}:computer_case_tier3"},
                "M": {"item": f"{NS}:microchip_tier3"},
            },
            "result": {"item": f"{NS}:orbital_guidance_computer", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "compressed_iron_ingot": ["minecraft:iron_ingot", "minecraft:iron_ingot", "minecraft:piston"],
        "pneumatic_pressure_tube": [f"{NS}:compressed_iron_ingot", "minecraft:glass", f"{NS}:compressed_iron_ingot"],
        "titanium_aluminide_ingot": [f"{NS}:compressed_iron_ingot", "minecraft:quartz", "minecraft:quartz", "minecraft:blaze_powder"],
        "rocket_launch_pad": [f"{NS}:titanium_aluminide_ingot", "minecraft:obsidian", "minecraft:redstone_block", f"{NS}:compressed_iron_ingot"],
        "orbital_tracking_chip": [f"{NS}:microchip_tier3", "minecraft:compass", "minecraft:ender_eye", f"{NS}:titanium_aluminide_ingot"],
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
    print(f"Staged Forge Cybernetics data into {DATA}")
