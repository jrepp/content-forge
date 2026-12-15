#!/usr/bin/env python3
# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Author faceted witch rigs, pixel layers and retained texture recipes into a new directory."""

import base64
import json
from math import cos, dist, radians, sin
from pathlib import Path
import struct
import sys
import uuid
import zlib

WITCHES = {
    "reedwife": ("#415644", "#847044", "#a1be53"),
    "tallow_aunt": ("#5b3c31", "#dbac69", "#fff0a5"),
    "briar_midwife": ("#503729", "#778045", "#bd559b"),
    "glass_widow": ("#302f55", "#88b7c4", "#d5e5f2"),
    "bellweather": ("#321f35", "#8f293a", "#df7890"),
    "housewalker": ("#354555", "#826b55", "#8de0e1"),
    "mother_midnight": ("#29203c", "#6e3c77", "#ed82bd"),
}
TOOLS = {
    "snuffer": "#e6af67", "unpicker": "#8cad64", "trueglass": "#92d3e5",
    "mute_bobbin": "#c1ab81", "hobble": "#836854", "dawn_spindle": "#e2a177",
    "midnight_crown": "#dc7dbc", "everfull_kettle": "#5dc3b2",
}
INGREDIENTS = {
    "reed_wick": "#a1be53", "cold_tallow": "#dbac69", "heart_knot": "#bd559b",
    "silvered_tear": "#92d3e5", "silent_tongue": "#e8ab57", "threshold_key": "#d29958",
}
CLIPS = {"idle": 40, "walk": 20, "drink": 32, "throw": 24, "signature": 80,
         "break_ward": 12, "hurt": 6, "death": 20}


def rgb(code):
    return bytes.fromhex(code.lstrip("#"))


def shade(color, delta):
    return bytes(max(0, min(255, value + delta)) for value in color)


def png(width, height, pixels):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    rows = b"".join(b"\0" + pixels[i:i + width * 4] for i in range(0, len(pixels), width * 4))
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


