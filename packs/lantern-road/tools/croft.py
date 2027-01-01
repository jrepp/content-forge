"""Write the Croft kit's editable Java Blockbench projects to a fresh directory."""

import argparse
import base64
import json
import math
from pathlib import Path
import random
import uuid

from PIL import Image

NAMESPACE = "lantern_road"
PALETTE = {
    "mortar": ("756653", "stone"),
    "stone": ("a4987c", "stone"),
    "stone_light": ("b4a58a", "stone"),
    "stone_dark": ("887960", "stone"),
    "chalk": ("d4bf92", "stone"),
    "earth": ("69503d", "turf"),
    "turf": ("78864b", "turf"),
    "grass": ("899357", "turf"),
    "moss": ("5f7141", "turf"),
    "beam": ("514032", "wood"),
    "oak": ("78593e", "wood"),
    "oak_light": ("95724d", "wood"),
    "endgrain": ("836343", "endgrain"),
    "green": ("667954", "wood"),
    "green_light": ("829063", "wood"),
    "iron": ("4b4941", "stone"),
    "brass": ("b49455", "stone"),
    "amber": ("e6bf75", "glass"),
    "glint": ("f2d498", "glass"),
    "glass": ("8eac9c", "glass"),
    "terra": ("9a6049", "stone"),
    "terra_dark": ("764a3d", "stone"),
    "linen": ("b38b66", "linen"),
    "cream": ("ded2ac", "linen"),
    "blue": ("6e8490", "stone"),
}
FACING = ("north", "east", "south", "west")
DOORS = {"round_door_lower", "round_door_upper"}
FACES = {
    "north": (0, 1), "south": (0, 1), "east": (2, 1),
    "west": (2, 1), "up": (0, 2), "down": (0, 2),
}
# Faces fully buried where decorative cuboids meet are disabled in Blockbench
# and omitted from the Java export. This keeps the silhouettes while avoiding coplanar
# overdraw in assembled corners.
HIDDEN_FACES = {
    "turf_cap": {0: {"up"}, 2: {"down"}, 3: {"down"}, 4: {"down"}, 5: {"up"}, 6: {"up"}, 7: {"up"}},
    "settle": {5: {"west"}, 6: {"down"}},
    "trestle_table": {1: {"down"}, 3: {"down"}, 4: {"west", "east"}},
    "flour_sacks": {1: {"down"}, 3: {"down"}, 5: {"down"}, 7: {"down"}},
    "round_window": {1: {"south"}, 3: {"south"}, 5: {"south"}, 7: {"south"}, 9: {"south"}, 11: {"south"}},
    "wheel_hub": {4: {"south"}},
    "wheel_lower_corner": {0: {"down"}},
}


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def texture(path):
    """Paint connected pixel clusters within each 16-texel material square."""
    atlas = Image.new("RGB", (80, 80))
    rng = random.Random(60449)
    for index, (_, (color, material)) in enumerate(PALETTE.items()):
        origin_x, origin_y = (index % 5) * 16, (index // 5) * 16
        patches = [[rng.randrange(-7, 8) for _ in range(8)] for _ in range(8)]
        for y in range(16):
            for x in range(16):
                if material == "wood":
                    delta = round(4 * math.sin(x * 1.55 + math.sin(y * .44)))
                    delta += patches[x // 2][y // 4]
                    if (x, y) in ((5, 8), (5, 9), (6, 8), (6, 9), (6, 10)):
                        delta -= 11
                elif material == "endgrain":
                    radius = math.hypot(x - 7.5, (y - 7.5) * 1.1)
                    delta = round(8 * math.sin(radius * 2.2))
                elif material == "glass":
                    delta = 8 - (x + y) // 2 + (10 if x + y in (9, 10) else 0)
                elif material == "linen":
                    delta = patches[y // 2][x // 2] // 2 + 3 * ((x + y) % 2)
                else:
                    delta = patches[y // 2][(x + y // 3) % 16 // 2]
                atlas.putpixel((origin_x + x, origin_y + y), tuple(
                    max(0, min(255, channel + delta)) for channel in bytes.fromhex(color)
                ))
    atlas.save(path)


class Block:
    def __init__(self, name, ingredients, shape=(0, 0, 0, 16, 16, 16), light=0, count=4, solid=True):
        self.name = name
        self.ingredients = ingredients.split()
        self.shape = shape
        self.light = light
        self.count = count
        self.solid = solid
        self.cubes = []

    def box(self, label, material, x, y, z, width, height, depth):
        low, high = (x, y, z), (x + width, y + height, z + depth)
        assert min(low) >= 0 and max(high) <= 16 and min(width, height, depth) > 0
        self.cubes.append((label, material, low, high))


def blocks():
    kit = {}

    def start(name, ingredients, **options):
        block = Block(name, ingredients, **options)
        kit[name] = block
        return block.box

    b = start("fieldstone", "cobblestone moss_block")
    b("Recessed bed", "mortar", 0, 0, .75, 16, 16, 15.25)
    for y, joints in [(0, (0, 5, 11, 16)), (5, (0, 8, 16)), (11, (0, 4, 10, 16))]:
        height = {0: 5, 5: 6, 11: 5}[y]
        for i, (left, right) in enumerate(zip(joints, joints[1:])):
            b("Quarried face", ("stone", "stone_light", "stone_dark")[(i + y) % 3],
              left + .25, y + .25, .125, right - left - .5, height - .5, .625)
    for x, y, width in [(0, 4, 4), (11, 3, 5), (6, 10, 3)]:
        b("Low moss lip", "moss", x, y, 0, width, .75, .25)

    b = start("lime_plaster", "clay_ball calcite stripped_oak_log")
    b("Chalk render", "chalk", 0, 0, 1, 16, 16, 15)
    for x in (0, 14):
        b("Oak stud", "beam", x, 0, 0, 2, 16, 1)
    for y in (0, 14):
        b("Oak rail", "oak", 2, y, 0, 12, 2, 1)
    for i in range(6):
        b("Split lath repair", "stone_light", 2 + 2 * i, 2 + 2 * i, .75, 2, 1, .25)

    b = start("oak_post", "stripped_oak_log iron_nugget", shape=(1, 0, 1, 15, 16, 15))
    b("Hewn heart", "oak", 2, 0, 2, 12, 16, 12)
    for x, z in [(.875, 1.875), (13, 12)]:
        b("Squared bark arris", "beam", x, 0, z, 2.125, 16, 2.125)
    for y in (2, 12):
        b("Iron strap", "iron", 1, y, 1, 14, 1, 14)
    for x in (3, 12):
        b("Square nail", "brass", x, 12, .75, 1, 1, .25)

    b = start("sawn_floor", "oak_planks stripped_oak_log")
    b("Tongue and groove", "beam", 0, 0, 0, 16, 15.75, 16)
    for i, (left, right) in enumerate(zip((0, 3, 8, 12), (3, 8, 12, 16))):
        b("Floorboard", ("oak", "oak_light", "oak", "endgrain")[i], left + .125,
          15.75, 0, right - left - .25, .21875, 16)
        for z in (1, 14):
            b("Peg", "beam", left + 1, 15.96875, z, .5, .03125, .5)

    b = start("turf_cap", "dirt moss_block", shape=(0, 0, 0, 16, 8, 16))
    b("Sod bed", "earth", 0, 0, 0, 16, 6, 16)
    b("Level upper turf", "turf", 0, 6, 0, 16, 2, 16)
    for x, z, width, depth in ((0, 2, 5, 5), (7, 8, 6, 5), (12, 1, 4, 3)):
        b("Creeping meadow mat", "grass", x, 8, z, width, .25, depth)
    for x, width, height in ((0, 3, 1), (5, 5, 2), (12, 4, 1.5)):
        b("Overhanging root tangle", "moss", x, 6 - height, 0, width, height, .75)

    b = start("turf_eave", "moss_block dirt oak_slab")
    for i, height in enumerate((4, 8, 12, 16)):
        b("Sod step", "earth", 0, 0, i * 4, 16, height - 2, 4)
        b("Meadow surface", ("turf", "moss", "grass", "turf")[i], 0, height - 2, i * 4, 16, 2, 4)

    b = start("clay_eave", "brick oak_slab")
    for i, height in enumerate((4, 8, 12, 16)):
        b("Roof batten", "beam", 0, 0, i * 4, 16, height - 1, 4)
        joints = (0, 4, 8, 12, 16) if i % 2 == 0 else (0, 2, 6, 10, 14, 16)
        for j, (left, right) in enumerate(zip(joints, joints[1:])):
            b("Fired pan tile", ("terra", "terra_dark")[(i + j % 3) % 2],
              left + .125, height - 1, i * 4, right - left - .25, 1, 4)

    b = start("ridge_tile", "brick brick oak_slab", shape=(0, 0, 3, 16, 6, 13))
    for inset in range(3):
        b("Folded ridge crown", ("terra_dark", "terra", "terra")[inset],
          0, 2 * inset, 3 + inset, 16, 2, 10 - 2 * inset)
    for x in (0, 7.75, 15.5):
        b("Raised tile joint", "terra_dark", x, 5.5, 5, .5, .75, 6)

    b = start("hearthstone", "bricks charcoal", shape=(2, 0, 2, 14, 16, 14))
    b("Chimney flue", "mortar", 3, 0, 3, 10, 15, 10)
    for y in (0, 4, 8, 12):
        b("Ochre chimney course", "terra" if y % 8 == 0 else "terra_dark",
          2, y + .25, 2, 12, 3.5, 12)
        for x in (4 + (y % 8) / 2, 10 - (y % 8) / 2):
            b("Mortar key", "mortar", x, y + .25, 1.875, .5, 3.5, .25)
    b("Overhanging cap", "stone_dark", 1, 15, 1, 14, 1, 14)

    b = start("round_window", "glass_pane oak_planks copper_ingot", light=5)
    b("Deep chalk wall", "chalk", 0, 0, 5, 16, 16, 11)
    for y, width in [(2, 6), (4, 10), (6, 12), (8, 12), (10, 10), (12, 6)]:
        x = 8 - width / 2
        b("Round oak casement", "beam", x, y, 2, width, 2, 3)
        b("Honey glass", "amber", x + 1, y + .25, 1.75, width - 2, 1.5, .25)
    b("Vertical glazing bar", "oak_light", 7.5, 3, 1.25, 1, 10, .5)
    b("Horizontal glazing bar", "oak_light", 2.75, 7.5, 1.25, 10.5, 1, .5)
    b("Dew glint", "glint", 5, 10, 1.5, 1.5, 1, .25)
    b("Stone sill", "stone_light", 2, 1, 0, 12, 1.5, 5)

    for part in ("lower", "upper"):
        b = start(f"round_door_{part}", "oak_planks green_dye copper_ingot",
                  shape=(0, 0, 2, 16, 16, 4.5), count=1)
        widths = (5, 8, 11, 13, 15, 16, 16, 16)
        if part == "upper":
            widths = tuple(reversed(widths))
        for row, width in enumerate(widths):
            x = (16 - width) / 2
            b("Blackwood rim", "beam", x, row * 2, 2, width, 2, 2.5)
            inset = 1.25
            for left, right in zip((0, 3, 6, 9, 12), (3, 6, 9, 12, 16)):
                lo, hi = max(left + .13, x + inset), min(right - .13, 16 - x - inset)
                if hi > lo:
                    b("Painted oak stave", "green_light" if left in (3, 12) else "green",
                      lo, row * 2, 1.625, hi - lo, 2, .375)
        for y in (8, 12):
            b("Hinge strap", "iron", 3, y, 1, 2.5, .75, .625)
        if part == "lower":
            b("Escutcheon", "iron", 10, 12, .5, 2.5, 2.5, 1.125)
            b("Brass pull", "brass", 10.5, 12.5, 0, 1.5, 1.5, .5)

    b = start("door_lintel", "stone_bricks oak_planks", shape=(0, 8, 3, 16, 16, 13))
    b("Oak head", "beam", 0, 12, 3, 16, 4, 10)
    for x, height in ((0, 8), (2, 6), (4, 4), (6, 2), (8, 2), (10, 4), (12, 6), (14, 8)):
        b("Voussoir", "stone_light" if x in (6, 8) else "stone",
          x, 12 - height, 3, 2, height, 10)
    b("Keystone", "chalk", 7, 10, 2.5, 2, 5, .5)

    b = start("brass_lantern", "lantern copper_ingot", light=13, solid=False, count=1,
              shape=(3, 0, 3, 13, 14, 13))
    b("Weighted foot", "iron", 3, 0, 3, 10, 2, 10)
    b("Warm glass panes", "amber", 4.5, 2, 4.5, 7, 8, 7)
    for x in (4, 11):
        for z in (4, 11):
            b("Brass mullion", "brass", x, 2, z, 1, 8, 1)
    b("Reflector", "glint", 6, 4, 4.25, 2, 5, .25)
    b("Vented lantern hood", "iron", 3, 10, 3, 10, 1.5, 10)
    b("Stepped hood", "brass", 5, 11.5, 5, 6, 1.5, 6)
    b("Hanging eye", "iron", 7, 13, 7, 2, 2, 2)

    b = start("settle", "oak_planks stripped_oak_log leather", count=1, shape=(0, 0, 2, 16, 14, 14))
    for x in (1, 13):
        b("Seat leg", "beam", x, 0, 3, 2, 6, 10)
        b("Elbow rest", "oak_light", x, 7, 3, 2, 2, 10)
    b("Oak seat", "oak", 0, 5, 2, 16, 2, 12)
    b("Woven cushion", "linen", 3, 7, 3, 10, .75, 8)
    b("Raised back", "beam", 0, 7, 12, 16, 7, 2)
    b("Carved back panel", "oak_light", 2, 8, 11.5, 12, 4, .5)

    b = start("trestle_table", "oak_planks oak_slab stripped_oak_log", count=1,
              shape=(0, 0, 1, 16, 12, 15))
    for x in (2, 12):
        b("Trestle foot", "beam", x, 0, 2, 2, 1.5, 12)
        b("Trestle upright", "oak", x, 1.5, 6, 2, 8.5, 4)
    b("Drawbored crosspiece", "beam", 2, 4, 7, 12, 2, 2)
    b("Long tabletop", "oak_light", 0, 10, 1, 16, 2, 14)
    b("Board seam", "oak", 0, 11.875, 7.75, 16, .25, .5)

    b = start("larder_shelf", "barrel oak_planks flower_pot", count=1, shape=(0, 0, 7, 16, 16, 16))
    b("Board backing", "beam", 0, 0, 14, 16, 16, 2)
    for x in (0, 15):
        b("Larder upright", "oak", x, 0, 7, 1, 16, 7)
    for y in (0, 7, 14):
        b("Open shelf", "oak_light", 1, y, 7, 14, 1, 7)
    for x, y, color in [(2, 1, "terra"), (7, 1, "cream"), (11, 8, "blue"), (3, 8, "green")]:
        b("Glazed crock", color, x, y, 8, 3.5, 4, 4)
        b("Crock shoulder", color, x + .25, y + 4, 8.25, 3, 1, 3.5)
        b("Waxed lid", "mortar", x + .5, y + 5, 8.5, 2.5, .75, 3)

    b = start("flour_sacks", "wheat white_wool string", count=1, shape=(1, 0, 2, 15, 12, 15))
    for x, z, height, cloth in ((1, 2, 6, "linen"), (8, 7, 8, "cream")):
        b("Stuffed sack", cloth, x, 0, z, 7, height, 9)
        b("Folded shoulders", cloth, x + .5, height, z + 1, 6, 2, 7)
        b("Gathered cloth", cloth, x + 2, height + 2, z + 3, 3, 1, 3)
        b("Twine", "oak_light", x + 1.75, height + 2, z + 2.75, 3.5, .5, 3.5)

    b = start("wheel_hub", "oak_planks stripped_oak_log iron_ingot", count=1,
              shape=(0, 0, 5, 16, 16, 11))
    b("Axle", "beam", 4.5, 4.5, .5, 7, 7, 15.5)
    b("Cast axle collar", "iron", 3, 3, 4, 10, 10, 2)
    for i, (x, y, w, h) in enumerate(((0, 6, 16, 4), (6, 0, 4, 16))):
        z, depth = (6, 4) if i == 0 else (5.875, 4.25)
        b("Radial spoke", "oak", x, y, z, w, h, depth)
    b("Axle face", "endgrain", 5, 5, 0, 6, 6, .5)

    b = start("wheel_paddle", "oak_planks iron_nugget", count=2, shape=(0, 0, 4, 16, 12, 12))
    b("Oak felly", "beam", 0, 7, 5, 16, 3, 6)
    b("Radial spoke", "oak_light", 6, 0, 6, 4, 7, 4)
    for x in (2, 8, 13):
        b("Bucket paddle", "oak", x, 9, 4, 2, 3, 8)
        b("Iron rivet", "iron", x + .5, 10, 3.5, 1, 1, .5)
    b = start("wheel_lower_rim", "oak_planks iron_nugget", count=2, shape=(0, 3, 4, 16, 16, 12))
    b("Oak felly", "beam", 0, 6, 5, 16, 3, 6)
    b("Radial spoke", "oak_light", 6, 9, 6, 4, 7, 4)
    for x in (2, 8, 13):
        b("Bucket paddle", "oak", x, 3, 4, 2, 3, 8)
        b("Iron rivet", "iron", x + .5, 4, 3.5, 1, 1, .5)

    b = start("wheel_side_rim", "oak_planks iron_nugget", count=2, shape=(3, 0, 4, 16, 16, 12))
    b("Oak felly", "beam", 6, 0, 5, 3, 16, 6)
    b("Radial spoke", "oak_light", 9, 6, 6, 7, 4, 4)
    for y in (2, 8, 13):
        b("Bucket paddle", "oak", 3, y, 4, 3, 2, 8)
        b("Iron rivet", "iron", 4, y + .5, 3.5, 1, 1, .5)

    for label, tread in (
        ("upper", [(6, 0, 3, 6), (6, 6, 6, 3), (10, 9, 6, 3)]),
        ("lower", [(6, 10, 3, 6), (6, 7, 6, 3), (10, 4, 6, 3)]),
    ):
        b = start(f"wheel_{label}_corner", "oak_planks iron_nugget", count=2,
                  shape=(3, 0, 4, 16, 16, 12), solid=False)
        for x, y, w, h in tread:
            b("Stepped oak felly", "beam", x, y, 5, w, h, 6)
            b("Bucket paddle", "oak", x + 1, y + 1, 4, 1.875 if w == 3 else 2, 1.75, 8)
            b("Iron rivet", "iron", x + 1.5, y + 1.5, 3.5, 1, 1, .5)
    return kit


def generate(output):
    output.mkdir()
    texture_path = output / "croft.png"
    texture(texture_path)
    atlas = "data:image/png;base64," + base64.b64encode(texture_path.read_bytes()).decode()
    materials = {key: (i % 5, i // 5) for i, key in enumerate(PALETTE)}
    kit = blocks()
    for name, block in kit.items():
        def uid(key):
            return str(uuid.uuid5(uuid.NAMESPACE_URL, f"{NAMESPACE}:{name}/{key}"))

        elements = []
        for i, (label, material, low, high) in enumerate(block.cubes):
            u, v = (3.2 * value for value in materials[material])
            hidden = HIDDEN_FACES.get(name, {}).get(i, ())
            faces = {
                face: {"uv": [
                    u + low[a] / 5, v + (16 - high[b]) / 5,
                    u + high[a] / 5, v + (16 - low[b]) / 5,
                ], "texture": None if face in hidden else 0} for face, (a, b) in FACES.items()
            }
            elements.append({
                "uuid": uid(i), "name": label, "faces": faces,
                "from": low, "to": high, "box_uv": False,
            })
        write_json(output / f"{name}.bbmodel", {
            "meta": {"format_version": "5.0", "model_format": "java_block", "box_uv": False},
            "name": name, "resolution": {"width": 16, "height": 16}, "elements": elements,
            "outliner": [element["uuid"] for element in elements],
            "textures": [{
                "uuid": uid("atlas"), "id": "0", "name": texture_path.name,
                "namespace": NAMESPACE, "folder": "block", "width": 80, "height": 80,
                "uv_width": 16, "uv_height": 16, "source": atlas,
            }],
        })
    write_json(output / "names.json", list(kit))
    write_json(output / "catalog.json", {
        name: {"ingredients": block.ingredients, "count": block.count, "light": block.light,
               "shape": block.shape, "solid": block.solid}
        for name, block in kit.items()
    })


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    generate(parser.parse_args().output)
