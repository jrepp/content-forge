"""Stage Croft models, registry data, recipes, and structures into a new tree."""

import argparse
import sys
import hashlib
import json
from pathlib import Path
import shutil

from PIL import Image

from croft import DOORS, FACING, NAMESPACE, write_json
from croft_sites import generate

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "producers" / "raster"))
from material_swatches import apply_swatches

# Separate mill ironwork, fired tiles and framing from the light oak furniture.
# Row-major swatch numbers from the authoring palette, applied after export.
MATERIALS = {
    'brass_lantern': {15: 16},
    'clay_eave': {9: 20},
    'fieldstone': {0: 1},
    'larder_shelf': {9: 11},
    'oak_post': {10: 11},
    'round_window': {4: 2},
    'settle': {9: 4},
    'trestle_table': {10: 9},
    'turf_cap': {5: 6},
    'wheel_hub': {10: 9, 12: 15},
    # Moss-green fellies on the wet rim contrast with the dry oak spokes.
    'wheel_lower_rim': {9: 13},
    'wheel_side_rim': {9: 13},
    'wheel_paddle': {9: 13},
}

DISPLAY = {
    "gui": {"rotation": [23, 207, 0], "scale": [.68, .68, .68]},
    "ground": {"scale": [.35, .35, .35], "translation": [0, 3, 0]},
    "thirdperson_righthand": {"scale": [.38, .38, .38], "rotation": [70, 45, 0]},
    "firstperson_righthand": {"scale": [.42, .42, .42], "rotation": [0, 135, 0]},
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_hash(path, expected):
    if sha(path) != expected:
        raise ValueError(f"Export receipt digest differs from {path}")


def stage(seeds, exports, output):
    catalog = json.loads((seeds / "catalog.json").read_text())
    receipt = json.loads((exports / "editor.json").read_text())
    check_hash(seeds / "names.json", receipt["namesSha256"])
    if list(catalog) != [entry["name"] for entry in receipt["projects"]]:
        raise ValueError("Export receipt project list differs from the Croft catalog")

    atlas = seeds / "croft.png"
    with Image.open(atlas) as pixels:
        rgba = hashlib.sha256(pixels.convert("RGBA").tobytes()).hexdigest()
    output.mkdir()
    source = output / "source/croft"
    source.mkdir(parents=True)
    resources = output / "src/main/resources"
    assets = resources / "assets" / NAMESPACE
    data = resources / "data" / NAMESPACE
    destination = assets / "textures/block/croft.png"
    destination.parent.mkdir(parents=True)
    shutil.copyfile(atlas, destination)
    shutil.copyfile(atlas, source / atlas.name)
    shutil.copyfile(exports / "editor.json", source / "editor.json")
    shutil.copyfile(seeds / "catalog.json", source / "catalog.json")
    shutil.copyfile(seeds / "names.json", source / "names.json")

    registry = {}
    translations = {}
    for entry in receipt["projects"]:
        name = entry["name"]
        block = catalog[name]
        filename = name + ".json"
        check_hash(seeds / (name + ".bbmodel"), entry["inputSha256"])
        editable = exports / (name + ".bbmodel")
        check_hash(editable, entry["projectSha256"])
        compiled = exports / filename
        check_hash(compiled, entry["javaSha256"])
        if len(entry["textures"]) != 1 or entry["textures"][0]["rgbaSha256"] != rgba:
            raise ValueError(f"Texture in {name} differs from the Croft atlas")
        shutil.copyfile(editable, source / editable.name)
        model = json.loads(compiled.read_text())
        model.pop("format_version", None)
        model["textures"]["particle"] = "#0"
        apply_swatches(model, "lantern_road:block/croft", 5, MATERIALS.get(name))
        model["display"] = DISPLAY
        for element in model["elements"]:
            element.pop("name", None)
        write_json(assets / "models/block" / filename, model)
        model_id = f"{NAMESPACE}:block/{name}"
        write_json(assets / "models/item" / filename, {"parent": model_id})
        default_variants = {f"facing={facing}": {"model": model_id, "y": i * 90}
                            for i, facing in enumerate(FACING)}
        variants = default_variants
        if name in DOORS:
            variants = {
                f"{key},open={str(is_open).lower()}": {
                    **value, "y": (value["y"] + (270 if is_open else 0)) % 360,
                }
                for key, value in default_variants.items()
                for is_open in (False, True)
            }
        write_json(assets / "blockstates" / filename, {"variants": variants})
        block_id = f"{NAMESPACE}:{name}"
        write_json(data / "loot_tables/blocks" / filename, {
            "type": "minecraft:block",
            "pools": [{
                "rolls": 1, "entries": [{"type": "minecraft:item", "name": block_id}],
                "conditions": [{"condition": "minecraft:survives_explosion"}],
            }],
        })
        write_json(data / "recipes" / filename, {
            "type": "minecraft:crafting_shapeless", "category": "building",
            "ingredients": [{"item": "minecraft:" + ingredient} for ingredient in block["ingredients"]],
            "result": {"item": block_id, "count": block["count"]},
        })
        registry[name] = {key: block[key] for key in ("light", "shape", "solid")}
        translations[f"block.{NAMESPACE}.{name}"] = name.replace("_", " ").title()
    write_json(resources / "lantern-road-blocks.json", registry)
    write_json(source / "translations.json", translations)
    generate(data, catalog)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("seeds", type=Path)
    parser.add_argument("exports", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    stage(args.seeds, args.exports, args.output)
