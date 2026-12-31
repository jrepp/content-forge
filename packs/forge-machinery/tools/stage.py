"""Stage Forge Machinery structure, worldgen, recipes, and block loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_machinery"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "main" / "resources" / "data" / NS

BLOCKS = [
    "steel_casing",
    "crusher",
    "alloy_smelter",
    "enrichment_chamber",
    "electrolytic_separator",
    "metallurgic_infuser",
    "flux_cell",
    "copper_flux_cable",
    "hydrogen_generator", "liquid_tank", "gas_tank", "mechanical_pipe", "pressurized_tube",
]


def write_json(rel: str, obj: dict) -> None:
    dest = DATA / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(obj, indent=2) + "\n")


def build_foundry_outpost() -> bytes:
    """Build an 11x7x11 steel-and-stone workshop hall structure template."""
    width, height, length = 11, 7, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            corner = x in (0, width - 1) and z in (0, length - 1)
            inner_pad = 2 <= x <= 8 and 2 <= z <= 8

            # Floor (y=0)
            if inner_pad and not edge:
                put(x, 0, z, f"{NS}:steel_casing")
            else:
                put(x, 0, z, "minecraft:deepslate_bricks")

            # Walls (y=1..5)
            for y in range(1, 6):
                doorway = z == 0 and 4 <= x <= 6 and 1 <= y <= 3
                window = x in (0, width - 1) and 4 <= z <= 6 and 2 <= y <= 3
                if doorway or window:
                    put(x, y, z, "minecraft:air")
                elif edge:
                    if corner or y == 5:
                        put(x, y, z, f"{NS}:steel_casing")
                    else:
                        put(x, y, z, "minecraft:deepslate_bricks")
                else:
                    put(x, y, z, "minecraft:air")

            # Roof (y=6)
            skylight = 4 <= x <= 6 and 4 <= z <= 6
            if skylight:
                put(x, 6, z, "minecraft:air")
            elif corner or x in (3, 7) or z in (3, 7):
                put(x, 6, z, f"{NS}:steel_casing")
            else:
                put(x, 6, z, "minecraft:deepslate_bricks")

    # Machine bank along the south workshop wall (z=8, facing north toward entrance)
    put(2, 1, 8, f"{NS}:flux_cell", facing="north")
    put(3, 1, 8, f"{NS}:enrichment_chamber", facing="north")
    put(4, 1, 8, f"{NS}:crusher", facing="north")
    put(5, 1, 8, f"{NS}:metallurgic_infuser", facing="north")
    put(6, 1, 8, f"{NS}:alloy_smelter", facing="north")
    put(7, 1, 8, f"{NS}:electrolytic_separator", facing="north")
    put(8, 1, 8, f"{NS}:flux_cell", facing="north")

    # Power bus plinths leading north to central distribution cell
    put(3, 1, 7, f"{NS}:steel_casing")
    put(5, 1, 7, f"{NS}:steel_casing")
    put(7, 1, 7, f"{NS}:steel_casing")
    put(5, 1, 6, f"{NS}:flux_cell", facing="north")

    # Side processing stations
    put(2, 1, 4, f"{NS}:steel_casing")
    put(2, 2, 4, f"{NS}:crusher", facing="east")
    put(8, 1, 4, f"{NS}:steel_casing")
    put(8, 2, 4, f"{NS}:alloy_smelter", facing="west")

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
    nbt_path = DATA / "structures" / "foundry_outpost.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_foundry_outpost())

    struct_id = f"{NS}:foundry_outpost"
    write_json(
        "worldgen/template_pool/foundry_outpost.json",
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
        "worldgen/structure/foundry_outpost.json",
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
        "worldgen/structure_set/foundry_outpost.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 32,
                "separation": 12,
                "salt": 841201,
            },
        },
    )


def stage_loot_and_recipes() -> None:
    for block in BLOCKS:
        drop = {"type": "minecraft:item", "name": f"{NS}:{block}"}
        if block in ("liquid_tank", "gas_tank"):
            drop["functions"] = [{
                "function": "minecraft:copy_nbt", "source": "block_entity",
                "ops": [{"source": k, "target": f"BlockEntityTag.{k}", "op": "replace"} for k in ("Medium", "Volume")],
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
        "hydrogen_generator": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["STS", "GCG", "SFS"],
            "key": {key: {"item": f"{NS}:{item}"} for key, item in {
                "S": "steel_ingot", "T": "pressurized_tube", "G": "gas_tank",
                "C": "basic_control_circuit", "F": "copper_flux_cable",
            }.items()},
            "result": {"item": f"{NS}:hydrogen_generator", "count": 1},
        },
        "steel_casing": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["SGS", "GOG", "SGS"],
            "key": {
                "S": {"item": f"{NS}:steel_ingot"},
                "G": {"item": f"{NS}:bronze_gear"},
                "O": {"item": f"{NS}:osmium_ingot"},
            },
            "result": {"item": f"{NS}:steel_casing", "count": 1},
        },
        "crusher": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["RCR", "OSO", "RCR"],
            "key": {
                "R": {"item": "minecraft:redstone"},
                "C": {"item": f"{NS}:basic_control_circuit"},
                "O": {"item": f"{NS}:osmium_ingot"},
                "S": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:crusher", "count": 1},
        },
        "alloy_smelter": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["SCS", "BFB", "SCS"],
            "key": {
                "S": {"item": f"{NS}:steel_ingot"},
                "C": {"item": f"{NS}:basic_control_circuit"},
                "B": {"item": f"{NS}:bronze_ingot"},
                "F": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:alloy_smelter", "count": 1},
        },
        "enrichment_chamber": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["RCR", "ISI", "RCR"],
            "key": {
                "R": {"item": "minecraft:redstone"},
                "C": {"item": f"{NS}:basic_control_circuit"},
                "I": {"item": "minecraft:iron_ingot"},
                "S": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:enrichment_chamber", "count": 1},
        },
        "electrolytic_separator": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["ICI", "GSG", "ICI"],
            "key": {
                "I": {"item": f"{NS}:steel_ingot"},
                "C": {"item": "minecraft:copper_ingot"},
                "G": {"item": f"{NS}:bronze_gear"},
                "S": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:electrolytic_separator", "count": 1},
        },
        "metallurgic_infuser": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["OCO", "RSR", "OCO"],
            "key": {
                "O": {"item": f"{NS}:osmium_ingot"},
                "C": {"item": f"{NS}:basic_control_circuit"},
                "R": {"item": "minecraft:redstone"},
                "S": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:metallurgic_infuser", "count": 1},
        },
        "flux_cell": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CRC", "OSO", "CRC"],
            "key": {
                "C": {"item": "minecraft:copper_ingot"},
                "R": {"item": "minecraft:redstone_block"},
                "O": {"item": f"{NS}:osmium_ingot"},
                "S": {"item": f"{NS}:steel_casing"},
            },
            "result": {"item": f"{NS}:flux_cell", "count": 1},
        },
        "copper_flux_cable": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CCC", "RRR", "CCC"],
            "key": {
                "C": {"item": "minecraft:copper_ingot"},
                "R": {"item": "minecraft:redstone"},
            },
            "result": {"item": f"{NS}:copper_flux_cable", "count": 6},
        },
        "bronze_gear": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" B ", "BIB", " B "],
            "key": {
                "B": {"item": f"{NS}:bronze_ingot"},
                "I": {"item": "minecraft:iron_ingot"},
            },
            "result": {"item": f"{NS}:bronze_gear", "count": 1},
        },
        "basic_control_circuit": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["RCR", "OEO", "RCR"],
            "key": {
                "R": {"item": "minecraft:redstone"},
                "C": {"item": "minecraft:copper_ingot"},
                "O": {"item": f"{NS}:osmium_ingot"},
                "E": {"item": "minecraft:emerald"},
            },
            "result": {"item": f"{NS}:basic_control_circuit", "count": 1},
        },
        "configurator_wrench": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": [" S ", " BS", "B  "],
            "key": {
                "S": {"item": f"{NS}:steel_ingot"},
                "B": {"item": f"{NS}:bronze_ingot"},
            },
            "result": {"item": f"{NS}:configurator_wrench", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    for name, metal, core in (
        ("liquid_tank", "iron_ingot", "bucket"), ("gas_tank", "gold_ingot", "glass_bottle"),
        ("mechanical_pipe", "copper_ingot", "glass"), ("pressurized_tube", "gold_ingot", "glass"),
    ):
        tank = name.endswith("_tank")
        recipes[name] = {
            "type": "minecraft:crafting_shaped", "category": "misc",
            "pattern": ["MGM", "GCG", "MGM"] if tank else ["MMM", "CCC", "MMM"],
            "key": {"M": {"item": "minecraft:" + metal}, "C": {"item": "minecraft:" + core},
                    **({"G": {"item": "minecraft:glass"}} if tank else {})},
            "result": {"item": f"{NS}:{name}", "count": 1 if tank else 8},
        }

    starter_recipes = {
        "crushed_copper_dust": ["minecraft:raw_copper", "minecraft:flint"],
        "crushed_iron_dust": ["minecraft:raw_iron", "minecraft:flint"],
        "bronze_ingot": [f"{NS}:crushed_copper_dust", f"{NS}:crushed_copper_dust", f"{NS}:crushed_iron_dust", "minecraft:charcoal"],
        "steel_ingot": ["minecraft:iron_ingot", "minecraft:coal", f"{NS}:crushed_iron_dust"],
        "osmium_ingot": [f"{NS}:steel_ingot", "minecraft:lapis_lazuli", "minecraft:amethyst_shard"],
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
    print(f"Staged Forge Machinery data into {DATA}")
