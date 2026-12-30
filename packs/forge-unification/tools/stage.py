"""Stage Forge Unification structure, worldgen, cross-mod tags, advancements, recipes, and loot tables."""

import gzip
import io
import json
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

NS = "forge_unification"
ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "src" / "main" / "resources"
DATA = RES / "data" / NS
COMMON_TAGS = RES / "data" / "c" / "tags"

BLOCKS = [
    "quest_lectern",
    "unification_pedestal",
    "trophy_plinth_bronze",
    "trophy_plinth_gold",
    "wayfinder_obelisk",
    "loot_crate_common",
    "loot_crate_rare",
    "guild_stone_bricks",
]


def write_json(path: Path, obj: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n")


def build_guild_hall() -> bytes:
    """Build an 11x8x11 architectural guild pavilion structure template."""
    width, height, length = 11, 8, 11
    cells: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}

    def put(x: int, y: int, z: int, block_id: str, **props: str) -> None:
        cells[(x, y, z)] = (block_id, tuple(sorted(props.items())))

    for x in range(width):
        for z in range(length):
            edge = x in (0, width - 1) or z in (0, length - 1)
            pillar = (x in (0, 3, 7, 10) and z in (0, 10)) or (z in (0, 3, 7, 10) and x in (0, 10))
            aisle = 4 <= x <= 6 and 1 <= z <= 8

            # Floor (y=0)
            if edge:
                put(x, 0, z, "minecraft:polished_deepslate")
            elif aisle:
                put(x, 0, z, "minecraft:smooth_quartz")
            else:
                put(x, 0, z, f"{NS}:guild_stone_bricks")

            # Walls & colonnade (y=1..5)
            for y in range(1, 6):
                entrance = z == 0 and 4 <= x <= 6 and 1 <= y <= 4
                if entrance:
                    put(x, y, z, "minecraft:air")
                elif edge and (pillar or y == 5):
                    put(x, y, z, f"{NS}:guild_stone_bricks" if (pillar and y in (1, 5)) else "minecraft:deepslate_bricks")
                elif edge and y == 1:
                    put(x, y, z, "minecraft:polished_deepslate")
                else:
                    put(x, y, z, "minecraft:air")

            # Vaulted roof (y=6..7)
            skylight = 4 <= x <= 6 and 4 <= z <= 6
            inner_roof = 2 <= x <= 8 and 2 <= z <= 8
            if edge:
                put(x, 6, z, "minecraft:deepslate_bricks")
                put(x, 7, z, "minecraft:air")
            elif skylight:
                put(x, 6, z, "minecraft:air")
                put(x, 7, z, "minecraft:air")
            elif inner_roof:
                put(x, 6, z, "minecraft:air")
                put(x, 7, z, "minecraft:polished_deepslate")
            else:
                put(x, 6, z, f"{NS}:guild_stone_bricks")
                put(x, 7, z, "minecraft:air")

    # Hanging soul lanterns at inner colonnade corners
    for lx, lz in [(2, 2), (8, 2), (2, 8), (8, 8)]:
        put(lx, 5, lz, "minecraft:soul_lantern", hanging="true", waterlogged="false")

    # Central raised dais & guild workstations
    put(5, 1, 6, f"{NS}:unification_pedestal")
    put(5, 1, 4, f"{NS}:quest_lectern", facing="north")
    put(3, 1, 6, f"{NS}:trophy_plinth_bronze", facing="east")
    put(7, 1, 6, f"{NS}:trophy_plinth_gold", facing="west")
    put(2, 1, 2, f"{NS}:wayfinder_obelisk", facing="north")
    put(8, 1, 2, f"{NS}:wayfinder_obelisk", facing="north")
    put(2, 1, 8, f"{NS}:loot_crate_common", facing="south")
    put(8, 1, 8, f"{NS}:loot_crate_rare", facing="south")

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
    nbt_path = DATA / "structures" / "guild_hall.nbt"
    nbt_path.parent.mkdir(parents=True, exist_ok=True)
    nbt_path.write_bytes(build_guild_hall())

    struct_id = f"{NS}:guild_hall"
    write_json(
        DATA / "worldgen/template_pool/guild_hall.json",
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
        DATA / "worldgen/structure/guild_hall.json",
        {
            "type": "minecraft:jigsaw",
            "biomes": ["minecraft:plains", "minecraft:meadow", "minecraft:forest"],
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
        DATA / "worldgen/structure_set/guild_hall.json",
        {
            "structures": [{"structure": struct_id, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread",
                "spacing": 40,
                "separation": 16,
                "salt": 841203,
            },
        },
    )


def opt(item_id: str) -> dict:
    return {"id": item_id, "required": False}


def stage_tags() -> None:
    item_tags = {
        "ingots/steel": [
            opt("forge_machinery:steel_ingot"),
            opt("forge_smeltery:steel_ingot"),
        ],
        "ingots/bronze": [
            opt("forge_machinery:bronze_ingot"),
            opt("forge_smeltery:bronze_ingot"),
        ],
        "ingots/osmium": [
            opt("forge_machinery:osmium_ingot"),
            opt("forge_smeltery:osmium_ingot"),
        ],
        "ingots/cobalt": [
            opt("forge_smeltery:cobalt_ingot"),
            opt("forge_reactors:cobalt_ingot"),
        ],
        "ingots/uranium": [
            opt("forge_reactors:uranium_ingot"),
            opt("forge_machinery:uranium_ingot"),
        ],
        "gears/bronze": [
            opt("forge_machinery:bronze_gear"),
            opt("forge_agrarian:bronze_gear"),
        ],
        "circuits/basic": [
            opt("forge_machinery:basic_control_circuit"),
            opt("forge_logistics:logic_processor"),
            opt("forge_reactors:reactor_controller"),
        ],
        "crystals/certus_quartz": [
            opt("forge_logistics:certus_quartz_crystal"),
        ],
        "crystals/fluix": [
            opt("forge_logistics:fluix_crystal"),
            opt("seven_kettles:ritual_shard"),
        ],
    }
    for rel, values in item_tags.items():
        write_json(COMMON_TAGS / "items" / f"{rel}.json", {"replace": False, "values": values})

    block_tags = {
        "storage_drawers": [
            opt("forge_logistics:item_drawer_oak"),
            opt("forge_logistics:compacting_drawer"),
            opt("forge_agrarian:apiary_chest"),
        ],
        "workstations/questing": [
            opt("forge_unification:quest_lectern"),
            opt("forge_unification:unification_pedestal"),
            opt("forge_unification:wayfinder_obelisk"),
            opt("veilstone:carving_table"),
            opt("seven_kettles:altar_table"),
        ],
    }
    for rel, values in block_tags.items():
        write_json(COMMON_TAGS / "blocks" / f"{rel}.json", {"replace": False, "values": values})


def stage_advancements() -> None:
    chapters = {
        "root": {
            "display": {
                "icon": {"item": f"{NS}:quest_tome"},
                "title": {"text": "Enigmatica 2: Forge Replacement"},
                "description": {"text": "Follow the unified progression across survival, tech, logistics, magic, and endgame."},
                "background": "minecraft:textures/block/polished_deepslate.png",
                "show_toast": True,
                "announce_to_chat": False,
            },
            "criteria": {
                "open_tome": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:quest_tome"]}]},
                }
            },
        },
        "tier_1_core_survival": {
            "parent": f"{NS}:root",
            "display": {
                "icon": {"item": f"{NS}:chapter_seal_core"},
                "title": {"text": "Chapter I: Core Survival"},
                "description": {"text": "Establish early shelter, tools, and your Guild Quest Lectern."},
                "frame": "task",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_lectern": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:quest_lectern"]}]},
                }
            },
        },
        "tier_2_masonry_worldgen": {
            "parent": f"{NS}:tier_1_core_survival",
            "display": {
                "icon": {"item": f"{NS}:wayfinder_obelisk"},
                "title": {"text": "Chapter II: Masonry & Wayfinding"},
                "description": {"text": "Survey Veilstone crypts, Lantern Road sites, and Guild Halls."},
                "frame": "task",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_obelisk": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:wayfinder_obelisk"]}]},
                }
            },
        },
        "tier_3_tech_processing": {
            "parent": f"{NS}:tier_2_masonry_worldgen",
            "display": {
                "icon": {"item": f"{NS}:chapter_seal_tech"},
                "title": {"text": "Chapter III: Tech Processing"},
                "description": {"text": "Unify steel, bronze, and ore-doubling tiers across Forge Machinery & Smeltery."},
                "frame": "goal",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_pedestal": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:unification_pedestal"]}]},
                }
            },
        },
        "tier_4_me_logistics": {
            "parent": f"{NS}:tier_3_tech_processing",
            "display": {
                "icon": {"item": f"{NS}:chapter_seal_logistics"},
                "title": {"text": "Chapter IV: ME Storage & Logistics"},
                "description": {"text": "Bridge Drawer banks and Fluix networks with unified crystal & circuit tags."},
                "frame": "goal",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_blend": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:universal_alloy_blend"]}]},
                }
            },
        },
        "tier_5_coven_magic": {
            "parent": f"{NS}:tier_2_masonry_worldgen",
            "display": {
                "icon": {"item": f"{NS}:chapter_seal_magic"},
                "title": {"text": "Chapter V: Coven Magic"},
                "description": {"text": "Confront the seven witch tiers and attune arcane reagents."},
                "frame": "goal",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_magic_seal": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:chapter_seal_magic"]}]},
                }
            },
        },
        "tier_6_ashen_endgame": {
            "parent": f"{NS}:tier_4_me_logistics",
            "display": {
                "icon": {"item": f"{NS}:chapter_seal_endgame"},
                "title": {"text": "Chapter VI: Ashen Endgame"},
                "description": {"text": "Claim the Golden Trophy Plinth and complete the Enigmatica replacement stack."},
                "frame": "challenge",
                "show_toast": True,
                "announce_to_chat": True,
            },
            "criteria": {
                "craft_gold_plinth": {
                    "trigger": "minecraft:inventory_changed",
                    "conditions": {"items": [{"items": [f"{NS}:trophy_plinth_gold"]}]},
                }
            },
        },
    }
    for name, adv in chapters.items():
        write_json(DATA / "advancements" / f"{name}.json", adv)


