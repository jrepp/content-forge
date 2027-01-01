"""Import the MIT licensed Cyclic 1.12 art and stage the data of its ported machines.

Usage: python3 packs/forge-utilities/tools/cyclic.py CYCLIC_CHECKOUT
The checkout is branch trunk/1.12 of https://github.com/Lothrazar/Cyclic.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

NS = "forge_utilities"
RES = Path(__file__).resolve().parent.parent / "src" / "main" / "resources"
ASSETS, DATA = RES / "assets" / NS, RES / "data" / NS

NAMES = {
    "fan": "Fan", "harvester": "Harvester", "auto_crafter": "Auto Crafter",
    "fluid_storage_tank": "Fluid Storage Tank", "trash_void": "Trash Void",
    "ender_bookshelf": "Ender Bookshelf", "ender_library": "Ender Library",
    "powered_diamond_anvil": "Powered Diamond Anvil", "melter": "Melter",
    "imbue_station": "Imbue Station", "hydrator": "Hydrator", "stone_workbench": "Stone Workbench",
    "block_placer": "Block Placer", "dice": "Dice", "fire_starter": "Fire Starter",
}
# Names of vanilla textures that changed when 1.13 flattened them.
RENAMED = {
    "sandstone_normal": "sandstone", "anvil_base": "anvil", "planks_oak": "oak_planks",
    "stonebrick": "stone_bricks", "stone_slab_top": "smooth_stone",
    "stone_slab_side": "smooth_stone_slab_side", "noteblock": "note_block", "cauldron_inner": "cauldron_inner",
}
ITEMS = {
    "tool_warp_spawn": "Ender Wing", "tool_warp_home": "Ender Wing Prime", "charm_speed": "Speed Charm",
    "charm_fire": "Fire Charm", "tool_auto_torch": "Automatic Torch", "sleeping_mat": "Sleeping Mat",
    "sack_ender": "Ender Sack",
}
# Blocks that the module does not register yet. Their art is staged with the rest. Their recipes and drops would
# fail to load without the blocks, so those go to the tests, which do register them.
PLATES = {
    "plate_launch_small": "Soft Slime Plate", "plate_launch_med": "Slime Plate",
    "plate_launch_large": "Hardened Slime Plate", "plate_launch_extra": "Extreme Slime Plate",
    **{f"plate_push{speed}{part}": f"{prefix}Conveyor Belt{name}"
       for speed, prefix in (("", ""), ("_fast", "Fast "), ("_slow", "Slow "), ("_slowest", "Slowest "))
       for part, name in (("", ""), ("_corner", " Corner"), ("_angle" if speed else "_med_angle", " Ramp"))},
    "plate_vector": "Aerial Faith Plate",
}
# Blocks that the module does not register yet. Their art is staged with the rest.
SIMPLE = {
    "block_fragile": "Fragile Scaffolding", "block_fragile_auto": "Responsive Scaffolding",
    "block_fragile_weak": "Replaceable Scaffolding", "spikes_iron": "Iron Spikes", "spikes_diamond": "Diamond Spikes",
    "block_shears": "Shearing Block", "fire_dark": "Dark Fire", "fire_frost": "Frost Fire",
    "apple": "Apple Sprout", "sprout": "Magic Bean Sprout", "glass_strong": "Tempered Glass",
    "button_large": "Large Button", "doorbell_simple": "Doorbell", "block_soundproofing": "Soundproofing",
}
# What a tank holds. Lava, milk and biomass have their original art. The others are flat stand-ins: water
# is grey until a client tints it, and the rest belonged to other mods. "other" is every medium not in Vat.
CONTENTS = {
    "water": "blocks/blue_concrete", "lava": "blocks/lava_still", "milk": "cyclicmagic:blocks/fluid/milk_base",
    "fuel": "blocks/orange_concrete", "oil": "blocks/black_concrete",
    "biomass": "cyclicmagic:blocks/fluid/biomass_base", "meat": "blocks/pink_concrete",
    "other": "blocks/purple_concrete",
}
BLOCK_DISPLAY = "minecraft:block/block"


def write(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


class Art:
    def __init__(self, checkout: Path):
        self.root = checkout / "src/main/resources/assets/cyclicmagic"

    def texture(self, ref: str) -> str:
        if ref.startswith("#"):
            return ref
        domain, _, path = ref.rpartition(":")
        if domain == "cyclicmagic":
            name = "cyclic_" + path.removeprefix("blocks/").replace("/", "_")
            source = self.root / "textures" / (path + ".png")
            target = ASSETS / "textures/block" / (name + ".png")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            meta = Path(str(source) + ".mcmeta")
            if meta.exists():
                shutil.copyfile(meta, str(target) + ".mcmeta")
            return f"{NS}:block/{name}"
        name = path.removeprefix("blocks/")
        return "minecraft:block/" + RENAMED.get(name, name)

    def item(self, name: str) -> None:
        raw = self.load("item/" + name)
        textures = {}
        for layer, ref in raw["textures"].items():
            source = self.root / "textures" / (ref.removeprefix("cyclicmagic:") + ".png")
            target = ASSETS / "textures/item" / ("cyclic_" + source.name)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            meta = Path(str(source) + ".mcmeta")
            if meta.exists():
                shutil.copyfile(meta, str(target) + ".mcmeta")
            textures[layer] = f"{NS}:item/{target.stem}"
        if "elements" in raw:
            # A solid model, such as the lantern of the automatic torch.
            body = {"textures": textures, "elements": raw["elements"], "display": raw["display"]}
            for part in body["elements"]:
                part.pop("name", None)
        else:
            body = {"parent": "minecraft:item/generated", "textures": textures}
        write(ASSETS / "models/item" / (name + ".json"), body)

    def load(self, ref: str) -> dict:
        """Resolve parents inside the old mod, stopping at the vanilla ones."""
        path = ref.split(":")[-1]
        model = json.loads((self.root / "models" / (path + ".json")).read_text())
        parent = model.get("parent", "")
        if not parent.startswith("cyclicmagic:"):
            return model
        base = self.load(parent)
        return {**base, **{k: v for k, v in model.items() if k != "parent"},
                "textures": {**base.get("textures", {}), **model.get("textures", {})}}

    def model(self, name: str, target: str, display: bool = False) -> str:
        raw = self.load("block/" + name)
        elements = raw.get("elements")
        parent = raw.get("parent", "")
        if parent.startswith("block/fire_"):
            parent = parent.replace("fire_", "template_fire_", 1)
        body = {"parent": BLOCK_DISPLAY if elements else "minecraft:" + parent}
        body["textures"] = {k: self.texture(v) for k, v in raw["textures"].items()}
        if parent.startswith("block/template_fire_"):
            # Managed core templates use #texture, vanilla uses #fire.
            body["textures"]["texture"] = body["textures"]["fire"]
        if elements:
            for part in elements:
                part.pop("name", None)
                part.pop("__comment", None)
                part["faces"] = {k: v for k, v in part["faces"].items() if v["texture"] != "#-1"}
                for face in part["faces"].values():
                    face.pop("tintindex", None)
                    face["texture"] = "#" + face["texture"].removeprefix("#")
            body["elements"] = [p for p in elements if p["faces"]]
            if display and "display" in raw:
                body["display"] = raw["display"]
        write(ASSETS / "models/block" / (target + ".json"), body)
        return f"{NS}:block/{target}"


def turned(model: str, turn: int = 0, **more) -> dict:
    return {"model": model, **({"y": turn} if turn else {}), **more}


def stage_assets(art: Art) -> None:
    states = {}
    # In these states "facing" is the direction a machine works in or is read from. Cyclic stored the opposite.
    work = {"north": 0, "east": 90, "south": 180, "west": 270}

    fans = {}
    for lit, suffix in (("false", ""), ("true", "_on")):
        level, up = art.model("fan" + suffix, "fan" + suffix), art.model("fan_up" + suffix, "fan_up" + suffix)
        fans.update({f"facing={d},lit={lit}": turned(level, y) for d, y in work.items()})
        fans[f"facing=up,lit={lit}"] = turned(up)
        fans[f"facing=down,lit={lit}"] = turned(up, x=180)
    states["fan"] = {"variants": fans}

    states["fire_starter"] = {"variants": {
        f"facing={d}": turned(f"{NS}:block/fire_starter", y) for d, y in work.items()
    }}
    write(ASSETS / "models/block/fire_starter.json", {
        "parent": "minecraft:block/orientable",
        "textures": {"front": "minecraft:block/observer_front", "side": "minecraft:block/polished_blackstone",
                     "top": "minecraft:block/magma", "particle": "minecraft:block/polished_blackstone"},
    })

    harvester = art.model("harvester_block_south", "harvester")
    states["harvester"] = {"variants": {f"facing={d}": turned(harvester, y) for d, y in work.items()}}

    placer = art.model("placer_block_south", "block_placer")
    placers = {f"facing={d}": turned(placer, y) for d, y in work.items()}
    placers["facing=up"] = turned(art.model("placer_block_up", "block_placer_up"))
    placers["facing=down"] = turned(art.model("placer_block_down", "block_placer_down"))
    states["block_placer"] = {"variants": placers}

    shelf = art.model("ender_library", "ender_bookshelf")
    # The model shows its panel to the south.
    front = {"south": 0, "west": 90, "north": 180, "east": 270}
    states["ender_bookshelf"] = {"variants": {f"facing={d}": turned(shelf, y, uvlock=True) if y else turned(shelf)
                                              for d, y in front.items()}}
    anvil = art.model("block_anvil", "powered_diamond_anvil")
    states["powered_diamond_anvil"] = {"variants": {f"facing={d}": turned(anvil, y) for d, y in work.items()}}

    faces = {"north": "one", "south": "two", "up": "three", "down": "four", "west": "five", "east": "six"}
    states["dice"] = {"variants": {f"facing={d}": turned(art.model("dice_" + n, "dice" if n == "one" else "dice_" + n))
                                   for d, n in faces.items()}}

    for source, target in (("auto_crafter", "auto_crafter"), ("trash", "trash_void"), ("melter", "melter"),
                           ("block_library_ctrl", "ender_library"), ("imbuer", "imbue_station"),
                           ("block_hydrator", "hydrator"), ("block_workbench", "stone_workbench")):
        states[target] = {"variants": {"": turned(art.model(source, target))}}

    # Fluids were drawn by a special renderer. Here each fill level is an ordinary model inside the glass.
    shells = [(source, art.model(source, target), above, below) for source, target, above, below in (
        ("fluid_tank", "fluid_storage_tank", "false", "false"),
        ("fluid_tank_above", "fluid_storage_tank_above", "true", "false"),
        ("fluid_tank_below", "fluid_storage_tank_below", "false", "true"),
        ("fluid_tank_middle", "fluid_storage_tank_middle", "true", "true"))]
    parts = [{"when": {"above": a, "below": b}, "apply": {"model": m}} for _, m, a, b in shells]
    for medium, source in CONTENTS.items():
        texture = art.texture(source)
        for level in range(1, 5):
            name = f"tank_{medium}_{level}"
            top = 4 * level - (0.05 if level == 4 else 0)
            write(ASSETS / "models/block" / (name + ".json"), {
                "parent": BLOCK_DISPLAY,
                "textures": {"all": texture, "particle": texture},
                "elements": [{"from": [0.05, 0.05, 0.05], "to": [15.95, top, 15.95], "faces": {
                    side: {"uv": [0, 0, 16, 16] if side in ("up", "down") else [0, 16 - 4 * level, 16, 16],
                           "texture": "#all"} for side in ("north", "east", "south", "west", "up", "down")}}],
            })
            parts.append({"when": {"contents": medium, "level": str(level)}, "apply": {"model": f"{NS}:block/{name}"}})
    states["fluid_storage_tank"] = {"multipart": parts}

    if set(states) != set(NAMES):
        raise ValueError("Every machine needs a block state")
    for name, state in states.items():
        write(ASSETS / "blockstates" / (name + ".json"), state)
        write(ASSETS / "models/item" / (name + ".json"), {"parent": f"{NS}:block/{name}"})

    for name in ITEMS:
        art.item(name)

    lang = ASSETS / "lang/en_us.json"
    text = json.loads(lang.read_text())
    text.update({f"block.{NS}.{k}": v for k, v in NAMES.items()})
    text.update({f"item.{NS}.{k}": v for k, v in ITEMS.items()})
    write(lang, text)

    registry = RES / f"{NS}-registry.json"
    spec = json.loads(registry.read_text())
    # Preserve established registry order and append newly ported machines.
    blocks = {block["id"]: block for block in spec["blocks"]}
    for name in NAMES:
        kind = "facing" if "facing=" in json.dumps(states[name]) else "cube"
        blocks[name] = {"id": name, "kind": kind, "baseBlock": None, "luminous": False, "material": "metal_stone"}
    spec["blocks"] = list(blocks.values())
    spec["items"].extend(name for name in ITEMS if name not in spec["items"])
    write(registry, spec)


def stage_plates(art: Art) -> None:
    turns = {"north": 0, "east": 90, "south": 180, "west": 270}
    speeds = {"": "medium", "_fast": "fast", "_slow": "slow", "_slowest": "slowest"}
    states = {n: {"": turned(art.model(n, n))} for n in PLATES if not n.startswith("plate_push")}
    for speed, name in speeds.items():
        def belt(part: str) -> str:
            return art.model(f"conveyor_{name}_{part}", f"conveyor_{name}_{part}", display=True)
        straight = belt("straight")
        states["plate_push" + speed] = {f"facing={d}": turned(straight, y) for d, y in turns.items()}
        for block, plain, flipped in ((f"plate_push{speed}_corner", "corner_r", "corner_l"),
                                      (f"plate_push{speed or '_med'}_angle", "angle", "angle_down")):
            states[block] = {f"facing={d},flipped={f}": turned(m, y)
                             for f, m in (("false", belt(plain)), ("true", belt(flipped))) for d, y in turns.items()}
    if set(states) != set(PLATES):
        raise ValueError("Every plate needs a block state")
    registry = RES / f"{NS}-registry.json"
    spec = json.loads(registry.read_text())
    blocks = {block["id"]: block for block in spec["blocks"]}
    for name, variants in states.items():
        blocks[name] = {"id": name, "kind": "facing" if name.startswith("plate_push") else "cube",
                        "baseBlock": None, "luminous": False, "material": "metal_stone"}
        write(ASSETS / "blockstates" / (name + ".json"), {"variants": variants})
        write(ASSETS / "models/item" / (name + ".json"), {"parent": next(iter(variants.values()))["model"]})
    spec["blocks"] = list(blocks.values())
    write(registry, spec)
    lang = ASSETS / "lang/en_us.json"
    text = json.loads(lang.read_text())
    text.update({f"block.{NS}.{k}": v for k, v in PLATES.items()})
    write(lang, text)

    iron = "heavy_weighted_pressure_plate"
    recipes = {
        "plate_launch_small": (["sss", "ggg", "iii"], {"s": "slime_ball", "g": "light_weighted_pressure_plate", "i": iron}, 12),
        "plate_launch_med": (["sss", "ggg", "iii"], {"s": "slime_ball", "g": "oak_pressure_plate", "i": iron}, 6),
        "plate_launch_large": (["sss", "ggg", "iii"], {"s": "slime_ball", "g": "stone_pressure_plate", "i": iron}, 6),
        "plate_launch_extra": (["sss", "ggg", "iii"], {"s": "nether_bricks", "g": "slime_ball", "i": "iron_nugget"}, 1),
        "plate_vector": ([" t ", "idi", "bbb"], {"i": "iron_ingot", "d": "redstone", "b": "oak_pressure_plate", "t": "glowstone_dust"}, 6),
    }
    for speed, dye in (("", "purple"), ("_fast", "red"), ("_slow", "magenta"), ("_slowest", "light_blue")):
        recipes["plate_push" + speed] = (["sbs", "bxb", "sbs"], {"s": "iron_ingot", "x": "clay_ball", "b": dye + "_dye"}, 8)
        for part, base in (("_corner", "cobblestone"), ("_angle" if speed else "_med_angle", "stone")):
            recipes["plate_push" + speed + part] = (["cc", "uu"], {"c": f"{NS}:plate_push{speed}", "u": base}, 2)
    kept = {"plate_vector": {k: k for k in ("vectorAngle", "vectorYaw", "vectorPower", "sound", "redst")}}
    for name in PLATES:
        write_recipe(DATA, name, *recipes[name])
        write_drop(DATA, name, kept.get(name))


def texts(when: dict) -> dict:
    """Write the booleans of a multipart condition as text, which newer versions need."""
    return {k: [texts(w) for w in v] if k == "OR" else str(v).lower() for k, v in when.items()}


def stage_simple(art: Art) -> None:
    old = {n: json.loads((art.root / "blockstates" / (n + ".json")).read_text()) for n in SIMPLE}
    states, icons = {}, {}
    for name in ("block_fragile", "block_fragile_auto", "block_fragile_weak", "block_shears", "glass_strong",
                 "block_soundproofing"):
        states[name] = {"variants": {"": turned(art.model(name, name))}}
    for name in ("spikes_iron", "spikes_diamond"):
        turns = old[name]["variants"]["facing"]
        models = {flag: art.model(name + end, name + end) for flag, end in (("false", "_off"), ("true", "_on"))}
        states[name] = {"variants": {f"activated={flag},facing={d}": {"model": m, **turn}
                                     for flag, m in models.items() for d, turn in turns.items()}}
        icons[name] = models["true"]
    for name in ("button_large", "doorbell_simple"):
        models = {"false": art.model(name, name, display=True), "true": art.model(name + "_pressed", name + "_pressed")}
        wall = {"north": 0, "east": 90, "south": 180, "west": 270}
        states[name] = {"variants": {
            f"face={face},facing={d},powered={flag}": turned(m, y if face == "wall" else 0, **tip)
            for flag, m in models.items() for d, y in wall.items()
            for face, tip in (("floor", {}), ("ceiling", {"x": 180}), ("wall", {"x": 90}))}}
        icons[name] = models["false"]
    for name, model in (("apple", "apple_"), ("sprout", "sprout_stage")):
        states[name] = {"variants": {f"age={age}": turned(art.model(model + str(age), model + str(age)))
                                     for age in range(8)}}
    icons["apple"] = f"{NS}:block/apple_2"
    for name in ("fire_dark", "fire_frost"):
        def moved(apply: dict) -> dict:
            model = apply["model"].split(":")[1]
            return {**apply, "model": art.model(model, model)}
        states[name] = {"multipart": [{"when": texts(part["when"]), "apply": [moved(a) for a in part["apply"]]}
                                      for part in old[name]["multipart"]]}
    if set(states) != set(SIMPLE):
        raise ValueError("Every simple block needs a block state")
    for name, state in states.items():
        write(ASSETS / "blockstates" / (name + ".json"), state)
        if name.startswith("fire_"):
            item = {"parent": "minecraft:item/generated", "textures": {"layer0": f"{NS}:block/cyclic_fire_{name}_layer_0"}}
        else:
            item = {"parent": icons.get(name, f"{NS}:block/{name}")}
        write(ASSETS / "models/item" / (name + ".json"), item)
    art.item("sprout")
    art.item("sprout_seed")
    lang = ASSETS / "lang/en_us.json"
    text = json.loads(lang.read_text())
    text.update({f"block.{NS}.{k}": v for k, v in SIMPLE.items()})
    text[f"item.{NS}.sprout_seed"] = "Magic Bean"
    write(lang, text)

    spikes = [" s ", " s ", "ttt"]
    recipes = {
        "block_fragile": (["s s", " s ", "s s"], {"s": "stick"}, 16),
        "block_fragile_auto": (["s s", "sxs", "s s"], {"s": "stick", "x": "redstone"}, 16),
        "block_fragile_weak": (["s s", "s s", "s s"], {"s": "stick"}, 16),
        "spikes_iron": (spikes, {"s": "iron_bars", "t": "stone_pressure_plate"}, 2),
        "spikes_diamond": (spikes, {"s": "diamond", "t": "iron_block"}, 2),
        "block_shears": ([" s ", "sos", " s "], {"s": "shears", "o": "black_wool"}),
        "apple": (["as", "sa"], {"a": "apple", "s": "stick"}, 2),
        "glass_strong": (["ggg", "gog", "ggg"], {"g": "glass", "o": "end_stone"}, 8),
        "button_large": (["bn", "un"], {"b": "oak_button", "n": "iron_nugget", "u": "stone_pressure_plate"}),
        "doorbell_simple": (["b ", " n"], {"b": "oak_button", "n": "note_block"}),
        "block_soundproofing": ([" s ", "sos", " s "], {"s": "orange_dye", "o": "bone_block"}, 8),
        "sprout_seed": (["waw", "bEc", "wdw"], {"w": "wheat_seeds", "a": "beetroot_seeds", "b": "melon_seeds",
                                                "E": "emerald", "c": "pumpkin_seeds", "d": "nether_wart"}, 2),
    }
    for name, recipe in recipes.items():
        write_recipe(DATA, name, *recipe)
        if name not in ("apple", "sprout_seed"):
            write_drop(DATA, name)

    def item(name: str, *functions) -> dict:
        entry = {"type": "minecraft:item", "name": name if ":" in name else "minecraft:" + name}
        return {**entry, "functions": list(functions)} if functions else entry

    def crop(name: str, young: str, pools: list) -> None:
        ripe = {"condition": "minecraft:block_state_property", "block": f"{NS}:{name}", "properties": {"age": "7"}}
        unripe = {"rolls": 1, "entries": [item(f"{NS}:{young}")], "conditions": [{"condition": "minecraft:inverted", "term": ripe}]}
        write(DATA / "loot_tables/blocks" / (name + ".json"), {
            "type": "minecraft:block", "functions": [{"function": "minecraft:explosion_decay"}],
            "pools": [{**pool, "conditions": [ripe]} for pool in pools] + [unripe]})

    chance = 8 / 14
    crop("apple", "apple", [
        {"rolls": 1, "entries": [item("apple")]},
        {"rolls": 1, "entries": [item(
            f"{NS}:apple", {"function": "minecraft:set_count", "count": {"type": "minecraft:binomial", "n": 3, "p": chance}},
            {"function": "minecraft:apply_bonus", "enchantment": "minecraft:fortune",
             "formula": "minecraft:binomial_with_bonus_count", "parameters": {"extra": 0, "probability": chance}})]}])
    colors = ("white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black").split()
    flowers = ("poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy "
               "sunflower lilac tall_grass large_fern rose_bush peony").split()
    dyes = "gray light_blue cyan red orange yellow lime magenta purple pink light_gray".split()
    surprises = ["stick", "wheat_seeds", "dandelion", "short_grass", "dead_bush", *(c + "_dye" for c in dyes),
                 *(c + "_stained_glass_pane" for c in colors), *flowers]
    crop("sprout", "sprout_seed", [{"rolls": 2, "entries": [item(name) for name in surprises]}])


def write_recipe(data: Path, name: str, pattern: list, key: dict, count: int = 1) -> None:
    write(data / "recipes" / (name + ".json"), {
        "type": "minecraft:crafting_shaped", "category": "misc", "pattern": pattern,
        "key": {k: {"item": v if ":" in v else "minecraft:" + v} for k, v in key.items()},
        "result": {"item": f"{NS}:{name}", "count": count},
    })


def write_drop(data: Path, name: str, stored: dict = None) -> None:
    """Drop the block. The stored tags of its block entity, if any, move to the given tags of the item."""
    entry = {"type": "minecraft:item", "name": f"{NS}:{name}"}
    if stored:
        entry["functions"] = [{"function": "minecraft:copy_nbt", "source": "block_entity",
                               "ops": [{"source": k, "target": v, "op": "replace"} for k, v in stored.items()]}]
    write(data / "loot_tables/blocks" / (name + ".json"), {"type": "minecraft:block", "pools": [
        {"rolls": 1, "entries": [entry], "conditions": [{"condition": "minecraft:survives_explosion"}]}]})


def stage_data() -> None:
    recipes = {
        "fan": ([" I ", "IRI", "SIS"], {"I": "iron_ingot", "R": "repeater", "S": "stone"}),
        "harvester": (["RSR", "GBG", "OOO"], {"O": "obsidian", "G": "quartz", "S": "dispenser", "R": "emerald", "B": "diamond"}),
        "auto_crafter": (["PCP", "Y X", "PKP"], {"K": "bone_block", "X": "observer", "Y": "piston", "C": "crafting_table", "P": "purple_dye"}),
        "fluid_storage_tank": (["IGI", "GOG", "IGI"], {"O": "obsidian", "I": "iron_ingot", "G": "glass"}),
        "trash_void": ([" S ", "NCN", "NNN"], {"S": "iron_ingot", "N": "iron_nugget", "C": "chest"}),
        "ender_bookshelf": ([" R ", "SGS", " R "], {"G": "bookshelf", "S": "purpur_block", "R": "obsidian"}, 4),
        "ender_library": ([" R ", "RGR", " R "], {"G": "ender_chest", "R": f"{NS}:ender_bookshelf"}),
        "powered_diamond_anvil": (["DDD", "RER", "III"], {"R": "redstone", "I": "iron_block", "E": "anvil", "D": "diamond"}),
        "melter": ([" S ", "LGL", "OOO"], {"L": "blaze_powder", "O": "obsidian", "G": "iron_block", "S": "dropper"}),
        "imbue_station": (["SBS", "BDB", "SBS"], {"D": "blue_dye", "S": "emerald", "B": "glowstone"}),
        "hydrator": (["RSR", "LGL", "OOO"], {"L": "clay", "O": "terracotta", "G": "iron_block", "S": "dropper", "R": "water_bucket"}),
        "stone_workbench": (["TS", "S "], {"T": "crafting_table", "S": "cobblestone"}),
        "fire_starter": (["FDF", "IFI", "CCC"], {"F": "flint", "D": "dispenser", "I": "iron_nugget", "C": "cobblestone"}),
        "block_placer": (["RSR", "GBG", "OOO"], {"O": "cobblestone", "G": "iron_ingot", "S": "dispenser", "R": "stone", "B": "redstone"}),
        "dice": (["STS", "TIT", "STS"], {"T": "cobblestone", "I": "black_dye", "S": "bone"}),
    }
    # Cyclic's ore dictionary ingredients use their vanilla 1.20.4 equivalents.
    recipes.update({
        "tool_warp_home": ([" ft", "ggf", "dg "], {"t": "quartz_block", "f": "feather", "g": "gold_ingot", "d": "ender_eye"}),
        "tool_warp_spawn": ([" ff", "ggf", "dg "], {"f": "feather", "g": "gold_nugget", "d": "diamond"}),
        "sack_ender": ([" l ", "lsl", " l "], {"l": "leather", "s": "ender_chest"}),
        "tool_auto_torch": (["cic", " i ", "cic"], {"c": "coal_block", "i": "iron_bars"}),
    })
    for name, core in (("charm_speed", "emerald"), ("charm_fire", "blaze_rod")):
        recipes[name] = (["r x", "id ", "iir"], {"x": core, "d": "diamond", "r": "nether_wart", "i": "iron_ingot"})
    write(DATA / "recipes/sleeping_mat.json", {
        "type": "minecraft:crafting_shapeless", "category": "misc",
        "ingredients": [{"item": "minecraft:red_wool"}, {"item": "minecraft:leather"}],
        "result": {"item": f"{NS}:sleeping_mat", "count": 1},
    })
    for name, recipe in recipes.items():
        write_recipe(DATA, name, *recipe)
        if name not in NAMES:
            continue
        # A tank or shelf keeps what it holds when it is mined, as it did in Cyclic.
        stored = {"fluid_storage_tank": ["Medium", "Volume"], "ender_bookshelf": ["TL", "TR", "BL", "BR"]}.get(name, [])
        write_drop(DATA, name, {k: "BlockEntityTag." + k for k in stored})


if __name__ == "__main__":
    checkout = Path(sys.argv[1]).resolve(strict=True)
    licence = (checkout / "LICENSE.txt").read_text()
    if not re.match(r"\s*(The )?MIT License", licence):
        sys.exit("Expected the MIT licensed Cyclic checkout")
    stage_assets(Art(checkout))
    stage_plates(Art(checkout))
    stage_simple(Art(checkout))
    stage_data()
    # Use the same missing-map pass as Content Forge. Keep hand-authored companions.
    subprocess.run(["node", "scripts/forge.mjs", "act", "world.sync-pbr",
                    "--ref", "forge:pack/" + NS, "--param", "dryRun=false"],
                   cwd=Path(__file__).resolve().parents[3], check=True, stdout=subprocess.DEVNULL)
    notice = RES / "META-INF" / "LICENSE-cyclic.txt"
    notice.parent.mkdir(parents=True, exist_ok=True)
    notice.write_text("Block models, textures and machine rules in this module are adapted from Cyclic for Minecraft 1.12.\n"
                      "https://github.com/Lothrazar/Cyclic (branch trunk/1.12)\n\n" + licence.strip() + "\n")
