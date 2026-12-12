#!/usr/bin/env python3
"""Assemble the checked Blockbench exports and pack data in a new directory."""
import hashlib
import json
from pathlib import Path
import shutil
import sys

from importlib.machinery import SourceFileLoader

RIGS = SourceFileLoader("rigs", str(Path(__file__).with_name("author-rigs.py"))).load_module()
PACK = Path(__file__).resolve().parent.parent
MATERIALS = [
    ("iron_ingot", "stick"), ("iron_ingot", "string"), ("glass", "gold_ingot"),
    ("white_wool", "string"), ("chain", "leather"), ("gold_ingot", "redstone", "amethyst_shard"),
]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def copy(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)


def item_icon(name, color):
    silhouettes = {
        "reed_wick": ["         #", "        #", "      ###", "      #", "   #####", "   #", " ##"],
        "cold_tallow": ["   ###", "  #####", " #######", " #######", "  #####"],
        "heart_knot": ["  ##  ##", " ########", " ########", "  ######", "   ####", "    ##"],
        "silvered_tear": ["     #", "    ###", "   ####", "  #####", "  #####", "   ###"],
        "silent_tongue": ["  ###", "   #", "   #", "  ###", " #####", " #####", "  ###"],
        "threshold_key": ["  ####", " ##  ##", "  ####", "    #", "    ###", "    #", "    ###"],
        "snuffer": ["   ##", "  ####", " ######", " ######", "  ####", "   ##", "    ##", "     ##", "      ##"],
        "unpicker": ["     ##", "    ##", " ## ##", " ####", "  ##", "   ##", "    ##", "     ##", "      ##"],
        "trueglass": ["   ####", "  ######", " ##    ##", " ##    ##", "  ######", "   ####", "      ##", "       ##"],
        "mute_bobbin": ["  ######", "   ####", "   ####", "   ####", "  ######"],
        "hobble": [" ##   ##", " ##   ##", " ##   ##", " ## # ##", "  #####", "   ###"],
        "dawn_spindle": ["      #", "     ###", "    #####", "     ###", "    ##", "   ##", "  ##", " ##"],
        "midnight_crown": [" #   #   #", " ##  #  ##", " ## ### ##", " #########", "  #######", "  #######"],
        "everfull_kettle": ["    ###", "   #####", "  #######", " ##########", " #########", "  ########", "   ######"],
    }
    shape = silhouettes[name]
    pixels = bytearray(16 * 16 * 4)
    base = RIGS.rgb(color)
    coordinates = {(x + 2, y + (16 - len(shape)) // 2) for y, row in enumerate(shape)
                   for x, ch in enumerate(row) if ch == "#"}
    for x, y in coordinates:
        highlight = 29 if (x, y-1) not in coordinates else 0
        edge = -29 if (x+1, y) not in coordinates else 0
        at = (y * 16 + x) * 4
        pixels[at:at+4] = RIGS.shade(base, highlight + edge + (x+y)%4) + b"\xff"
    return RIGS.png(16, 16, pixels)


def source_path(id_,relative):
    return PACK/"source"/("entities" if id_ in RIGS.WITCHES else "gear")/id_/relative


def stage_all(staging, out):
    asset = out / "assets" / "seven_kettles"
    data = out / "data" / "seven_kettles"
    provenance = {}
    language = {}
    for id_ in (*RIGS.WITCHES, *RIGS.TOOLS):
        entry = staging / id_
        manifest = json.loads((entry / "manifest.json").read_text())
        if manifest["sourceMode"] != "project" or len(manifest["textures"]) != 1:
            raise ValueError(f"{id_}: expected one atlas and a retained project")
        for path, digest in manifest["files"].items():
            if sha(entry / path) != digest:
                raise ValueError(f"{id_}/{path}: export hash mismatch")
        if manifest["files"]["source.bbmodel"] != sha(source_path(id_, "model.bbmodel")):
            raise ValueError(f"{id_}: editable source changed")
        geo = json.loads((entry / "fixture.geo.json").read_text())["minecraft:geometry"]
        clips = json.loads((entry / "fixture.animation.json").read_text())["animations"]
        if len(geo) != 1 or geo[0]["description"]["identifier"] != f"geometry.{id_}":
            raise ValueError(f"{id_}: invalid geometry identifier")
        expected = RIGS.CLIPS.copy() if id_ in RIGS.WITCHES else {"idle": 40, "activate": 12}
        if id_ == "mother_midnight":
            expected.update(still_bell=80, stitch_dawn=80, ascend=40)
        if set(clips) != {f"animation.{id_}.{suffix}" for suffix in expected}:
            raise ValueError(f"{id_}: unexpected clip set")
        bones = {bone["name"] for bone in geo[0]["bones"]}
        for name, clip in clips.items():
            if clip.get("animation_length") != expected[name.split(".")[-1]] / 20:
                raise ValueError(f"{name}: wrong duration")
            if not clip.get("bones") or not set(clip["bones"]).issubset(bones):
                raise ValueError(f"{name}: missing or unknown bones")
        exported = {
            f"geo/{id_}.geo.json": "fixture.geo.json",
            f"animations/{id_}.animation.json": "fixture.animation.json",
            f"textures/{'entity' if id_ in RIGS.WITCHES else 'gear'}/{id_}.png": manifest["textures"][0]["path"],
        }
        for dst, src in exported.items():
            copy(entry / src, asset / dst)
        provenance[id_] = {
            "editorBuild": manifest["editorBuild"], "editorVersion": manifest["editorVersion"],
            "editorCommit": manifest["editorCommit"], "sourceSha256": manifest["files"]["source.bbmodel"],
            "sourcePath": str(source_path(id_,"model.bbmodel").relative_to(PACK)),
            "textureRecipeSha256": sha(source_path(id_,"texture-recipe.json")),
            "originalAtlasSha256": sha(source_path(id_, f"textures/{id_}.png")),
            "exports": {dst: manifest["files"][src] for dst, src in exported.items()},
        }
        if id_ in RIGS.WITCHES:
            language[f"entity.seven_kettles.{id_}"] = id_.replace("_", " ").title()
    for id_, color in (RIGS.TOOLS | RIGS.INGREDIENTS).items():
        texture_path = asset / "textures" / "item" / f"{id_}.png"
        texture_path.parent.mkdir(parents=True, exist_ok=True)
        copy(PACK/"source"/"icons"/id_/"texture.png",texture_path)
        write(asset / "models" / "item" / f"{id_}.json",
              {"parent": "minecraft:item/generated", "textures": {"layer0": f"seven_kettles:item/{id_}"}})
        language[f"item.seven_kettles.{id_}"] = id_.replace("_", " ").title()
    # Keep the independently authored cabin family when rebuilding the rigs.
    retained = PACK / "src/main/resources"
    cabin = retained / "seven-kettles-cabin.json"
    if cabin.exists():
        manifest = json.loads(cabin.read_text())
        language.update(manifest["translations"])
        for path, digest in manifest["files"].items():
            source = (retained / path).resolve()
            if not source.is_relative_to(retained.resolve()) or sha(source) != digest:
                raise ValueError(f"Cabin file changed: {path}")
            dest = out / source.relative_to(retained.resolve())
            if dest.exists():
                raise ValueError(f"Duplicate cabin resource: {path}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, dest)
        shutil.copyfile(cabin, out / cabin.name)
    write(asset / "lang" / "en_us.json", language)
    tags = {"replace": False, "values": [f"minecraft:{color}_wool" for color in (
        "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray",
        "cyan", "purple", "blue", "brown", "green", "red", "black")]}
    write(data / "tags" / "items" / "wool.json", tags)
    for counter, harvest, materials in zip(RIGS.TOOLS, RIGS.INGREDIENTS, MATERIALS):
        ingredients = [{"item": f"seven_kettles:{harvest}"}]
        ingredients.extend({"tag": "seven_kettles:wool"} if material == "white_wool"
                           else {"item": f"minecraft:{material}"} for material in materials)
        write(data / "recipes" / f"{counter}.json", {
            "type": "minecraft:crafting_shapeless", "category": "equipment",
            "ingredients": ingredients, "result": {"item": f"seven_kettles:{counter}"},
        })
    write(out / "pack.mcmeta", {"pack": {"pack_format": 22,
          "description": "Seven Kettles development assets for Minecraft 1.20.4"}})
    write(out / "seven-kettles-provenance.json", {
        "schema": 1, "authoring": "Original source rigs and pixel atlases authored for Content Forge",
        "bedrockExport": "scripts/acceptance/gecko-fixture.mjs --source",
        "rigs": provenance,
        "files": {str(path.relative_to(out)): sha(path) for path in sorted(out.rglob("*")) if path.is_file()},
    })


if __name__ == "__main__":
    staging, out = map(Path, sys.argv[1:])
    out.mkdir()
    stage_all(staging, out)