class Rig:
    def __init__(self, name, size):
        self.name = name
        self.size = size
        self.texel_scale = 2 if name in WITCHES else 1
        self.pixels = bytearray(bytes((32, 25, 30, 255)) * (size * size))
        self.x = self.y = self.row = 0
        self.groups = {}
        self.elements = []
        self.animations = []
        self.paint_records = []
        self.base_pixels = bytearray(self.pixels)
        self.detail_pixels = bytearray(size*size*4)

    def uid(self, label):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"content-forge/seven-kettles/{self.name}/{label}"))

    def group(self, name, origin, parent=None, rotation=(0, 0, 0)):
        uid = self.uid("bone/" + name)
        node = {"uuid": uid, "isOpen": True, "children": []}
        fields = {"uuid": uid, "name": name, "origin": origin, "rotation": rotation,
                  "export": True, "visibility": True}
        self.groups[name] = fields, node
        if parent:
            self.groups[parent][1]["children"].append(node)

    def cube(self, parent, name, start, size, color, motif=None):
        w,h,d=(max(1,round(value*self.texel_scale)) for value in size)
        area_w, area_h = 2 * (w + d), h + d
        if self.x + area_w > self.size:
            self.x, self.y, self.row = 0, self.y + self.row, 0
        assert self.y + area_h <= self.size, (self.name, name)
        u, v = self.x, self.y
        self.x += area_w
        self.row = max(self.row, area_h)
        faces = {"east": (u, v+d, d, h), "north": (u+d, v+d, w, h),
                 "west": (u+d+w, v+d, d, h), "south": (u+2*d+w, v+d, w, h),
                 "up": (u+d, v, w, d), "down": (u+d+w, v, w, d)}
        palette = rgb(color)
        self.paint_records.append({"cube": name, "bone": parent, "color": color, "motif": motif,
            "faces": {face: list(rect) for face,rect in faces.items()}})
        for face, (fx, fy, fw, fh) in faces.items():
            for y in range(fh):
                for x in range(fw):
                    face_shade = {"north":0,"east":-5,"west":-10,"south":-13,"up":8,"down":-18}[face]
                    base_pixel = shade(palette,face_shade)
                    grain = (7 * x + 11 * y + x*y) % 7 - 3
                    border = -8 if y == fh - 1 else 0
                    pixel = shade(palette, grain + border + face_shade)
                    if motif == "weave" and ((x + 2*y) % 7 == 0 or y == fh - 2):
                        pixel = shade(palette, 19)
                    if motif == "trim" and 0 < y < 3:
                        pixel = shade(palette, 28)
                    if motif == "face" and face == "north":
                        if y == 2 and x in (1, fw - 2):
                            pixel = rgb("#eed895")
                        if y == 3 and x in (1, fw - 2):
                            pixel = rgb("#242036")
                        if y == fh - 2 and x in (fw // 2 - 1, fw // 2):
                            pixel = shade(palette, -30)
                    if motif == "leaf" and (x == fw//2 or (x-y)%5==0):pixel = shade(palette,23)
                    if motif == "runes" and (x in (1,fw-2) and y%4<2 or y==fh//2 and x%3==0):pixel = shade(palette,44)
                    if motif == "stars" and (x*11+y*7)%31==0:pixel = rgb("#f2d7f2")
                    if motif == "glass" and x == 1 and 0 < y < fh - 1:
                        pixel = shade(palette, 50)
                    i = ((fy + y) * self.size + fx + x) * 4
                    self.base_pixels[i:i+4] = base_pixel+b"\xff"
                    self.pixels[i:i+4] = pixel + b"\xff"
                    if pixel != base_pixel:self.detail_pixels[i:i+4] = pixel+b"\xff"
        uid = self.uid("cube/" + name)
        fields = {"uuid": uid, "name": name, "type": "cube", "from": start,
                  "to": [a + b for a, b in zip(start, size)], "origin": start,
                  "box_uv": self.name not in WITCHES, "uv_offset": [u, v], "export": True, "autouv": 0,
                  "faces": {face: {"uv": [x, y, x+w, y+h], "texture": 0}
                            for face, (x,y,w,h) in faces.items()}}
        self.elements.append(fields)
        self.groups[parent][1]["children"].append(uid)

    def clip(self, name, length, channels, loop=False):
        animators = {}
        for (bone, channel), frames in channels.items():
            uid = self.groups[bone][0]["uuid"]
            animator = animators.setdefault(uid, {"name": bone, "type": "bone", "keyframes": []})
            for tick, value in frames:
                animator["keyframes"].append({
                    "channel": channel, "time": tick / 20, "interpolation": "linear",
                    "uuid": self.uid(f"clip/{name}/{bone}/{channel}/{tick}"),
                    "data_points": [dict(zip("xyz", map(str, value)))]
                })
        self.animations.append({"uuid": self.uid("clip/" + name), "name": f"animation.{self.name}.{name}",
                                "loop": "loop" if loop else "once", "length": length / 20,
                                "snapping": 20, "animators": animators})

    def write(self, root):
        category = "entities" if self.name in WITCHES else "gear"
        root = root/category/self.name
        root.mkdir(parents=True)
        textures = root/"textures"
        textures.mkdir()
        texture = png(self.size, self.size, self.pixels)
        (textures / f"{self.name}.png").write_bytes(texture)
        (textures/"base.png").write_bytes(png(self.size,self.size,self.base_pixels))
        (textures/"details.png").write_bytes(png(self.size,self.size,self.detail_pixels))
        (root/"texture-recipe.json").write_text(json.dumps({"schema":1,"producer":"tools/author-rigs.py",
            "size":[self.size,self.size],"layers":["textures/base.png","textures/details.png"],
            "composite":f"textures/{self.name}.png","composition":"details alpha-over base; opaque nearest-neighbor pixel art",
            "regions":self.paint_records},indent=2)+"\n")
        source = {
            "meta": {"format_version": "5.0", "model_format": "bedrock", "box_uv": True},
            "name": self.name, "model_identifier": self.name,
            "resolution": {"width": self.size, "height": self.size},
            "elements": self.elements, "groups": [group for group, _ in self.groups.values()],
            "outliner": [self.groups["root"][1]], "animations": self.animations,
            "textures": [{"name": self.name, "id": "0", "uuid": self.uid("atlas"),
                          "width": self.size, "height": self.size, "uv_width": self.size,
                          "uv_height": self.size, "internal": True,
                          "source": "data:image/png;base64," + base64.b64encode(texture).decode()}],
        }
        (root / "model.bbmodel").write_text(json.dumps(source, separators=(",", ":")) + "\n")


def witch(name, colors):
    robe, hat, accent = colors
    rig = Rig(name, 1024 if name == "mother_midnight" else 512)
    scale = 3 if name == "mother_midnight" else 1

    def vector(value):
        return tuple((component + (6 if name == "housewalker" and axis == 1 else 0)) * scale for axis,component in enumerate(value))

    def group(name, origin, parent=None, rotation=(0, 0, 0)):
        rig.group(name, (0,0,0) if name == "root" else vector(origin), parent, rotation)

    def box(parent, name, start, size, color, motif=None):
        rig.cube(parent, name, vector(start), tuple(component*scale for component in size), color, motif)

    if scale == 3:
        rig = Rig(name, 1024)
    group("root", (0, 0, 0))
    group("torso", (0, 14, 0), "root")
    group("head", (0, 22, 0), "torso")
    group("hat", (0, 26, 0), "head")
    group("skirt", (0, 15, 0), "root")
    box("torso", "bodice", (-4, 13, -2), (8, 9, 5), robe, "weave")
    box("torso", "apron", (-3, 10, -5 if name=="briar_midwife" else -4), (6, 7, 1), hat, "runes" if name == "bellweather" else "trim")
    skin={"briar_midwife":"#768265","glass_widow":"#9ba1c1","bellweather":"#a2776e","housewalker":"#a7836b","mother_midnight":"#8d79ad"}.get(name,"#9b755e")
    box("head", "face", (-3, 22, -3), (6, 5, 6), skin, "face")
    box("head", "hooked_nose", (-1, 23, -5), (2, 3, 2), skin)
    box("hat", "brim", (-7, 27, -5), (14, 1, 10), hat, "trim")
    box("hat", "crown", (-4, 28, -3), (8, 4, 7), hat, "weave")
    box("skirt", "overcoat", (-5, 7, -3), (10, 8, 7), robe, "weave")
    for side, sign in (("right", -1), ("left", 1)):
        arm, hand, leg = (f"{part}_{side}" for part in ("arm", "hand", "leg"))
        x = -7 if sign < 0 else 4
        group(arm, (sign*5, 21, 0), "torso")
        group(hand, (sign*6, 13, 0), arm)
        group(leg, (sign*2, 10, 0), "root")
        box(arm, side+"_sleeve", (x, 13, -2), (3, 8, 4), robe, "trim")
        box(hand, side+"_fingers", (x, 11, -2), (3, 2, 4), skin)
        box(leg, side+"_stocking", (-4 if sign < 0 else 1, 2, -1), (3, 8, 3), "#423943", "weave")
        box(leg, side+"_boot", (-4 if sign < 0 else 1, 0, -3), (3, 2, 5), "#332c2e")
    group("bottle", (-6, 13, -2), "hand_right")
    box("bottle", "brew", (-7, 11, -6), (3, 4, 3), accent, "glass")
    box("bottle", "stopper", (-6, 15, -4), (1, 2, 1), "#c19a61")
    group("focus", (6, 13, 0), "hand_left")
    signature = "focus"
    if name == "reedwife":
        group("reed_brim", (0, 29, 0), "hat", (0, 0, -16))
        box("reed_brim", "bent_reed", (0, 29, -2), (8, 2, 5), accent, "weave")
        box("hat", "reed_cone", (-2, 32, -2), (4, 3, 4), hat)
        box("torso","patchwork_shawl_left",(-8,19,1),(5,4,4),hat,"weave")
        for i,x in enumerate((-3,0,3)):box("torso",f"belt_bottle_{i}",(x,12,-5),(1,2,1),accent,"glass")
        signature = "bottle"
    elif name == "tallow_aunt":
        group("candles", (0, 28, 0), "hat")
        box("hat", "wax_cone", (-2, 31, -2), (4, 7, 4), hat)
        for i, x in enumerate((-6, 0, 5)):
            box("candles", f"wax_{i}", (x, 28, -4), (1, 3+i, 1), accent)
        box("skirt","wax_mantle",(-8,6,0),(16,8,6),hat,"trim")
        for i,x in enumerate((-7,-4,3,6)):box("torso",f"wax_drip_{i}",(x,15,-5),(1,5+i%2,1),accent)
        box("hat","candle_spire",(-1,38,-1),(2,5,2),accent)
        signature = "candles"
    elif name == "briar_midwife":
        group("heart_root", (6, 13, -1), "focus")
        box("heart_root", "heart_knot", (5, 10, -6), (4, 4, 3), accent, "weave")
        box("skirt", "basket", (-8, 6, -4), (16, 6, 9), hat, "weave")
        for side,sign in (("left",-1),("right",1)):
            box("hat",side+"_antler_stem",(sign*5,29,0),(2,9,2),"#5e4937","weave")
            box("hat",side+"_antler_branch",(-10 if sign<0 else 4,34,-0.5),(8,2,3),"#5e4937")
            box("hat",side+"_antler_tine",(-9 if sign<0 else 9,36,0),(1,4,1),accent,"leaf")
            box("torso",side+"_leaf_mantle",(-9 if sign<0 else 6,17,0),(3,7,5),hat,"leaf")
        for i,x in enumerate((-5,-2,2,5)):box("skirt",f"root_tassel_{i}",(x,2,4),(1,8,2),"#5e4937","weave")
        signature = "heart_root"
    elif name == "glass_widow":
        group("veil", (0, 27, 0), "hat")
        for i, x in enumerate((-6.5, 5.5)):
            box("veil", f"veil_{i}", (x, 20, -3), (1, 7, 6), accent, "glass")
        box("hat", "reverse_brim", (-5, 31, 3), (10, 2, 7), robe)
        for side,sign in (("left",-1),("right",1)):
            box("veil",side+"_long_veil",(-7 if sign<0 else 6,7,3),(1,19,5),robe,"stars")
            box("veil",side+"_mirror_wing",(-10 if sign<0 else 7,22,0),(3,7,2),accent,"glass")
        box("hat","crescent_tip_left",(-3,32,-2),(1,5,1),accent)
        box("hat","crescent_tip_right",(2,32,-2),(1,5,1),accent)
        signature = "veil"
    elif name == "bellweather":
        group("clapper", (0, 14, -2), "torso")
        box("clapper", "bell_tongue", (-1, 8, -6), (2, 7, 2), accent)
        box("skirt", "bell_hem", (-8, 5, -5), (16, 4, 10), hat, "trim")
        for i,x in enumerate((-6,5)):
            box("hat",f"ritual_horn_{i}",(x,28,-1),(1,10,2),hat,"runes")
            box("torso",f"blood_stole_{i}",(x,10,3),(1,14,2),hat,"runes")
        for side,x in (("left",-9),("right",7)):
            group("blood_orbit_"+side,(x,16,-2),"torso")
            box("blood_orbit_"+side,side+"_blood_vial",(x,15,-3),(2,4,2),accent,"glass")
        box("torso","ritual_sash",(-4,18,-5),(8,2,1),hat,"runes")
        signature = "clapper"
    elif name == "housewalker":
        group("planted_foot", (-2, 2, 0), "leg_right")
        box("planted_foot", "iron_sole", (-5, -1, -4), (5, 2, 7), accent)
        box("hat", "cabin", (-6, 30, -4), (12, 7, 9), hat, "weave")
        box("hat", "roof", (-7, 37, -5), (14, 2, 11), robe)
        box("hat", "chimney", (3, 39, 1), (2, 3, 2), accent)
        for side,x in (("left",-3),("right",2)):
            rig.cube("leg_"+("right" if side=="left" else "left"),side+"_chimney_stilt",(x,0,0),(1,9,1),"#27353f","runes")
        box("torso","storm_mantle",(-8,18,3),(16,5,4),robe,"runes")
        box("hat","lightning_rod",(-1,39,0),(1,8,1),accent,"glass")
        signature = "planted_foot"
    else:
        group("village", (0, 33, 0), "hat")
        for index, (x,z) in enumerate(((-9,-5),(1,-9),(8,-5),(8,4),(0,8),(-9,4))):
            group(f"roof_{index+1}", (x, 34, z), "village")
            box(f"roof_{index+1}", f"home_{index+1}", (x-1, 33, z-1), (3, 2, 3), hat, "weave")
            box(f"roof_{index+1}", f"eave_{index+1}", (x-2, 35, z-2), (5, 1, 5), accent, "trim")
        group("cauldron", (0, 35, 0), "hat")
        box("cauldron", "rim", (-4, 35, -4), (8, 2, 8), robe, "trim")
        box("cauldron", "brew_surface", (-3, 37, -3), (6, 1, 6), accent, "glass")
        box("skirt", "night_train", (-7, 5, -4), (14, 4, 13), hat, "trim")
        box("skirt","cosmic_train",(-11,2,4),(22,9,8),robe,"stars")
        for i,x in enumerate((-9,7)):
            box("torso",f"constellation_mantle_{i}",(x,16,0),(2,11,6),hat,"stars")
        signature = "village"
    # Smaller authored planes and stepped forms retain a faceted silhouette at close range.
    # The atlas uses per-face UVs so sub-unit geometry retains deliberate pixel density.
    for side,sign in (("right",-1),("left",1)):
        x=-7 if sign<0 else 4
        for i in range(4):
            box("arm_"+side,f"{side}_sleeve_fold_{i}",(x-.15,14+i*1.45,-2.28-i*.018),(3.3,.35,.3),hat,"weave")
        for i in range(3):
            box("hand_"+side,f"{side}_finger_joint_{i}",(x+.33+i*.85,10.3,-2.45),(0.55,2.4,.6),skin)
            box("hand_"+side,f"{side}_finger_nail_{i}",(x+.35+i*.85,10.4,-2.51),(.4,.45,.08),"#c8b39c")
        for i in range(3):
            box("leg_"+side,f"{side}_boot_lace_{i}",(-3.7 if sign<0 else 1.3,.45+i*.45,-3.22),(2.4,.18,.25),hat,"trim")
        box("head",side+"_cheek_plane",(-2.9 if sign<0 else 1.45,22.35,-3.32),(1.45,1.8,.4),skin)
        box("head",side+"_brow_plane",(-2.45 if sign<0 else 1.05,25.4,-3.4),(1.4,.4,.45),hat)
        box("head",side+"_ear_plane",(-3.65 if sign<0 else 3.05,23.1,-.5),(.65,1.6,1.1),skin)
    # Pleats and a stepped collar model the cloth instead of relying on flat noise.
    for i in range(6):
        box("skirt",f"coat_pleat_{i}",(-4.7+i*1.58,7.3,-3.32-i*.012),(1.2,6.7,.34),robe,"weave")
        box("skirt",f"hem_stitch_{i}",(-4.55+i*1.58,7.05,-3.42-i*.012),(.85,.4,.12),hat,"trim")
    for i in range(4):
        box("torso",f"bodice_clasp_{i}",(-.3,17.2+i*1.05,-2.4),(.6,.5,.45),accent,"trim")
    for i,x in enumerate((-3.7,-2.5,1.5,2.7)):
        box("torso",f"shoulder_collar_{i}",(x,21.1,-2.35),(1.05,.6,.5),hat,"trim")
    for i in range(12):
        x=-6.2+i*1.05
        for edge,z in (("front",-5.04),("back",4.44)):
            box("hat",f"brim_{edge}_facet_{i}",(x,27.62,z),(.99,.42,.6),hat,"trim")
    for i in range(8):
        z=-3.9+i*1.05
        for edge,x in (("left",-7.04),("right",6.44)):
            box("hat",f"brim_{edge}_facet_{i}",(x,27.64,z),(.6,.4,.99),hat,"trim")
    # Neck and heel facets give the held bottle a readable stepped profile.
    for i,(x,z) in enumerate(((-7.2,-6.15),(-4.1,-6.15))):
        box("bottle",f"bottle_corner_{i}",(x,11.45,z),(.3,3.1,.4),accent,"glass")
    box("bottle","bottle_neck",(-6.45,14.8,-4.9),(1.8,.55,1.8),hat,"trim")
    if name=="briar_midwife":
        for side,sign in (("left",-1),("right",1)):
            for i in range(6):
                box("hat",f"{side}_antler_leaf_{i}",(sign*(5.4+i*.6),30.3+i*1.25,-.85),(1.2,.5,.8),accent,"leaf")
    if name=="bellweather":
        for side,x in (("left",-9),("right",7)):
            for i in range(3):box("blood_orbit_"+side,f"{side}_vial_band_{i}",(x-.15,15.4+i*1.1,-3.15),(2.3,.25,2.3),hat,"runes")
    if name=="mother_midnight":
        for index,(x,z) in enumerate(((-9,-5),(1,-9),(8,-5),(8,4),(0,8),(-9,4))):
            for j in range(3):box(f"roof_{index+1}",f"village_window_{index}_{j}",(x-.8+j*.8,33.6,z-1.16),(.5,.7,.2),accent,"glass")
    animate_witch(rig, signature, scale)
    return rig


ZERO = (0, 0, 0)


def recover(length, *frames):
    return [(0, ZERO), *frames, (length, ZERO)]


def hover_walk(name):
    midnight = name == "mother_midnight"
    height = (5, 8, 6, 4, 5) if midnight else (2, 3.4, 2.4, 1.4, 2)
    trailing = "village" if midnight else "veil"
    return {
        ("root", "position"): [(tick, (0, y, 0)) for tick, y in zip(range(0, 21, 5), height)],
        ("torso", "rotation"): [(0, (5, 0, -5)), (5, (7, 2, 0)), (10, (5, 0, 5)),
                                (15, (3, -2, 0)), (20, (5, 0, -5))],
        ("skirt", "rotation"): [(0, (-8, -4, 4)), (5, (-13, 0, 1)), (10, (-9, 4, -4)),
                                (15, (-5, 0, -1)), (20, (-8, -4, 4))],
        (trailing, "rotation"): [(0, (3, -8, -5)), (5, (-1, -3, -2)), (10, (-4, 7, 4)),
                                 (15, (0, 3, 1)), (20, (3, -8, -5))],
        ("leg_right", "rotation"): [(0, (-12, 0, -4)), (10, (-18, 2, -5)), (20, (-12, 0, -4))],
        ("leg_left", "rotation"): [(0, (-19, -2, 5)), (10, (-11, 0, 4)), (20, (-19, -2, 5))],
    }


def drink_motion():
    # Fold the wrist inward with the collar raised and the bottle tipped toward
    # the lips. The sip peaks in the middle third, leaving time to lower the arm.
    return {
        ("arm_right", "rotation"): recover(32, (4, (14, -2, -2)), (8, (58, -16, -7)),
            (13, (87, -27, -11)), (16, (87, -27, -11)), (19, (86, -26, -11)),
            (23, (65, -18, -9)), (28, (24, -5, -3))),
        ("hand_right", "rotation"): recover(32, (7, (0, 0, -4)), (13, (0, 0, -25)),
            (17, (0, 0, -25)), (20, (0, 0, -23)), (26, (0, 0, -8))),
        ("bottle", "rotation"): recover(32, (8, (2, 0, -3)), (13, (6, 3, -20)),
            (16, (8, 3, -21)), (19, (7, 3, -20)), (24, (3, 2, -10))),
        ("head", "rotation"): recover(32, (8, (4, -3, -1)), (13, (0, 0, 0)),
            (18, (-3, 0, 0)), (22, (2, 1, 0)), (27, (1, 0, 0))),
    }


def signature_motion(rig, focus):
    # The tell gathers until the server's release at tick 60. Each prop gets
    # its own arc, while the body carries the tell through to recovery.
    focus_poses = {
        "bottle": ((-15, -6, 13), (11, 18, 17), (29, -19, -21)),
        "candles": ((-8, 13, 5), (9, -14, -7), (-15, 0, 10)),
        "heart_root": ((-24, 10, 11), (8, 17, -18), (35, -9, 13)),
        "veil": ((-9, 19, -11), (14, -23, 15), (-22, 28, -17)),
        "clapper": ((-15, 0, -27), (13, 0, 23), (-18, 0, -32)),
        "planted_foot": ((-12, 0, 4), (11, 8, -5), (-16, 0, 1)),
        "village": ((-8, 19, -5), (11, 36, 7), (-14, 58, -6)),
    }
    gather, draw, release = focus_poses[focus]
    arm = "arm_right" if focus == "bottle" else "arm_left"
    side = -1 if arm == "arm_right" else 1
    channels = {
        (focus, "rotation"): recover(80, (8, (3, 4, 5)), (24, gather), (39, draw),
            (51, gather), (56, tuple(round(v * .55, 2) for v in release)), (60, release),
            (66, tuple(round(v * .65, 2) for v in release)), (73, (4, 2, -5))),
        (arm, "rotation"): recover(80, (10, (17, -6 * side, -9 * side)),
            (25, (48, 6 * side, 16 * side)), (41, (59, -8 * side, 26 * side)),
            (52, (38, -13 * side, 23 * side)), (56, (52, -10 * side, 16 * side)),
            (60, (79, 6 * side, 8 * side)), (65, (68, 9 * side, 5 * side)),
            (73, (21, 4 * side, 2 * side))),
        ("torso", "rotation"): recover(80, (12, (-6, -9 * side, -4 * side)),
            (26, (3, 9 * side, 6 * side)), (41, (6, 4 * side, 4 * side)),
            (53, (-11, -12 * side, -5 * side)), (60, (13, 9 * side, 4 * side)),
            (69, (5, 4 * side, 1 * side))),
        ("head", "rotation"): recover(80, (15, (4, -9 * side, 3 * side)),
            (32, (-3, 4 * side, -2 * side)), (49, (6, -7 * side, 4 * side)),
            (60, (-7, 4 * side, 0)), (68, (2, 2 * side, -1 * side))),
    }
    if rig.name in {"glass_widow", "mother_midnight"}:
        height = 6 if rig.name == "mother_midnight" else 2.5
        channels[("root", "position")] = recover(80, (15, (0, height, 0)),
            (31, (0, height * .7, 0)), (47, (0, height * 1.4, 0)),
            (55, (0, height * .85, 0)), (60, (0, height * 1.6, 0)), (68, (0, height, 0)))
    return channels


def midnight_specials():
    return {
        "still_bell": (80, {
            ("village", "rotation"): recover(80, (12, (3, -13, 4)), (29, (9, 21, 8)),
                (44, (-8, 39, -8)), (52, (-12, 24, -11)), (60, (13, 53, 9)),
                (69, (6, 33, 4)), (76, (0, 8, 0))),
            ("arm_left", "rotation"): recover(80, (13, (29, -11, -7)), (29, (54, -8, -19)),
                (42, (72, 7, -24)), (53, (51, 14, -31)), (60, (91, 10, -16)),
                (66, (63, 6, -14)), (75, (19, 0, -4))),
            ("torso", "rotation"): recover(80, (16, (-9, -6, 4)), (34, (-3, 10, -5)),
                (49, (-9, -14, 4)), (60, (9, 10, -3)), (70, (2, 3, 0))),
            ("root", "position"): recover(80, (17, (0, 7, 0)), (34, (0, 10, 0)),
                (51, (0, 6, 0)), (60, (0, 13, 0)), (68, (0, 8, 0))),
        }),
        "stitch_dawn": (80, {
            ("cauldron", "rotation"): recover(80, (13, (8, 0, -9)), (26, (16, -18, 9)),
                (43, (-9, 22, 16)), (55, (12, 31, -11)), (60, (30, 17, 13)),
                (69, (13, 8, -5)), (76, (2, 1, 0))),
            ("arm_left", "rotation"): recover(80, (11, (20, -8, 11)), (24, (63, -12, -12)),
                (38, (47, 12, 28)), (51, (58, -6, -26)), (60, (87, 6, 18)),
                (67, (51, 2, 12)), (74, (15, 0, 2))),
            ("arm_right", "rotation"): recover(80, (11, (23, 10, -12)), (26, (42, -10, 17)),
                (42, (61, 7, -21)), (53, (38, -10, 24)), (60, (81, -6, -17)),
                (68, (44, -3, -9)), (76, (9, 0, 0))),
            ("skirt", "rotation"): recover(80, (18, (-6, -8, 4)), (32, (-9, 7, -4)),
                (48, (-7, -10, 5)), (60, (-14, 7, -4)), (71, (-4, 2, 1))),
            ("root", "position"): recover(80, (15, (0, 5, 0)), (29, (0, 9, 0)),
                (50, (0, 5, 0)), (60, (0, 14, 0)), (70, (0, 6, 0))),
        }),
        "ascend": (40, {
            ("root", "position"): recover(40, (4, (0, -1, 0)), (9, (0, 3, 0)),
                (14, (0, 11, 0)), (20, (0, 19, 0)), (24, (0, 21, 0)),
                (29, (0, 17, 0)), (34, (0, 7, 0)), (38, (0, 1, 0))),
            ("torso", "rotation"): recover(40, (5, (6, 0, 0)), (14, (-9, -6, -3)),
                (22, (-13, 4, 3)), (29, (-5, 7, 4)), (35, (4, 2, 0))),
            ("skirt", "rotation"): recover(40, (7, (3, 0, 0)), (16, (-16, -4, 2)),
                (24, (-21, 1, -3)), (31, (-8, 5, -1)), (36, (2, 0, 0))),
            ("village", "rotation"): recover(40, (9, (3, -10, -4)), (18, (-9, 12, 6)),
                (26, (-4, 24, -5)), (33, (4, 11, 3)), (38, (0, 3, 0))),
            ("arm_left", "rotation"): recover(40, (8, (8, 0, 10)), (17, (31, -5, 26)),
                (24, (46, -9, 39)), (30, (35, -4, 24)), (37, (9, 0, 6))),
            ("arm_right", "rotation"): recover(40, (7, (8, 0, -12)), (16, (29, 5, -28)),
                (25, (50, 9, -36)), (31, (31, 4, -22)), (36, (8, 0, -5))),
        }),
    }


def sample(frames, tick):
    for (start, a), (end, b) in zip(frames, frames[1:]):
        if tick <= end:
            blend = (tick - start) / (end - start)
            return tuple(x + (y - x) * blend for x, y in zip(a, b))
    return frames[-1][1]


def rotate(point, angles):
    # Blockbench's Bedrock bones use ZYX Euler order.
    x, y, z = point
    a, b, c = map(radians, angles)
    y, z = y * cos(a) - z * sin(a), y * sin(a) + z * cos(a)
    x, z = x * cos(b) + z * sin(b), -x * sin(b) + z * cos(b)
    return x * cos(c) - y * sin(c), x * sin(c) + y * cos(c), z


def validate_witch_motion(rig, name, length, channels, scale):
    def require(condition, issue):
        if not condition:
            raise ValueError(f"{rig.name}/{name}: {issue}")

    for (bone, channel), frames in channels.items():
        ticks = [tick for tick, _ in frames]
        require(ticks == sorted(set(ticks)) and ticks[0] == 0 and ticks[-1] == length,
                f"{bone}/{channel} needs ordered, unique keys spanning the clip")
        if name in {"walk", "idle"}:
            require(frames[0][1] == frames[-1][1], f"{bone}/{channel} loop seam")
    if name not in {"drink", "signature", "still_bell", "stitch_dawn", "ascend", "walk"}:
        return
    if name != "walk":
        require(all(frames[-1][1] == ZERO for frames in channels.values()), "missing recovery")
        for (bone, channel), frames in channels.items():
            limit = 15 if channel == "rotation" else 2
            require(all(dist(a, b)/(end-start) <= limit for (start, a), (end, b) in zip(frames, frames[1:])),
                    f"{bone}/{channel} moves too far in one tick")
        last_motion = 0
        for tick in range(1, length + 1):
            if any(dist(sample(frames, tick), sample(frames, last_motion)) >= .5 for frames in channels.values()):
                last_motion = tick
            require(tick - last_motion < 8, f"pose stops moving near tick {tick}")
    if name == "drink":
        stopper = next(cube for cube in rig.elements if cube["name"] == "stopper")
        face = next(cube for cube in rig.elements if cube["name"] == "face")
        cap = tuple((a + b)/2 for a, b in zip(stopper["from"], stopper["to"]))
        cap = (cap[0], stopper["to"][1], cap[2])
        lips = (0, face["from"][1] + .85 * scale, face["from"][2] - .9 * scale)
        for tick in range(13, 20):
            tip = cap
            for bone in ("bottle", "hand_right", "arm_right"):
                pivot = rig.groups[bone][0]["origin"]
                angles = sample(channels[(bone, "rotation")], tick)
                offset = rotate(tuple(a - b for a, b in zip(tip, pivot)), angles)
                tip = tuple(a + b for a, b in zip(pivot, offset))
            require(dist(tip, lips) <= 1.2 * scale, f"bottle cap misses lips at tick {tick}")
    if name == "ascend" or (name == "walk" and rig.name in {"glass_widow", "mother_midnight"}):
        heights = [value[1] for _, value in channels[("root", "position")]]
        minimum = 5 * scale if name == "ascend" else .7 * scale
        require(max(heights) - min(heights) >= minimum, "root needs visible vertical travel")
        if name == "walk":
            require(min(heights) > 0, "hover walk touches ground")
            require(any(len(set(value for _, value in frames)) >= 3
                        for (bone, channel), frames in channels.items()
                        if bone in {"skirt", "village", "veil"} and channel == "rotation"),
                    "hover walk needs secondary motion")


def animate_witch(rig, signature, scale):
    name = rig.name
    for clip, length in CLIPS.items():
        if clip == "idle":
            channels = {("head", "rotation"): recover(40, (20, (1, 5, 2)))}
            if name in {"glass_widow", "mother_midnight"}:
                channels[("root", "position")] = [(0, (0, 1 * scale, 0)),
                    (20, (0, 2 * scale, 0)), (40, (0, 1 * scale, 0))]
                trailing = "veil" if name == "glass_widow" else "village"
                channels[(trailing, "rotation")] = [(0, (0, -8, -3)), (20, (0, 8, 3)), (40, (0, -8, -3))]
            if name == "bellweather":
                for side, sign in (("left", -1), ("right", 1)):
                    channels[("blood_orbit_" + side, "position")] = recover(40, (20, (sign, 1, -1)))
        elif clip == "walk":
            if name in {"glass_widow", "mother_midnight"}:
                channels = hover_walk(name)
            else:
                stride = {"tallow_aunt": 12, "briar_midwife": 8, "housewalker": 48}.get(name, 22)
                channels = {(f"leg_{side}", "rotation"): [(0, (stride * sign, 0, 0)),
                    (10, (-stride * sign, 0, 0)), (20, (stride * sign, 0, 0))]
                    for side, sign in (("right", 1), ("left", -1))}
        elif clip == "drink":
            channels = drink_motion()
        elif clip == "signature":
            channels = signature_motion(rig, signature)
        else:
            bone, peak = {
                "throw": ("arm_right", (-135, 0, 12)), "break_ward": ("torso", (-14, -22, 9)),
                "hurt": ("torso", (12, 0, -9)), "death": ("root", (0, 0, 84)),
            }[clip]
            apex = {"throw": 16, "death": length - 1}.get(clip, length // 2)
            channels = {(bone, "rotation"): [(0, ZERO), (apex, peak), (length, peak if clip == "death" else ZERO)]}
        validate_witch_motion(rig, clip, length, channels, scale)
        rig.clip(clip, length, channels, clip in {"idle", "walk"})
    if name == "mother_midnight":
        for clip, (length, channels) in midnight_specials().items():
            validate_witch_motion(rig, clip, length, channels, scale)
            rig.clip(clip, length, channels)


ITEM_SILHOUETTES = {'reed_wick': ['         #', '        #', '      ###', '      #', '   #####', '   #', ' ##'], 'cold_tallow': ['   ###', '  #####', ' #######', ' #######', '  #####'], 'heart_knot': ['  ##  ##', ' ########', ' ########', '  ######', '   ####', '    ##'], 'silvered_tear': ['     #', '    ###', '   ####', '  #####', '  #####', '   ###'], 'silent_tongue': ['  ###', '   #', '   #', '  ###', ' #####', ' #####', '  ###'], 'threshold_key': ['  ####', ' ##  ##', '  ####', '    #', '    ###', '    #', '    ###'], 'snuffer': ['   ##', '  ####', ' ######', ' ######', '  ####', '   ##', '    ##', '     ##', '      ##'], 'unpicker': ['     ##', '    ##', ' ## ##', ' ####', '  ##', '   ##', '    ##', '     ##', '      ##'], 'trueglass': ['   ####', '  ######', ' ##    ##', ' ##    ##', '  ######', '   ####', '      ##', '       ##'], 'mute_bobbin': ['  ######', '   ####', '   ####', '   ####', '  ######'], 'hobble': [' ##   ##', ' ##   ##', ' ##   ##', ' ## # ##', '  #####', '   ###'], 'dawn_spindle': ['      #', '     ###', '    #####', '     ###', '    ##', '   ##', '  ##', ' ##'], 'midnight_crown': [' #   #   #', ' ##  #  ##', ' ## ### ##', ' #########', '  #######', '  #######'], 'everfull_kettle': ['    ###', '   #####', '  #######', ' ##########', ' #########', '  ########', '   ######']}

def item_icon(name, color):
    silhouettes = ITEM_SILHOUETTES
    shape = silhouettes[name]
    pixels = bytearray(16 * 16 * 4)
    base = rgb(color)
    coordinates = {(x + 2, y + (16 - len(shape)) // 2) for y, row in enumerate(shape)
                   for x, ch in enumerate(row) if ch == "#"}
    for x, y in coordinates:
        highlight = 29 if (x, y-1) not in coordinates else 0
        edge = -29 if (x+1, y) not in coordinates else 0
        at = (y * 16 + x) * 4
        pixels[at:at+4] = shade(base, highlight + edge + (x+y)%4) + b"\xff"
    return png(16, 16, pixels)



def gear(name, color):
    rig = Rig(name, 32)
    rig.group("root", (0,0,0))
    rig.group("focus", (0,9,0), "root")
    palette = {
        "snuffer": ((-3,9,-2),(6,4,4)), "unpicker": ((-4,9,-1),(7,2,2)),
        "trueglass": ((-3,8,-1),(6,6,2)), "mute_bobbin": ((-3,8,-2),(6,3,4)),
        "hobble": ((-4,8,-1),(8,2,2)), "dawn_spindle": ((-3,8,-2),(6,6,4)),
        "midnight_crown": ((-4,5,-4),(8,3,8)), "everfull_kettle": ((-3,3,-3),(6,6,6)),
    }
    if name in ("midnight_crown", "everfull_kettle"):
        rig = Rig(name, 64)
        rig.group("root", (0,0,0))
        rig.group("focus", (0,9,0), "root")
    else:
        rig.cube("root", "handle", (-1,0,-1), (2,9,2), "#6c4d3c", "weave")
    start, size = palette[name]
    rig.cube("focus", "working_end", start, size, color, "glass" if name == "trueglass" else "trim")
    if name == "midnight_crown":
        for index, x in enumerate((-3,0,3)):
            rig.cube("focus", f"point_{index}", (x,8,-3), (1,3,1), "#e8b0d1")
    if name == "everfull_kettle":
        rig.cube("focus", "spout", (3,6,-1), (3,2,2), "#86d9c0")
        rig.cube("focus", "lid", (-3,9,-3), (6,1,6), "#c0a469")
    rig.clip("idle", 40, {("focus","rotation"): [(0,(0,0,0)),(40,(0,0,0))]}, True)
    rig.clip("activate", 12, {("focus","rotation"): [(0,(0,0,0)),(5,(-20,0,15)),(12,(0,0,0))]})
    return rig


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    destination.mkdir()
    for id_, colors in WITCHES.items():
        witch(id_, colors).write(destination)
    for id_, color in TOOLS.items():
        gear(id_, color).write(destination)

    for id_,color in (TOOLS|INGREDIENTS).items():
        folder=destination/"icons"/id_;folder.mkdir(parents=True)
        (folder/"texture.png").write_bytes(item_icon(id_,color))
        (folder/"texture-recipe.json").write_text(json.dumps({"schema":1,"producer":"tools/author-rigs.py",
            "size":[16,16],"color":color,"shape":ITEM_SILHOUETTES[id_],"anchor":[2,"center-y"],
            "edgeShade":-29,"topHighlight":29,"grain":"(x+y)%4","output":"texture.png"},indent=2)+"\n")
    index={"schema":1,"pack":"seven_kettles","entities":{},"gear":{},"icons":{}}
    for id_ in (*WITCHES,*TOOLS):
        category="entities" if id_ in WITCHES else "gear";base=f"{category}/{id_}"
        index[category][id_]={"blockbench":f"{base}/model.bbmodel","atlas":f"{base}/textures/{id_}.png",
            "textureRecipe":f"{base}/texture-recipe.json","textureLayers":[f"{base}/textures/base.png",f"{base}/textures/details.png"]}
    for id_ in (TOOLS|INGREDIENTS):index["icons"][id_]={"texture":f"icons/{id_}/texture.png","recipe":f"icons/{id_}/texture-recipe.json"}
    (destination/"sources.json").write_text(json.dumps(index,indent=2)+"\n")