def stage_loot_and_recipes() -> None:
    for block in BLOCKS:
        write_json(
            DATA / "loot_tables/blocks" / f"{block}.json",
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
        "guild_stone_bricks": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["DD", "DG"],
            "key": {
                "D": {"item": "minecraft:polished_deepslate"},
                "G": {"item": "minecraft:gold_nugget"},
            },
            "result": {"item": f"{NS}:guild_stone_bricks", "count": 4},
        },
        "quest_lectern": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["TTT", " P ", " G "],
            "key": {
                "T": {"item": f"{NS}:quest_tome"},
                "P": {"item": "minecraft:oak_planks"},
                "G": {"item": f"{NS}:guild_stone_bricks"},
            },
            "result": {"item": f"{NS}:quest_lectern", "count": 1},
        },
        "unification_pedestal": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GFG", " S ", "SSS"],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "F": {"item": f"{NS}:unification_tuning_fork"},
                "S": {"item": f"{NS}:guild_stone_bricks"},
            },
            "result": {"item": f"{NS}:unification_pedestal", "count": 1},
        },
        "trophy_plinth_bronze": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["C C", "CCC", " S "],
            "key": {
                "C": {"item": "minecraft:copper_ingot"},
                "S": {"item": f"{NS}:guild_stone_bricks"},
            },
            "result": {"item": f"{NS}:trophy_plinth_bronze", "count": 1},
        },
        "trophy_plinth_gold": {
            "type": "minecraft:crafting_shaped",
            "category": "building",
            "pattern": ["GDG", " G ", "OOO"],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "D": {"item": "minecraft:diamond"},
                "O": {"item": "minecraft:obsidian"},
            },
            "result": {"item": f"{NS}:trophy_plinth_gold", "count": 1},
        },
        "wayfinder_obelisk": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" S ", "ECE", "SSS"],
            "key": {
                "S": {"item": f"{NS}:guild_stone_bricks"},
                "E": {"item": "minecraft:ender_pearl"},
                "C": {"item": "minecraft:compass"},
            },
            "result": {"item": f"{NS}:wayfinder_obelisk", "count": 1},
        },
        "loot_crate_common": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["IPI", "PCP", "IPI"],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "P": {"item": "minecraft:spruce_planks"},
                "C": {"item": "minecraft:chest"},
            },
            "result": {"item": f"{NS}:loot_crate_common", "count": 1},
        },
        "loot_crate_rare": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["GEG", "PCP", "GEG"],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "E": {"item": "minecraft:ender_pearl"},
                "P": {"item": "minecraft:dark_prismarine"},
                "C": {"item": f"{NS}:loot_crate_common"},
            },
            "result": {"item": f"{NS}:loot_crate_rare", "count": 1},
        },
        "quest_tome": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"item": "minecraft:book"},
                {"item": "minecraft:gold_nugget"},
                {"item": "minecraft:lapis_lazuli"},
            ],
            "result": {"item": f"{NS}:quest_tome", "count": 1},
        },
        "universal_alloy_blend": {
            "type": "minecraft:crafting_shapeless",
            "category": "misc",
            "ingredients": [
                {"tag": "c:ingots/steel"},
                {"tag": "c:ingots/bronze"},
                {"item": "minecraft:redstone"},
                {"item": "minecraft:quartz"},
            ],
            "result": {"item": f"{NS}:universal_alloy_blend", "count": 2},
        },
        "unification_tuning_fork": {
            "type": "minecraft:crafting_shaped",
            "category": "equipment",
            "pattern": ["G G", "GUG", " G "],
            "key": {
                "G": {"item": "minecraft:gold_ingot"},
                "U": {"item": f"{NS}:universal_alloy_blend"},
            },
            "result": {"item": f"{NS}:unification_tuning_fork", "count": 1},
        },
        "chapter_seal_core": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" I ", "IQI", " I "],
            "key": {
                "I": {"item": "minecraft:iron_ingot"},
                "Q": {"item": f"{NS}:quest_tome"},
            },
            "result": {"item": f"{NS}:chapter_seal_core", "count": 1},
        },
    }
    # Crafting-table routes for the 1.20.4 lab, before machine processing is available.
    starter_recipes = {
        "chapter_seal_tech": [f"{NS}:chapter_seal_core", f"{NS}:unification_pedestal", "minecraft:redstone_block"],
        "chapter_seal_logistics": [f"{NS}:chapter_seal_tech", f"{NS}:universal_alloy_blend", "minecraft:hopper"],
        "chapter_seal_magic": [f"{NS}:chapter_seal_logistics", "minecraft:enchanting_table", "minecraft:ender_eye"],
        "chapter_seal_endgame": [f"{NS}:chapter_seal_magic", f"{NS}:trophy_plinth_gold", "minecraft:nether_star"],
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
        write_json(DATA / "recipes" / f"{name}.json", recipe)


if __name__ == "__main__":
    stage_worldgen()
    stage_tags()
    stage_advancements()
    stage_loot_and_recipes()
    print(f"Staged Forge Unification data into {DATA}")
