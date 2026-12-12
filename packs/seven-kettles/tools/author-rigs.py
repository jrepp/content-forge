#!/usr/bin/env python3
# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Author faceted witch rigs, pixel layers and retained texture recipes into a new directory."""

import base64
import json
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
    zero = (0,0,0)
    for clip, length in CLIPS.items():
        if clip == "idle":
            channels = {("head", "rotation"): [(0, zero), (20, (1,5,2)), (40, zero)]}
            if name in ("glass_widow","mother_midnight"):
                channels[("root","position")]=[(0,zero),(20,(0,1 if scale==1 else 3,0)),(40,zero)]
                channels[("veil" if name=="glass_widow" else "village","rotation")]=[(0,(0,-8,-3)),(20,(0,8,3)),(40,(0,-8,-3))]
            if name=="bellweather":
                for side,sign in (("left",-1),("right",1)):
                    channels[("blood_orbit_"+side,"position")]=[(0,zero),(20,(sign,1,-1)),(40,zero)]
        elif clip == "walk":
            stride={"tallow_aunt":12,"briar_midwife":8,"glass_widow":0,"housewalker":48,"mother_midnight":0}.get(name,22)
            channels = {(f"leg_{side}", "rotation"): [(0,(stride*sign,0,0)), (10,(-stride*sign,0,0)), (20,(stride*sign,0,0))]
                        for side, sign in (("right", 1), ("left", -1))}
        elif clip == "signature":
            channels = {(signature,"rotation"): [(0,zero), (4,(0,0,9)), (20,(-18,15,20)),
                        (59,(-18,15,20)), (60, (30,-20,-25)), (80,zero)],
                        ("arm_left","rotation"): [(0,zero),(20,(-60,0,-18)),(59,(-60,0,-18)),(80,zero)]}
        else:
            bone, peak = {
                "drink": ("arm_right", (-115,0,-20)), "throw": ("arm_right", (-135,0,12)),
                "break_ward": ("torso", (-14,-22,9)), "hurt": ("torso", (12,0,-9)),
                "death": ("root", (0,0,84)),
            }[clip]
            apex = 16 if clip == "throw" else (length-1 if clip in {"drink", "death"} else length//2)
            channels = {(bone,"rotation"): [(0,zero),(apex,peak),(length,peak if clip=="death" else zero)]}
        rig.clip(clip, length, channels, clip in {"idle", "walk"})
    if name == "mother_midnight":
        for clip, bone, length, motion in (
            ("still_bell", "village", 80, (0,45,8)),
            ("stitch_dawn", "cauldron", 80, (25,0,15)),
            ("ascend", "hat", 40, (-12,25,0)),
        ):
            rig.clip(clip, length, {(bone,"rotation"): [(0,zero),(length//4,motion),(length*3//4,motion),(length,zero)]})
    return rig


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
