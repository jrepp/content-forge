#!/usr/bin/env python3
"""Deterministically build the Ashen Winter vanilla structure, datapack, and block render."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

import nbtlib
from nbtlib import Compound, Int, List, String
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
W, H, D = 49, 25, 37
DV = 3700  # Minecraft Java 1.20.4
PACK_FORMAT = 26  # datapack format for Java 1.20.4
AIR = "minecraft:air"
blocks: dict[tuple[int, int, int], tuple[str, tuple[tuple[str, str], ...]]] = {}


def put(x: int, y: int, z: int, block: str, **props: str) -> None:
    if 0 <= x < W and 0 <= y < H and 0 <= z < D:
        blocks[x, y, z] = ("minecraft:" + block, tuple(sorted((k, str(v)) for k, v in props.items())))


def fill(x1, x2, y1, y2, z1, z2, block, **props):
    for x in range(x1, x2 + 1):
        for y in range(y1, y2 + 1):
            for z in range(z1, z2 + 1):
                put(x, y, z, block, **props)


def build() -> None:
    # Broad, level combat floor. A dark frame encloses a readable blue-black ice mosaic.
    for x in range(W):
        for z in range(D):
            edge = x < 2 or x >= W - 2 or z < 2 or z >= D - 2
            radius = math.hypot(x-24, z-21)
            tile = "polished_deepslate"
            if edge or 10.5 < radius < 12 or abs(x-24)==5:
                tile = "polished_blackstone_bricks"
            if 9.5 < radius <= 10.5 or abs(x-24)+abs(z-21)==5:
                tile = "packed_ice"
            if abs(x-24) > 13 and (x+z//3)%6<2:
                tile = "blue_ice"
            put(x, 0, z, tile)
    # Low perimeter kerb, with a generous open front gate.
    for x in range(W):
        for z in (1, D - 2):
            if z == D - 2 and 20 <= x <= 28:
                continue
            for y in range(1, 3): put(x, y, z, "deepslate_bricks")
    for z in range(2, D - 2):
        for x in (1, W - 2):
            for y in range(1, 3): put(x, y, z, "deepslate_bricks")

    # Cavern walls and high vaulted crown; the front stays open above its low gate.
    for y in range(3, 19):
        for z in range(2, D - 2):
            for x in (0, 1, W - 2, W - 1):
                put(x, y, z, "polished_deepslate" if (x + y + z) % 5 else "deepslate_bricks")
    for x in range(W):
        for z in range(2, D - 2):
            top = 19 + int(4 * math.sin(math.pi * x / (W - 1))) + int(2 * math.sin(math.pi * z / (D - 1)))
            for y in range(18, top + 1):
                put(x, y, z, "deepslate_tiles")

    # Frosted rear escarpment with chunky icicles, leaving a centerpiece for the skull.
    for x in range(2, W - 2):
        for y in range(1, 19):
            put(x, y, 3, "deepslate_bricks" if (x + y) % 4 else "polished_deepslate")
        if x % 3 == 0:
            length = 2 + (x % 5)
            for j in range(length): put(x, 17 - j, 5, "packed_ice" if j % 2 else "blue_ice")

    # Monumental frozen rib arches spring off the cavern sides. White bone ribs
    # are backed by basalt ribs and soul-fire-blue insets at the haunches.
    for zc in (8, 16, 24, 31):
        for step in range(0, 20):
            x = 3 + step
            y = 9 + round(7 * math.sin(step * math.pi / 38))
            # paired rib beams curve from left/right piers toward the crown
            for xx, yy in ((x, y), (W - 1 - x, y)):
                put(xx, yy, zc, "bone_block", axis="x")
                put(xx, yy - 1, zc, "bone_block", axis="x")
                if step % 4 == 0: put(xx, yy, zc + 1, "basalt")
        for side in (3, W - 4):
            # Grounded piers rise into the rib spring instead of stopping short.
            for y in range(1, 10):
                put(side, y, zc, "polished_blackstone_bricks")
                put(side + (1 if side < W // 2 else -1), y, zc, "polished_blackstone_bricks")
            # soul lantern altars; no entity or spawning behavior
            put(side, 1, zc - 1, "soul_lantern", hanging="false")
            put(side, 1, zc + 1, "soul_lantern", hanging="false")
        # Short crown struts tie each raised rib into the solid cavern roof.
        for peak_x in (20, 28):
            for y in range(16, 19):
                put(peak_x, y, zc, "basalt")

    # Ice falls and layered, asymmetric edges soften the retaining walls.
    for side in (-1,1):
        for i in range(8):
            x=24+side*(11+i)
            height=3+(i*5+side)%8
            for y in range(1,height+1):
                for z in range(4,7+(i%3)):
                    put(x,y,z,"deepslate_tiles" if y<height-1 else "packed_ice")
            for y in range(height+1,height+2+(i*3)%5):
                put(x,y,5,"blue_ice")
        for z in (10, 19, 27, 33):
            for i in range(4):
                x=24+side*(19-i)
                height=2+(z+i*3)%6
                for y in range(1,height+1):
                    put(x,y,z,"packed_ice" if y<height else "snow_block")
                if i==2:
                    put(x,height+1,z,"soul_lantern",hanging="false")
    # Pale skull relief: broad brow, cheekbones, jaw, dark eye sockets and teeth.
    cx, cz = 24, 5
    for x in range(cx - 8, cx + 9):
        for y in range(7, 17):
            dx, dy = (x - cx) / 8, (y - 12) / 5
            if dx * dx + dy * dy <= 1.04 and not (y < 10 and abs(x - cx) < 3):
                put(x, y, cz, "calcite")
                put(x, y, cz-1, "calcite")
    # eye sockets and nasal void rendered as blackstone insets
    for eye_x in (cx - 4, cx + 4):
        for y in range(10, 14):
            for x in range(eye_x - 2, eye_x + 3):
                if (x - eye_x) ** 2 + (y - 12) ** 2 <= 5:
                    put(x, y, cz + 1, "blackstone")
        put(eye_x, 12, cz + 1, "soul_lantern", hanging="false")
    for y in range(8, 11):
        for x in range(cx - 1, cx + 2): put(x, y, cz + 1, "polished_blackstone")
    for x in range(cx - 5, cx + 6):
        put(x, 7, cz + 1, "smooth_quartz")
        if x % 2 == 0: put(x, 8, cz + 1, "quartz_block")
    # Crown horns sweep up and outward.
    for side in (-1, 1):
        for i in range(6):
            put(cx + side * (7 + i // 2), 13 + i, cz, "bone_block", axis="y")
            put(cx + side * (6 + i // 2), 13 + i, cz, "calcite")

    # Central obsidian throne above a stepped blackstone dais.
    tx, tz = 24, 9
    for y, radius in ((1, 6), (2, 5), (3, 4)):
        for x in range(tx - radius, tx + radius + 1):
            for z in range(tz - radius, tz + radius + 2):
                if abs(x - tx) + abs(z - tz) <= radius + 2:
                    put(x, y, z, "polished_blackstone_bricks" if y < 3 else "obsidian")
    # throne body / tall back / arm rests
    fill(tx - 2, tx + 2, 3, 5, tz, tz + 2, "obsidian")
    # Tall back lies behind the seat to the north; the open front faces south.
    fill(tx - 2, tx + 2, 6, 10, tz - 2, tz - 2, "obsidian")
    for y in range(4, 7):
        for x in (tx - 3, tx + 3): put(x, y, tz + 1, "crying_obsidian")
    fill(tx - 1, tx + 1, 5, 6, tz + 1, tz + 1, "blue_ice")
    for x in (tx - 4, tx + 4):
        for y in range(4, 8): put(x, y, tz, "blackstone")
        put(x, 8, tz, "soul_lantern", hanging="false")
    # A pointed obsidian crown frames the seat below the eye sockets.
    for side in (-1,1):
        for dx,h in ((1,9),(2,11),(3,9)):
            fill(tx+side*dx,tx+side*dx,4,h,7,8,"obsidian")
            put(tx+side*dx,h,8,"crying_obsidian")
        for y in (5,6,7):
            put(tx+side*4,y,10,"crying_obsidian")
    # throne dais rails lead into the open fighting floor as a visual axis
    for z in range(14, 19):
        put(tx - 6, 1, z, "polished_blackstone_bricks")
        put(tx + 6, 1, z, "polished_blackstone_bricks")
    for z in (19, 25):
        put(tx - 6, 1, z, "soul_lantern", hanging="false")
        put(tx + 6, 1, z, "soul_lantern", hanging="false")

    # Snow drifts and blue-ice teeth decorate only the margins, never the duel lane.
    for x in list(range(4, 13)) + list(range(36, 45)):
        for z in (7, 14, 23, 30):
            put(x, 1, z, "snow_block" if (x + z) % 3 else "packed_ice")
    # Frosted gate piers and a clear 9-block-wide walk-in.
    for x in (19, 20, 28, 29):
        for y in range(1, 7): put(x, y, 35, "polished_blackstone_bricks")
        for y in range(1, 5): put(x, y, 34, "blue_ice")
    for x in (20, 28): put(x, 7, 35, "soul_lantern", hanging="false")


def nbt_bytes() -> bytes:
    palette: dict[tuple[str, tuple[tuple[str, str], ...]], int] = {}
    entries = []
    for pos, state in sorted(blocks.items(), key=lambda item: (item[0][1], item[0][2], item[0][0])):
        idx = palette.setdefault(state, len(palette))
        entries.append(Compound(pos=List[Int](pos), state=Int(idx)))
    palette_tags = []
    for (name, props), _idx in sorted(palette.items(), key=lambda row: row[1]):
        tag = Compound(Name=String(name))
        if props: tag["Properties"] = Compound({k: String(v) for k, v in props})
        palette_tags.append(tag)
    file = nbtlib.File({"DataVersion": Int(DV), "size": List[Int]([W, H, D]),
                         "palette": List[Compound](palette_tags), "blocks": List[Compound](entries),
                         "entities": List[Compound]()})
    raw = io.BytesIO(); file.write(raw)
    return gzip.compress(raw.getvalue(), mtime=0)


COLORS = {
    "minecraft:polished_deepslate": (38, 45, 54), "minecraft:deepslate_bricks": (46, 52, 60),
    "minecraft:deepslate_tiles": (31, 39, 49), "minecraft:blue_ice": (91, 160, 194),
    "minecraft:packed_ice": (130, 190, 211), "minecraft:snow": (227, 239, 241),
    "minecraft:snow_block": (225, 238, 240), "minecraft:polished_blackstone_bricks": (37, 35, 45),
    "minecraft:obsidian": (23, 17, 39), "minecraft:crying_obsidian": (73, 35, 103),
    "minecraft:blackstone": (26, 24, 32), "minecraft:polished_blackstone": (43, 39, 50),
    "minecraft:bone_block": (213, 207, 183), "minecraft:calcite": (225, 223, 212),
    "minecraft:smooth_quartz": (236, 235, 226), "minecraft:quartz_block": (218, 216, 207),
    "minecraft:basalt": (66, 70, 78), "minecraft:soul_lantern": (57, 179, 205),
}


def render(path: Path) -> None:
    scale = 13
    # isometric projection, camera looking from the open south-east
    out_w = int((W + D) * scale * 0.88) + 180
    out_h = int((W + D) * scale * 0.58 + H * scale) + 130
    im = Image.new("RGB", (out_w, out_h), (8, 13, 24))
    draw = ImageDraw.Draw(im)
    ox, oy = out_w // 2, 232
    # paint top, left, right faces in depth order
    ordered = sorted(blocks.items(), key=lambda q: (q[0][0] + q[0][2], q[0][1], q[0][0]))
    def proj(x, y, z):
        return (ox + (x - z) * scale * .72, oy + (x + z) * scale * .38 - y * scale * .78)
    for (x, y, z), (name, _props) in ordered:
        # Studio cutaway: omit only the solid crown cap so the arena's complete
        # placed interior remains visible from this exterior isometric view.
        if name == "minecraft:deepslate_tiles" and y >= 18:
            continue
        # Remove the near east wall in the cutaway view so the throne and rear
        # skull relief read clearly through the actual structure's interior.
        if x >= W - 2 and 2 <= z < D - 2 and y >= 3:
            continue
        col = COLORS.get(name, (72, 78, 90))
        p1 = proj(x, y + 1, z); p2 = proj(x + 1, y + 1, z); p3 = proj(x + 1, y + 1, z + 1); p4 = proj(x, y + 1, z + 1)
        top = [p1, p2, p3, p4]
        left = [p1, p4, proj(x, y, z + 1), proj(x, y, z)]
        right = [p1, p2, proj(x + 1, y, z), proj(x, y, z)]
        shade = lambda a, k: tuple(max(0, min(255, int(v * k))) for v in a)
        draw.polygon(right, fill=shade(col, .65)); draw.polygon(left, fill=shade(col, .82)); draw.polygon(top, fill=col)
    # Crop unused viewport while retaining a calm title margin.
    bg = (8, 13, 24)
    bbox = im.getbbox()
    # getbbox sees the background too; derive a tight box from non-background pixels.
    mask = Image.new("L", im.size); m = ImageDraw.Draw(mask)
    m.rectangle((0, 0, out_w - 1, out_h - 1), fill=0)
    px = im.load(); mp = mask.load()
    for yy in range(out_h):
        for xx in range(out_w):
            if px[xx, yy] != bg: mp[xx, yy] = 255
    bbox = mask.getbbox() or (0, 0, out_w, out_h)
    l, t, r, b = bbox
    im = im.crop((max(0, l - 44), max(0, t - 74), min(out_w, r + 44), min(out_h, b + 40)))
    draw = ImageDraw.Draw(im)
    draw.rectangle((18, 14, 455, 59), fill=(9, 15, 27))
    draw.text((31, 21), "ASHEN WINTER  /  THE ASH REGENT", fill=(222, 229, 232))
    draw.text((31, 40), "FROSTBONE CAVERN  •  49 × 25 × 37", fill=(107, 186, 210))
    path.parent.mkdir(parents=True, exist_ok=True); im.save(path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=ROOT / "generated")
    args = parser.parse_args(); out = args.out.resolve(); build()
    payload = nbt_bytes()
    source = ROOT / "src/main/resources/data/ashen_winter/structures/winter_arena.nbt"
    source.parent.mkdir(parents=True, exist_ok=True); source.write_bytes(payload)
    pack = out / "ashen-winter-datapack"
    struct = pack / "data/ashen_winter/structures/winter_arena.nbt"
    struct.parent.mkdir(parents=True, exist_ok=True); struct.write_bytes(payload)
    mcmeta = {"pack": {"pack_format": PACK_FORMAT, "description": "Ashen Winter — Ash Regent arena (Java 1.20.4)"}}
    (pack / "pack.mcmeta").write_text(json.dumps(mcmeta, indent=2) + "\n")
    (out / "winter_arena.nbt").write_bytes(payload)
    with zipfile.ZipFile(out / "ashen-winter-datapack.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file in sorted(pack.rglob("*")):
            if file.is_file():
                info=zipfile.ZipInfo(file.relative_to(pack).as_posix())
                zf.writestr(info,file.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
    render(out / "winter_arena_preview.png")
    manifest = {"minecraft_java": "1.20.4", "data_version": DV, "pack_format": PACK_FORMAT,
                "dimensions": [W, H, D], "block_count": len(blocks), "palette_count": len(set(blocks.values())),
                "structure_sha256": hashlib.sha256(payload).hexdigest(), "safe_player_spawn_local": [24, 1, 30],
                "boss_throne_local": [24, 3, 9], "boss_spawn_local": [24, 1, 18],
                "placement_origin": "northwest bottom corner; x east, z south; entrance at z=36"}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__": main()
