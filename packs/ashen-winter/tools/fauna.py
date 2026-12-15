#!/usr/bin/env python3
"""Author small Ashen Winter fauna rigs and export them through isolated Blockbench."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
PACK = ROOT / "packs/ashen-winter"
RESOURCE = PACK / "src/main/resources/assets/ashen_winter"
TRAVELLERS = PACK.parent / "lantern-road/tools/travellers.py"
spec = importlib.util.spec_from_file_location("travellers", TRAVELLERS)
travellers = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = travellers
spec.loader.exec_module(travellers)
Rig = travellers.Rig
Material = travellers.Material
ZERO = (0, 0, 0)


def box(rig, bone, name, start, size, color, pattern="plain", accent=None, rotation=None, pivot=None):
    rig.box(bone, name, start, size, Material(color, pattern, accent), rotation=rotation, pivot=pivot)


def raven():
    rig = Rig("raven", 256)
    rig.group("root", ZERO)
    rig.group("body", (0, 3.5, 0), "root")
    rig.group("head", (0, 6.5, 1.1), "body")
    rig.group("wing_left", (-2.55, 5.1, -.1), "body")
    rig.group("wing_right", (2.55, 5.1, -.1), "body")
    rig.group("tail", (0, 3.5, -2.6), "body")
    rig.group("leg_left", (-1.15, 1.45, .3), "body")
    rig.group("leg_right", (1.15, 1.45, .3), "body")

    # Charcoal plumage with a blue-violet sheen and layered, articulated wings.
    box(rig, "body", "round_body", (-2.65, 2.0, -2.35), (5.3, 4.2, 4.5), "#252a3b", "feather", "#58617c")
    box(rig, "body", "breast_sheen", (-1.85, 2.45, 1.45), (3.7, 2.95, .81), "#344158", "stone", "#7887a1")
    box(rig, "head", "rounded_head", (-1.72, 5.85, -.2), (3.44, 3.05, 3.65), "#1c2131", "feather", "#626a83")
    box(rig, "head", "brow_left", (-1.43, 7.25, 3.28), (.66, .38, .22), "#a9c9d7", "glass")
    box(rig, "head", "brow_right", (.77, 7.25, 3.28), (.66, .38, .22), "#a9c9d7", "glass")
    box(rig, "head", "eye_left", (-1.25, 6.72, 3.31), (.38, .43, .24), "#f2c56b", "glass", "#fff2c0")
    box(rig, "head", "eye_right", (.87, 6.72, 3.31), (.38, .43, .24), "#f2c56b", "glass", "#fff2c0")
    box(rig, "head", "pupil_left", (-1.14, 6.76, 3.53), (.12, .27, .08), "#20202b")
    box(rig, "head", "pupil_right", (.98, 6.76, 3.53), (.12, .27, .08), "#20202b")
    box(rig, "head", "upper_beak", (-.72, 6.08, 2.93), (1.44, .72, 1.42), "#a86641", "grain", "#e1a06a")
    box(rig, "head", "beak_tip", (-.38, 5.7, 4.08), (.76, .46, .9), "#76504c", "stone", "#c17d63")
    box(rig, "head", "crown_feather", (-.5, 8.74, .6), (1.0, .84, 1.52), "#3e4c68", "feather", "#a6d5df")

    # The broad silhouette reads as wings even when the flight clip is at rest.
    for side, sign, bone in (("left", -1, "wing_left"), ("right", 1, "wing_right")):
        box(rig, bone, f"{side}_wing_shield", (2.38 if sign > 0 else -5.93, 3.55, -1.22),
            (3.55, 2.5, 2.48), "#30364b", "feather", "#8997b3")
        for index in range(4):
            x = sign * (4.75 + (index % 2) * .48)
            y = 4.8 - index * .58
            z = -.62 - index * .36
            box(rig, bone, f"{side}_flight_feather_{index}", (x if sign > 0 else x - 1.1, y, z),
                (1.1, 2.05, .72), "#20283b", "feather", ("#7486a5" if index % 2 else "#4d5a77"),
                rotation=(0, 0, sign * (8 + index * 3)), pivot=(sign * 2.55, 5.1, -.1))
        box(rig, bone, f"{side}_ice_mark", ((3.6 if sign > 0 else -4.15), 5.35, 1.21),
            (.55, .3, .16), "#8fc5d1", "glass")

    for index in range(3):
        box(rig, "tail", f"tail_feather_{index}", (-1.65 + index * 1.1, 1.45, -4.65),
            (1.02, 2.55, 2.65), "#252b3c", "feather", "#63728e", rotation=(8, 0, (index - 1) * 5))
    for side, x, bone in (("left", -1.15, "leg_left"), ("right", .75, "leg_right")):
        box(rig, bone, f"{side}_tarsus", (x, .33, .3), (.4, 1.98, .48), "#8e554e", "grain", "#d18b66")
        box(rig, bone, f"{side}_foot", (x - .52, .05, .38), (1.32, .38, 1.05), "#aa6751", "grain", "#e1a06a")
        for toe in range(3):
            tx = x - .45 + toe * .42
            box(rig, bone, f"{side}_talon_{toe}", (tx, .04, 1.13), (.2, .22, .58), "#413944", "metal", "#b1d3d4")

    rig.clip("idle", 48, {
        ("body", "position"): [(0, ZERO), (24, (0, .16, 0)), (48, ZERO)],
        ("body", "rotation"): [(0, ZERO), (24, (1, 0, -1)), (48, ZERO)],
        ("head", "rotation"): [(0, ZERO), (12, (0, -3, 2)), (26, (2, 3, -2)), (38, ZERO), (48, ZERO)],
        ("wing_left", "rotation"): [(0, (0, 0, -4)), (24, (0, 1, -2)), (48, (0, 0, -4))],
        ("wing_right", "rotation"): [(0, (0, 0, 4)), (24, (0, -1, 2)), (48, (0, 0, 4))],
        ("tail", "rotation"): [(0, ZERO), (24, (-2, 0, 1)), (48, ZERO)],
    }, True)
    rig.clip("walk", 24, {
        ("root", "position"): [(0, ZERO), (6, (0, .25, 0)), (12, ZERO), (18, (0, .25, 0)), (24, ZERO)],
        ("body", "rotation"): [(0, (-2, 0, 1)), (6, ZERO), (12, (2, 0, -1)), (18, ZERO), (24, (-2, 0, 1))],
        ("head", "rotation"): [(0, (2, 0, 0)), (6, ZERO), (12, (-2, 0, 0)), (18, ZERO), (24, (2, 0, 0))],
        ("leg_left", "rotation"): [(0, (14, 0, 0)), (6, ZERO), (12, (-14, 0, 0)), (18, ZERO), (24, (14, 0, 0))],
        ("leg_right", "rotation"): [(0, (-14, 0, 0)), (6, ZERO), (12, (14, 0, 0)), (18, ZERO), (24, (-14, 0, 0))],
        ("wing_left", "rotation"): [(0, (0, 0, -8)), (12, (0, 0, -3)), (24, (0, 0, -8))],
        ("wing_right", "rotation"): [(0, (0, 0, 8)), (12, (0, 0, 3)), (24, (0, 0, 8))],
    }, True)
    rig.clip("fly", 16, {
        ("root", "position"): [(0, ZERO), (4, (0, .22, 0)), (8, (0, .42, 0)), (12, (0, .22, 0)), (16, ZERO)],
        ("body", "rotation"): [(0, (-5, 0, 0)), (8, (-2, 0, 0)), (16, (-5, 0, 0))],
        ("wing_left", "rotation"): [(0, (0, 0, -16)), (4, (0, 0, -78)), (8, (0, 0, -8)), (12, (0, 0, 58)), (16, (0, 0, -16))],
        ("wing_right", "rotation"): [(0, (0, 0, 16)), (4, (0, 0, 78)), (8, (0, 0, 8)), (12, (0, 0, -58)), (16, (0, 0, 16))],
        ("tail", "rotation"): [(0, (4, 0, 0)), (8, (-5, 0, 0)), (16, (4, 0, 0))],
        ("head", "rotation"): [(0, ZERO), (8, (1, 0, 0)), (16, ZERO)],
    }, True)
    return rig


def frost_scorpion():
    rig = Rig("frost_scorpion", 256)
    rig.group("root", ZERO)
    rig.group("body", (0, 2.4, -1), "root")
    rig.group("head", (0, 2.2, 1.65), "body")
    rig.group("claw_left", (-2.55, 2.0, 2.25), "body")
    rig.group("claw_right", (2.55, 2.0, 2.25), "body")
    for side, sign in (("left", -1), ("right", 1)):
        for index, z in enumerate((1.0, -.35, -1.65, -2.75)):
            bone = f"leg_{side}_{index}"
            x = sign * 2.45
            rig.group(bone, (x, 1.9, z), "body")
        rig.group(f"palp_{side}", (sign * 1.0, 2.2, 2.25), "head")
    for index in range(1, 6):
        parent = "body" if index == 1 else f"tail_{index-1}"
        rig.group(f"tail_{index}", (0, 2.8 + index * .55, -3.0 - index * .15), parent)

    # Low armored carapace; crystalline plates and pale, readable frost accents.
    box(rig, "body", "abdomen_shell", (-3.35, 1.15, -3.35), (6.7, 2.8, 4.8), "#28354a", "stone", "#728aa5")
    box(rig, "body", "back_ridge", (-2.55, 3.55, -2.95), (5.1, .58, 3.7), "#465b73", "metal", "#b9e6ef")
    box(rig, "body", "frost_rune", (-.42, 4.01, -1.9), (.84, .23, 1.75), "#a5e1e7", "glass", "#efffff")
    box(rig, "head", "cephalothorax", (-2.52, 1.3, .18), (5.04, 2.55, 3.18), "#35435a", "stone", "#9ab5c7")
    box(rig, "head", "forehead_plate", (-1.75, 3.4, .8), (3.5, .55, 1.65), "#536980", "metal", "#c4e7ed")
    for side, sign in (("left", -1), ("right", 1)):
        x = sign * 1.55
        box(rig, "head", f"eye_cluster_{side}", (x - .34, 2.93, 3.12), (.68, .38, .42), "#72d9ec", "glass", "#e4ffff")
        box(rig, "head", f"eye_shade_{side}", (x - .5, 3.23, 3.05), (1.0, .18, .48), "#202b3c", "metal", "#9bb6c6")
        pbone = f"palp_{side}"
        box(rig, pbone, f"{side}_pedipalp", (sign * .72 - .35, 1.45, 2.7), (.7, 1.12, 1.0), "#5e7486", "stone", "#c2e6eb")
        claw = f"claw_{side}"
        base_x = sign * 2.25
        box(rig, claw, f"{side}_pincer_arm", (min(base_x, base_x + sign * .52), 1.15, 2.55), (.52, .85, 2.05), "#485b72", "stone", "#9fc5d5")
        box(rig, claw, f"{side}_palm", (sign * 2.45 - .88, .75, 4.0), (1.76, 1.32, 1.05), "#617c91", "metal", "#d0f0f1")
        # Forked pincers angle inward toward the prey.
        box(rig, claw, f"{side}_upper_finger", (sign * 2.45 - .72, 1.42, 4.72), (1.34, .42, 1.28), "#9bbac7", "stone", "#e5ffff", rotation=(0, 0, -sign * 14))
        box(rig, claw, f"{side}_lower_finger", (sign * 2.45 - .72, .42, 4.72), (1.34, .42, 1.28), "#89aabd", "stone", "#d5f4f4", rotation=(0, 0, sign * 14))

        for index, z in enumerate((1.0, -.35, -1.65, -2.75)):
            bone = f"leg_{side}_{index}"
            x = sign * 2.45
            outer = sign * (4.0 + (.18 if index % 2 else 0))
            box(rig, bone, f"{side}_leg_{index}_coxa", (x - .4, 1.62, z - .37), (.8, .58, .92), "#465a70", "metal", "#a9cbd8")
            box(rig, bone, f"{side}_leg_{index}_femur", (min(x, outer), 1.25, z - .32), (abs(outer - x), .55, .62), "#586d82", "stone", "#9dbdd0", rotation=(0, 0, sign * (10 + index * 3)))
            foot_x = sign * 5.75
            box(rig, bone, f"{side}_leg_{index}_tibia", (min(outer, foot_x), .85, z - .25), (abs(foot_x - outer), .43, .48), "#879eae", "stone", "#d1eced", rotation=(0, 0, -sign * 9))
            box(rig, bone, f"{side}_leg_{index}_toe", (foot_x - .16, .12, z - .22), (.32, .86, .32), "#b5d9df", "glass", "#f2ffff", rotation=(0, 0, sign * 13))

    # Segmented raised tail bends back over the body to a bright icy stinger.
    for index in range(1, 6):
        bone = f"tail_{index}"
        y = 2.45 + index * .67
        z = -2.75 - index * .42
        length = 1.15 if index < 5 else .82
        box(rig, bone, f"tail_segment_{index}", (-.66, y, z - length), (1.32, .86, length),
            "#465c74" if index % 2 else "#647c92", "stone", "#c4ebf0", rotation=(-7 * index, 0, 0))
        box(rig, bone, f"tail_glint_{index}", (-.16, y + .78, z - length + .16), (.32, .14, .48), "#b6e8ec", "glass")
    box(rig, "tail_5", "stinger", (-.42, 6.35, -5.12), (.84, .76, 1.12), "#9de5ed", "glass", "#efffff", rotation=(-23, 0, 0))
    box(rig, "tail_5", "stinger_tip", (-.16, 6.75, -5.55), (.32, .46, .55), "#d8ffff", "glass", "#ffffff", rotation=(-18, 0, 0))

    idle = {
        ("body", "position"): [(0, ZERO), (24, (0, .12, 0)), (48, ZERO)],
        ("head", "rotation"): [(0, ZERO), (18, (0, -2, 1)), (36, (0, 2, -1)), (48, ZERO)],
        ("claw_left", "rotation"): [(0, (0, 0, -4)), (24, (0, 0, 1)), (48, (0, 0, -4))],
        ("claw_right", "rotation"): [(0, (0, 0, 4)), (24, (0, 0, -1)), (48, (0, 0, 4))],
        ("tail_1", "rotation"): [(0, (-2, 0, 0)), (24, (2, 0, 1)), (48, (-2, 0, 0))],
        ("tail_3", "rotation"): [(0, (1, 0, -2)), (24, (-1, 0, 2)), (48, (1, 0, -2))],
        ("tail_5", "rotation"): [(0, (0, 0, -2)), (24, (0, 0, 3)), (48, (0, 0, -2))],
    }
    for side, sign in (("left", -1), ("right", 1)):
        for index in range(4):
            bone = f"leg_{side}_{index}"
            phase = 0 if (index + (sign > 0)) % 2 == 0 else 12
            idle[(bone, "rotation")] = [(0, ZERO), (phase, (0, 0, sign * 1.5)), (24, ZERO), (48, ZERO)]
    rig.clip("idle", 48, idle, True)

    walk = {
        ("root", "position"): [(0, ZERO), (6, (0, .16, 0)), (12, ZERO), (18, (0, .16, 0)), (24, ZERO)],
        ("body", "rotation"): [(0, (0, 0, -1)), (12, (0, 0, 1)), (24, (0, 0, -1))],
        ("head", "rotation"): [(0, (0, 0, 2)), (12, (0, 0, -2)), (24, (0, 0, 2))],
        ("claw_left", "rotation"): [(0, (0, 0, -9)), (12, (0, 0, 2)), (24, (0, 0, -9))],
        ("claw_right", "rotation"): [(0, (0, 0, 9)), (12, (0, 0, -2)), (24, (0, 0, 9))],
        ("tail_1", "rotation"): [(0, (-5, 0, 0)), (12, (4, 0, 0)), (24, (-5, 0, 0))],
        ("tail_3", "rotation"): [(0, (3, 0, -2)), (12, (-3, 0, 2)), (24, (3, 0, -2))],
        ("tail_5", "rotation"): [(0, (0, 0, -3)), (12, (0, 0, 3)), (24, (0, 0, -3))],
    }
    for side, sign in (("left", -1), ("right", 1)):
        for index in range(4):
            bone = f"leg_{side}_{index}"
            phase = 0 if (index + (sign > 0)) % 2 == 0 else 12
            if phase == 0:
                frames = [(0, (0, 0, sign * 13)), (6, ZERO), (12, (0, 0, -sign * 13)), (18, ZERO), (24, (0, 0, sign * 13))]
            else:
                frames = [(0, (0, 0, -sign * 13)), (6, ZERO), (12, (0, 0, sign * 13)), (18, ZERO), (24, (0, 0, -sign * 13))]
            walk[(bone, "rotation")] = frames
    rig.clip("walk", 24, walk, True)
    return rig


def write_and_export(rig, staging: Path) -> None:
    source_root = staging / "projects"
    source_root.mkdir(parents=True, exist_ok=True)
    entity_folder = source_root / "entities" / rig.name
    runtime_folder = RESOURCE / "geo"
    output_texture = RESOURCE / "textures/entity" / f"{rig.name}.png"
    output_geo = runtime_folder / f"{rig.name}.geo.json"
    output_animation = RESOURCE / "animations" / f"{rig.name}.animation.json"

    references = rig.write(source_root)
    source_model = source_root / references["blockbench"]
    dest = PACK / "source/entities" / rig.name
    if (dest / "model.bbmodel").exists():
        previous = json.loads((dest/"export.json").read_text())["acceptance"]["files"]["source.bbmodel"]
        if hashlib.sha256((dest/"model.bbmodel").read_bytes()).hexdigest()!=previous:
            raise ValueError("Unpublished model edits in "+rig.name)
    stage = staging / rig.name
    subprocess.run([
        "node", str(ROOT / "scripts/acceptance/gecko-fixture.mjs"),
        str(stage), "--source", str(source_model), "--studio", "--wide",
    ], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

    manifest = json.loads((stage / "manifest.json").read_text())
    geometry = json.loads((stage / "fixture.geo.json").read_text())
    animations = json.loads((stage / "fixture.animation.json").read_text())
    if len(geometry.get("minecraft:geometry", [])) != 1:
        raise SystemExit(f"Expected one exported geometry for {rig.name}")
    expected_clips = {f"animation.{rig.name}.{clip}" for clip in (("idle", "walk", "fly") if rig.name == "raven" else ("idle", "walk"))}
    exported_clips = set(animations.get("animations", {}))
    if exported_clips != expected_clips:
        raise SystemExit(f"Animation clip mismatch for {rig.name}: {sorted(exported_clips)}")
    texture_files = list((stage / "textures").glob("*.png"))
    if len(texture_files) != 1:
        raise SystemExit(f"Expected one Blockbench-exported texture for {rig.name}")

    runtime_folder.mkdir(parents=True, exist_ok=True)
    (RESOURCE / "animations").mkdir(parents=True, exist_ok=True)
    output_texture.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(stage / "fixture.geo.json", output_geo)
    shutil.copy2(stage / "fixture.animation.json", output_animation)
    shutil.copy2(texture_files[0], output_texture)
    shutil.copy2(texture_files[0], entity_folder / "textures" / f"{rig.name}.png")
    shutil.copy2(stage / "studio.png", entity_folder / "studio.png")
    (entity_folder / "studio.json").write_text((stage / "studio.json").read_text())
    exported = {
        "schema": 1,
        "id": rig.name,
        "source": "model.bbmodel",
        "generator": "packs/ashen-winter/tools/fauna.py",
        "acceptance": manifest,
        "files": {
            "geometry": f"assets/ashen_winter/geo/{rig.name}.geo.json",
            "animation": f"assets/ashen_winter/animations/{rig.name}.animation.json",
            "texture": f"assets/ashen_winter/textures/entity/{rig.name}.png",
        },
    }
    for key, path in (("geometry", output_geo), ("animation", output_animation), ("texture", output_texture)):
        exported.setdefault("sha256", {})[key] = hashlib.sha256(path.read_bytes()).hexdigest()
    (entity_folder / "export.json").write_text(json.dumps(exported, indent=2) + "\n")
    recipe=entity_folder/"texture-recipe.json"
    recipe.write_text(recipe.read_text().replace("tools/travellers.py","packs/ashen-winter/tools/fauna.py"))
    shutil.copytree(entity_folder,dest,dirs_exist_ok=True)


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="ashen-winter-fauna-") as temporary:
        staging = Path(temporary)
        for rig in (raven(), frost_scorpion()):
            write_and_export(rig, staging)
            print(f"Exported {rig.name}")


if __name__ == "__main__":
    main()
