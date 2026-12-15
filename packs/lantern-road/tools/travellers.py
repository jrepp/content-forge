#!/usr/bin/env python3
# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Author the Lantern Road character rigs and their layered pixel atlases."""

import base64
from dataclasses import dataclass
import hashlib
import io
import json
from pathlib import Path
import sys
import uuid

from PIL import Image

REPO = Path(__file__).resolve().parents[3]
WIZARD_SOURCE = Path("producers/blockbench/entities/wizard/source.bbmodel")
ZERO = (0, 0, 0)
LEATHER = "#584238"
BRASS = "#b28e54"
LINEN = "#c5b99a"
OBSIDIAN = "#302d32"


def rgb(hex_color):
    return tuple(bytes.fromhex(hex_color.lstrip("#")))


def shade(color, delta):
    return tuple(max(0, min(255, channel + delta)) for channel in color)


def png(image):
    stream = io.BytesIO()
    image.save(stream, format="PNG", optimize=True)
    return stream.getvalue()


def write_json(path, record, compact=False):
    path.write_text(json.dumps(record, indent=None if compact else 2,
                               separators=(",", ":") if compact else None) + "\n")


@dataclass(frozen=True)
class Material:
    color: str
    pattern: str = "plain"
    accent: str | None = None
    expression: str = ""


def paint(material, face, x, y, w, h, seed):
    color = rgb(material.color)
    accent = rgb(material.accent) if material.accent else shade(color, 36)
    light = {"south": 0, "north": -12, "west": -10, "east": -5, "up": 14, "down": -20}[face]
    grain = ((x // 2 * 119 + y // 2 * 83 + seed * 41) % 17) - 8
    base = shade(color, light)
    edge = (6 if y == 0 else -10 if y == h - 1 else 0) if h > 2 else 0
    pixel = shade(base, grain // 2 + edge)
    pattern = material.pattern
    if pattern in {"cloth", "trim", "plaid"}:
        fleck = (x * 13 + y * 29 + seed) % 37 == 0
        folds = (-13, 3, 8, 0, -4)[(x * 5 // w + seed) % 5]
        pixel = shade(pixel, folds + (12 if fleck else 0))
        if pattern == "trim" and y in {1, h - 2}:
            pixel = shade(accent, light + (6 if x % 4 < 2 else -10))
        if pattern == "plaid":
            pixel = shade(pixel, (13 if x % 7 < 2 else 0) + (13 if y % 7 < 2 else 0))
    elif pattern in {"grain", "hair", "straw"}:
        streak = (x + (y // 5 if pattern == "straw" else 0) + seed) % 7
        pixel = shade(pixel, (12, 5, -10, -2, 4, -3, -8)[streak])
    elif pattern == "metal":
        pixel = shade(pixel, 16 if x == 0 or y == 1 else -15 if x == w - 1 else 0)
        if (x * 23 + y * 19 + seed) % 43 == 0:
            pixel = shade(pixel, 13)
    elif pattern == "glass":
        pixel = shade(pixel, 28 if x in {1, w - 3} and 0 < y < h - 1 else -19 if x > 2*w//3 else 0)
    elif pattern in {"stone", "ember"}:
        shard = ((x // 4) * 12 + (y // 4) * 37 + (x+y)//7 + seed) % 17
        pixel = shade(pixel, shard - 8)
        crack = (x - y // 2 - seed - (y // 4 % 3)) % (max(8, w//3)) == 0
        if pattern == "ember" and (crack or (y == h - 2 and x % 7 < 5)):
            pixel = shade(accent, light + (14 if y % 5 < 3 else -18))
    elif pattern == "face" and face == "south":
        middle = w // 2
        eyeline = h * 47 // 100
        eye_width = max(1, w // 8)
        offset = max(2, w // 4)
        eye_x = min(abs(x - (middle - offset)), abs(x - (middle + offset)))
        if y == eyeline - 2 and eye_x <= eye_width:
            pixel = shade(accent, -17)
        if y in (eyeline, eyeline + 1) and eye_x <= eye_width:
            pixel = rgb("#eee4cc")
            if eye_x < max(1, eye_width - 1):
                pixel = rgb("#322d2d")
        if y == h * 77 // 100 and abs(x-middle) <= max(1, w//8):
            pixel = shade(color, -46)
        if h // 2 + 2 <= y < h * 3 // 4 and eye_x <= eye_width + 1:
            pixel = shade(color, -10 if material.expression == "orc" else 9)
            if material.expression == "freckles" and (x * 7 + y * 3) % 11 == 0:
                pixel = shade(color, -29)
    return base, pixel


class Rig:
    def __init__(self, name, size=256):
        self.name = name
        self.size = size
        self.groups = {}
        self.elements = []
        self.regions = []
        self.animations = []
        self.source = None
        self.cursor_x = self.cursor_y = self.row_height = 0
        self.base = Image.new("RGBA", (size, size))
        self.details = Image.new("RGBA", (size, size))

    def uid(self, label):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"content-forge/lantern-road/{self.name}/{label}"))

    def group(self, name, pivot, parent=None, rotation=ZERO):
        uid = self.uid("bone/" + name)
        node = {"uuid": uid, "isOpen": True, "children": []}
        self.groups[name] = ({"uuid": uid, "name": name, "origin": pivot, "rotation": rotation,
                              "export": True, "visibility": True}, node)
        if parent:
            self.groups[parent][1]["children"].append(node)

    def box(self, bone, name, start, size, material, pattern="plain", accent=None, rotation=None, pivot=None):
        if isinstance(material, str):
            material = Material(material, pattern, accent)
        w, h, d = (max(1, round(value * 2)) for value in size)
        area_width, area_height = 2*(w+d) + 2, h+d + 2
        if self.cursor_x + area_width > self.size:
            self.cursor_x = 0
            self.cursor_y += self.row_height
            self.row_height = 0
        if self.cursor_y + area_height > self.size:
            raise ValueError(f"Texture overflow for {self.name}/{name}")
        u, v = self.cursor_x + 1, self.cursor_y + 1
        self.cursor_x += area_width
        self.row_height = max(self.row_height, area_height)
        faces = {"east": (u, v+d, d, h), "north": (u+d, v+d, w, h),
                 "west": (u+d+w, v+d, d, h), "south": (u+2*d+w, v+d, w, h),
                 "up": (u+d, v, w, d), "down": (u+d+w, v, w, d)}
        seed = sum(name.encode())
        base_pixels, detail_pixels = self.base.load(), self.details.load()
        for face, (fx, fy, fw, fh) in faces.items():
            for y in range(fh):
                for x in range(fw):
                    base, pixel = paint(material, face, x, y, fw, fh, seed)
                    at = (fx + x, fy + y)
                    base_pixels[at] = (*base, 255)
                    if pixel != base:
                        detail_pixels[at] = (*pixel, 255)
        uid = self.uid("cube/" + name)
        element = {"uuid": uid, "name": name, "type": "cube", "from": start,
                   "to": [round(a+b, 4) for a,b in zip(start, size)], "origin": pivot or start,
                   "box_uv": False, "uv_offset": [u,v], "export": True, "autouv": 0,
                   "faces": {face: {"uv": [x, y, x+w, y+h], "texture": 0}
                             for face, (x,y,w,h) in faces.items()}}
        if rotation:
            element["rotation"] = rotation
        self.elements.append(element)
        self.groups[bone][1]["children"].append(uid)
        self.regions.append({"cube": name, "bone": bone, "color": material.color,
                             "motif": material.pattern, "accent": material.accent,
                             "expression": material.expression, "faces": faces})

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

    def write(self, destination):
        folder = destination/"entities"/self.name
        textures = folder/"textures"
        textures.mkdir(parents=True)
        atlas = png(Image.alpha_composite(self.base, self.details))
        (textures/f"{self.name}.png").write_bytes(atlas)
        (textures/"base.png").write_bytes(png(self.base))
        (textures/"details.png").write_bytes(png(self.details))
        recipe = {"schema": 1, "producer": "tools/travellers.py", "size": [self.size]*2,
                  "layers": ["textures/base.png", "textures/details.png"],
                  "composite": f"textures/{self.name}.png",
                  "composition": "details alpha-over base; nearest-neighbor pixel art",
                  "regions": self.regions}
        if self.source:
            recipe["derivedFrom"] = self.source
        write_json(folder/"texture-recipe.json", recipe)
        write_json(folder/"model.bbmodel", {
            "meta": {"format_version": "5.0", "model_format": "bedrock", "box_uv": False},
            "name": self.name, "model_identifier": self.name,
            "resolution": {"width": self.size, "height": self.size},
            "elements": self.elements, "groups": [group for group, _ in self.groups.values()],
            "outliner": [self.groups["root"][1]], "animations": self.animations,
            "textures": [{"name": self.name, "id": "0", "uuid": self.uid("atlas"),
                          "width": self.size, "height": self.size, "uv_width": self.size,
                          "uv_height": self.size, "internal": True,
                          "source": "data:image/png;base64," + base64.b64encode(atlas).decode()}],
        }, compact=True)
        base = f"entities/{self.name}"
        return {"blockbench": f"{base}/model.bbmodel", "atlas": f"{base}/textures/{self.name}.png",
                "textureRecipe": f"{base}/texture-recipe.json",
                "textureLayers": [f"{base}/textures/base.png", f"{base}/textures/details.png"]}


@dataclass(frozen=True)
class Person:
    height: float
    width: float
    hip: float
    head: float
    depth: float
    skin: str
    hair: str
    coat: str
    trim: str
    pants: str
    stride: int


PASTORAL = {
    "pip": Person(17, 5.4, 6.2, 5.3, 3.5, "#b98b6e", "#614139", "#7c825d", "#d1aa72", "#595345", 26),
    "clover": Person(20, 6.8, 6.2, 5.7, 4.0, "#936550", "#403437", "#937467", "#c4b086", "#59514f", 21),
    "bramble": Person(19, 7.1, 6.3, 5.5, 4.2, "#bb9276", "#5d4b38", "#686d51", "#c3a575", "#544944", 22),
    "fen": Person(23, 5.9, 8.1, 5.1, 3.9, "#8b604b", "#302e2d", "#5d7478", "#b5a16d", "#55554b", 31),
    "rue": Person(18, 6.1, 6.3, 5.4, 3.8, "#c7a27f", "#936255", "#796278", "#b79579", "#594b51", 25),
    "moss": Person(16, 7.3, 5.7, 5.6, 4.4, "#98775b", "#777467", "#777e6d", "#bf9466", "#595649", 18),
    "lark": Person(21, 6.1, 7.9, 5.4, 3.5, "#a27c57", "#484135", "#6a7773", "#b18f62", "#58534a", 28),
}
ORCS = {
    "orc_scout": Person(28, 9, 11, 6.3, 5.6, "#7c8064", "#34372d", "#6d6249", "#b09b6c", "#484736", 28),
    "orc_guard": Person(32, 12, 12, 7, 7, "#777960", "#3c3d34", "#535758", "#a08a62", "#494b41", 23),
    "orc_chief": Person(36, 13, 13, 7.6, 7.5, "#80765e", "#3b3333", "#674841", "#b39266", "#494039", 22),
}


def person(name, p, orc=False):
    rig = Rig(name, 512 if orc else 256)
    box = rig.box
    width, depth = p.width, p.depth
    half, front = width / 2, depth / 2
    neck = p.height - p.head
    shoulder = neck - .45
    arm_width = width * (.34 if orc else .285)
    knee = p.hip * .49
    elbow = p.hip + (shoulder - p.hip) * .49
    face_width = p.head * (1.10 if orc else 1.03)
    face_depth = p.head * .82
    hair = Material(p.hair, "hair")
    cloth = Material(p.coat, "cloth")
    trim = Material(p.coat, "trim", p.trim)
    rig.group("root", ZERO)
    rig.group("torso", (0,p.hip,0), "root")
    rig.group("head", (0,neck,0), "torso")
    rig.group("kit", (0,shoulder,-front), "torso")
    box("torso", "tailored_body", (-half,p.hip-.66,-front), (width,neck-p.hip+.57,depth), cloth)
    box("torso", "shoulder_inset", (-half*.83, neck-.37,-front*.87), (width*.83,.5,depth*.87), trim)
    box("torso", "waist_belt", (-half-.14,p.hip+.07,-front-.12), (width+.28,.65,depth+.24), LEATHER, "grain")
    box("torso", "belt_buckle", (-.54,p.hip+.13,front+.13), (1.08,.59,.22), BRASS, "metal")
    box("torso", "front_hem", (-half+.12,p.hip-.48,front-.03), (width-.24,.62,.2), trim)
    box("torso", "front_placket", (-.23,p.hip+.87,front-.01), (.46,neck-p.hip-1.02,.19), trim)
    for i in range(3):
        box("torso", f"fastener_{i}", (-.41,p.hip+1.13+i*(neck-p.hip-1.57)/3,front+.15),
            (.31,.3,.16), p.trim, "metal")

    face = Material(p.skin, "face", p.hair, "orc" if orc else "freckles" if name in {"pip","rue","lark"} else "")
    box("head", "face", (-face_width/2,neck,-face_depth/2), (face_width,p.head-.45,face_depth), face)
    jaw_width = face_width * (.94 if orc else .85)
    box("head", "jaw_plane", (-jaw_width/2,neck-.14,-face_depth*.45), (jaw_width,.8,face_depth*.91), p.skin)
    nose_width = .95 if orc else .64
    box("head", "nose_bridge", (-nose_width/2,neck+p.head*.34,face_depth*.47),
        (nose_width,p.head*.19,.54 if orc else .42), p.skin)
    box("head", "hair_cap", (-face_width*.54,p.height-.96,-face_depth*.56),
        (face_width*1.08,1,face_depth*1.09), hair)
    box("head", "hair_at_nape", (-face_width*.53,neck+p.head*.29,-face_depth*.62),
        (face_width*1.06,p.head*.59,face_depth*.34), hair)
    for i in range(5):
        box("head", f"forelock_{i}", ((i-2.5)*face_width/5,p.height-1.34-(i*3 % 4)*.13,face_depth*.48),
            (face_width*.196,.63+(i % 3)*.25,.29), hair)

    for side, sign in (("left", 1), ("right", -1)):
        arm, hand, leg, shin = (f"{part}_{side}" for part in ("arm","hand","leg","shin"))
        arm_x = sign*(half+arm_width*.44)
        leg_x = sign*width*.24
        rig.group(arm, (arm_x,shoulder,0), "torso")
        rig.group(hand, (arm_x,elbow,0), arm)
        rig.group(leg, (leg_x,p.hip,0), "root")
        rig.group(shin, (leg_x,knee,0), leg)
        arm_depth = depth * (.71 if orc else .67)
        box(arm, side+"_upper_sleeve", (arm_x-arm_width/2,elbow-.21,-arm_depth/2),
            (arm_width,shoulder-elbow+.7,arm_depth), cloth)
        box(arm, side+"_shoulder_facing", (arm_x-arm_width*.54,shoulder-.48,-arm_depth*.54),
            (arm_width*1.08,.91,arm_depth*1.08), trim)
        wrist = p.hip-.62 if orc else p.hip-.06
        box(hand, side+"_forearm", (arm_x-arm_width*.40,wrist+.35,-arm_depth*.38),
            (arm_width*.8,elbow-wrist-.15,arm_depth*.76), p.skin if orc else cloth)
        box(hand, side+"_cuff", (arm_x-arm_width*.46,wrist+.29,-arm_depth*.46),
            (arm_width*.92,.65,arm_depth*.92), trim)
        box(hand, side+"_palm", (arm_x-arm_width*.39,wrist-arm_width*.34,-arm_depth*.35),
            (arm_width*.78,arm_width*.42+.35,arm_depth*.72), p.skin)
        for digit in range(3):
            box(hand, f"{side}_finger_{digit}", (arm_x-arm_width*.32+digit*arm_width*.23,
                wrist-arm_width*.43,-arm_depth*.05), (arm_width*.17,.43,arm_depth*.43), p.skin)
        leg_width = width*.42
        boot_height = knee*.61 if orc else knee*.43
        box(leg, side+"_breeches", (leg_x-leg_width/2,knee-.18,-front*.68),
            (leg_width,p.hip-knee+.5,depth*.68), p.pants, "cloth")
        box(shin, side+"_gaiter", (leg_x-leg_width*.43,boot_height*.72,-front*.65),
            (leg_width*.86,knee-boot_height*.72+.14,depth*.65), trim)
        box(shin, side+"_boot", (leg_x-leg_width*.49,.19,-front*.73),
            (leg_width*.98,boot_height,depth*.91), LEATHER, "grain")
        box(shin, side+"_sole", (leg_x-leg_width*.54,0,-front*.77),
            (leg_width*1.08,.29,depth*.99), "#373430")
        for i in range(2):
            box(shin, f"{side}_boot_lace_{i}", (leg_x-leg_width*.34,.49+i*boot_height*.22,front*1.09),
                (leg_width*.68,.16,.12), p.trim)
        ear_x = sign*face_width*.53
        box("head", side+"_ear", (ear_x-.44,neck+p.head*.38,-.67),
            (.88,1.23 if orc else .78,1.23), p.skin)
        box("head", side+"_ear_tip", (ear_x+sign*.43-.16,neck+p.head*.51,-.54),
            (.32,.85 if orc else .39,.8), p.skin)
        if orc:
            box("head", side+"_tusk", (sign*face_width*.25-.32,neck+.34,face_depth*.49),
                (.64,1.44,.55), "#c6b998")
            box("head", side+"_tusk_tip", (sign*face_width*.25-.23,neck+1.72,face_depth*.51),
                (.46,.47,.41), "#d5c6a6")
            box("head", side+"_heavy_brow", (sign*face_width*.25-face_width*.17,neck+p.head*.57,face_depth*.48),
                (face_width*.34,.52,.39), shade_hex(p.skin,-16))
    if orc:
        orc_costume(rig, p, shoulder, front, face_width)
    else:
        country_costume(rig, p, shoulder, front, face_width)
    locomotion(rig, p.stride, .61 if orc else .34, "kit")
    if orc:
        attack(rig, 29 if name == "orc_chief" else 22 if name == "orc_guard" else 16)
        if name == "orc_chief":
            rig.clip("rally", 38, {("torso","rotation"): [(0,ZERO),(12,(-10,-8,4)),(31,(-10,6,2)),(38,ZERO)],
                                  ("arm_right","rotation"): [(0,ZERO),(12,(-112,0,14)),(31,(-122,0,8)),(38,ZERO)]})
    else:
        rig.clip("greet", 37, {("arm_right","rotation"): [(0,ZERO),(9,(-27,0,-61)),(28,(-19,0,-59)),(37,ZERO)],
                              ("hand_right","rotation"): [(0,ZERO),(9,(-19,0,2)),(14,(13,0,-17)),
                                                         (20,(-19,0,2)),(27,(13,0,-17)),(37,ZERO)],
                              ("head","rotation"): [(0,ZERO),(12,(8,-7,4)),(29,(2,-7,0)),(37,ZERO)]})
        rig.clip("carry", 36, {("hand_left","rotation"): [(0,(-49,0,2)),(18,(-53,0,5)),(36,(-49,0,2))],
                               ("hand_right","rotation"): [(0,(-49,0,-2)),(18,(-53,0,-5)),(36,(-49,0,-2))],
                               ("torso","rotation"): [(0,(3,0,0)),(18,(5,0,0)),(36,(3,0,0))]}, True)
    return rig


def shade_hex(color, delta):
    return "#" + bytes(shade(rgb(color), delta)).hex()


def country_costume(rig, p, shoulder, front, face_width):
    box = rig.box
    h, hip, w = p.height, p.hip, p.width
    side = w/2
    if rig.name == "pip":
        box("head","soft_cap_band",(-3.25,h-.24,-2.64),(6.5,.7,5.3),p.coat,"trim",p.trim)
        box("head","soft_cap_crown",(-2.84,h+.27,-2.32),(5.65,.84,4.65),p.coat,"cloth")
        box("head","cap_peak",(-2.32,h-.31,2.11),(4.64,.32,1.57),shade_hex(p.coat,-11),"trim",p.trim)
        box("kit","field_satchel",(-side-.48,hip+.25,-front-2.51),(3.3,3.64,2.58),LEATHER,"grain")
        box("kit","satchel_flap",(-side-.52,hip+2.25,-front-2.72),(3.38,1.61,.46),p.trim,"trim",LINEN)
        for i in range(5):
            box("torso",f"satchel_sling_{i}",(-side+.17+i*w*.15,hip+.93+i*.63,front+.08),
                (w*.18,.87,.21),LEATHER,"grain")
    elif rig.name == "clover":
        box("torso","linen_apron",(-side+.41,hip-1.62,front+.01),(w-.82,4.02,.41),LINEN,"trim",p.trim)
        box("torso","apron_upper",(-1.45,hip+2.21,front+.08),(2.9,1.36,.25),LINEN,"cloth")
        box("head","bonnet_crown",(-3.26,h-.32,-2.89),(6.52,1.35,5.12),p.trim,"cloth")
        box("head","bonnet_ruff",(-3.36,h-.52,1.82),(6.72,.54,1.11),LINEN,"trim",p.trim)
        for i in range(2):
            x = (-1 if i == 0 else 1)*(face_width/2+.07)
            box("head",f"bonnet_tie_{i}",(x-.24,h-3.25,.95),(.48,2.76,.53),p.trim,"cloth")
        basket(rig, 2.05, hip+.12, -front-2.36, p.trim)
    elif rig.name == "bramble":
        box("head","straw_brim",(-4.31,h-.26,-3.12),(8.62,.46,6.39),p.trim,"straw")
        box("head","straw_crown",(-2.8,h+.14,-2.20),(5.6,1.34,4.45),p.trim,"straw")
        box("head","hat_ribbon",(-2.88,h+.23,-2.29),(5.76,.35,4.61),p.coat,"trim",p.trim)
        box("torso","rough_overall_bib",(-2.5,hip+1.04,front+.02),(5,2.31,.27),p.pants,"trim",p.trim)
        for i,x in enumerate((-2.12,1.56)):
            box("torso",f"overall_brace_{i}",(x,hip+3,front+.02),(.56,shoulder-hip-2.76,.2),p.pants,"cloth")
        basket(rig, 0, hip+1.0, -front-3.0, "#a08555")
        for i,x in enumerate((-1.3,-.5,.4,1.2)):
            box("kit",f"radish_stem_{i}",(x,hip+4,-front-2.1),(.48,1.2+(i%2)*.5,.45),"#75845b","grain")
    elif rig.name == "fen":
        box("head","hood_top",(-3.15,h-.04,-2.36),(6.30,1.13,4.63),p.coat,"cloth")
        box("head","hood_fold",(-2.13,h+.72,-2.37),(4.26,.6,3.34),p.coat,"trim",p.trim)
        for i,x in enumerate((-3.27,2.55)):
            box("head",f"hood_cheek_{i}",(x,h-4.91,-2.25),(.72,4.90,3.97),p.coat,"trim",p.trim)
        box("kit","weather_cape",(-3.45,hip-.35,-front-1.31),(6.9,shoulder-hip+.55,1.42),p.coat,"trim",p.trim)
        box("hand_left","poling_stick",(side+.53,.88,front*.03),(.53,h-1.7,.59),"#795e46","grain")
        box("hand_left","stick_wrap",(side+.47,hip-.85,-.11),(.66,1.27,.77),p.trim,"trim",LINEN)
    elif rig.name == "rue":
        box("head","kerchief_band",(-3.07,h-.75,-2.42),(6.14,.61,5),p.coat,"plaid")
        box("head","kerchief_knot",(2.98,h-.98,-1.94),(.81,.86,.83),p.trim,"cloth")
        box("head","kerchief_tail",(3.22,h-2.37,-2.3),(.66,1.62,.41),p.coat,"trim",p.trim)
        for i,x in enumerate((-2.69,2.34)):
            box("head",f"side_braid_{i}",(x,h-6.37,-.89),(.63,3.67,.8),p.hair,"hair")
            box("head",f"braid_thread_{i}",(x-.03,h-6.11,-.9),(.69,.37,.83),p.trim,"trim",LINEN)
        box("torso","wool_wrap",(-side-.18,shoulder-.79,-front-.19),(w+.36,1.37,p.depth+.38),p.coat,"plaid")
        box("torso","wrap_fringe",(1.03,hip+.72,front+.32),(1.24,shoulder-hip-.72,.37),p.coat,"trim",p.trim)
        box("kit","herb_box",(-2.4,hip+.2,-front-2.74),(4.8,3.41,2.74),"#8a6f54","grain")
        for i in range(3):
            box("kit",f"herb_box_lath_{i}",(-2.52,hip+.4+i*.89,-front-2.93),(5.04,.27,.28),p.trim,"grain")
    elif rig.name == "moss":
        box("torso","underarm_gilet",(-side-.11,hip+.76,-front-.25),(w+.22,shoulder-hip-.48,p.depth+.5),p.coat,"plaid")
        box("torso","neckerchief",(-2.1,shoulder-.6,front+.27),(4.2,.71,.36),p.trim,"trim",LINEN)
        box("torso","neckerchief_point",(.09,shoulder-1.46,front+.4),(1.08,.95,.34),p.trim,"cloth")
        box("kit","bedroll",(-4.39,hip+2.66,-front-2.58),(8.78,2.61,2.55),"#9f836a","plaid")
        box("kit","bedroll_center",(-3.77,hip+3.04,-front-2.94),(7.54,1.84,.65),"#a58a73","cloth")
        for i,x in enumerate((-3.13,2.68)):
            box("kit",f"bedroll_binding_{i}",(x,hip+2.55,-front-3.06),(.49,2.83,3.1),LEATHER,"grain")
        box("head","salt_beard",(-2.37,h-5.76,1.79),(4.74,1.38,.73),p.hair,"hair")
        box("head","beard_fork",(-1.52,h-6.11,2.02),(3.04,.94,.66),p.hair,"hair")
    else:
        box("head","pilgrim_cap",(-2.86,h-.3,-2.37),(5.72,1.45,4.72),p.coat,"cloth")
        box("head","pilgrim_cap_band",(-3.23,h-.35,-2.6),(6.46,.55,5.2),p.trim,"trim",LINEN)
        box("head","feather_stem",(2.67,h+.03,-.54),(.29,3.04,.31),BRASS)
        for i in range(4):
            box("head",f"feather_barb_{i}",(2.86+i*.25,h+.32+i*.65,-.69),(.88-i*.14,.66,.63),
                "#a59773","grain")
        box("kit","rolled_charts",(-2.37,hip+.67,-front-2.3),(2.05,7.46,2.23),"#978254","grain")
        box("kit","chart_lid",(-2.52,hip+7.93,-front-2.47),(2.35,.54,2.56),BRASS,"metal")
        box("torso","cross_body_notes",(1.24,hip+.38,front+.27),(2.13,2.4,.72),"#a4896d","grain")
        box("torso","notes_tie",(1.38,hip+1.76,front+.97),(1.88,.29,.19),LEATHER)


def basket(rig, x, y, z, color):
    box = rig.box
    box("kit","basket_weave",(x-2,y,z),(4,2.83,2.61),color,"plaid")
    box("kit","basket_rim",(x-2.17,y+2.66,z-.1),(4.34,.48,2.81),color,"trim",LINEN)
    for i,dx in enumerate((-1.61,1.19)):
        box("kit",f"basket_handle_joint_{i}",(x+dx,y+2.77,z+.78),(.42,1.33,.68),color,"grain")
    box("kit","basket_handle",(x-1.48,y+3.95,z+.78),(2.97,.39,.68),color,"grain")


def orc_costume(rig, p, shoulder, front, face_width):
    box = rig.box
    h, hip, w = p.height, p.hip, p.width
    arm_x = w*.67
    plate = "#5c6160"
    rivet = "#9b8d6f"
    if rig.name == "orc_scout":
        box("head","scout_cap",(-3.72,h-.37,-2.8),(7.44,1.43,5.2),p.coat,"trim",p.trim)
        box("head","cap_back_flap",(-3.46,h-2.58,-2.94),(6.92,2.6,.39),LEATHER,"grain")
        box("kit","travel_roll",(-3.6,hip+2.7,-front-2.7),(7.2,2.34,2.79),p.coat,"plaid")
        for i in range(4):
            box("torso",f"scout_harness_{i}",(-3.95+1.48*i,hip+1.12+i*1.72,front+.21),(1.59,1.91,.27),LEATHER,"grain")
        box("hand_right","scout_club",(-arm_x-.45,hip-4.2,front*.2),(.7,9.4,.87),"#745a43","grain")
        box("hand_right","club_head",(-arm_x-1.03,hip-5.7,front*.08),(1.86,3.34,1.75),"#655344","grain")
    elif rig.name == "orc_guard":
        box("head","guard_helmet",(-4.53,h-.83,-3.27),(9.06,2.37,6.47),plate,"metal")
        box("head","helmet_nasal",(-.51,h-3.21,3.19),(1.02,3.12,.5),plate,"metal")
        for i,x in enumerate((-4.56,3.79)):
            box("head",f"helmet_cheek_{i}",(x,h-4.56,-.64),(.77,3.94,3.69),plate,"metal")
        for i in range(3):
            box("torso",f"iron_lamella_{i}",(-4.7,hip+1.09+i*2.96,front+.18),(9.4,2.35,.54),plate,"metal")
            for j,x in enumerate((-3.89,-1.78,1.24,3.35)):
                box("torso",f"chest_rivet_{i}_{j}",(x,hip+1.48+i*2.96,front+.7),(.47,.39,.2),rivet,"metal")
        box("hand_left","guard_shield",(arm_x-4.38,hip-2.8,front*.55),(8.76,9.7,1.3),"#5b5244","grain")
        box("hand_left","shield_border",(arm_x-4.54,hip-2.95,front*.53),(9.08,.75,1.4),plate,"metal")
        box("hand_left","shield_ridge",(arm_x-.38,hip-2.3,front*.55+1.29),(.76,9.13,.48),plate,"metal")
        box("hand_left","shield_boss",(arm_x-1.13,hip+1.12,front*.55+1.64),(2.26,2.15,.61),rivet,"metal")
        box("hand_right","hammer_haft",(-arm_x-.51,hip-5.29,-.35),(.93,9.2,1.01),"#795a41","grain")
        box("hand_right","hammer_head",(-arm_x-2.36,hip-6.69,-.58),(4.7,2.26,1.82),plate,"metal")
    else:
        box("head","chief_brow_band",(-4.45,h-.53,-3.29),(8.9,1.07,6.58),p.trim,"metal")
        box("head","crown_forepiece",(-1.19,h+.19,2.88),(2.38,1.88,.91),p.trim,"metal")
        box("head","crown_stone",(-.52,h+.65,3.71),(1.04,.89,.24),"#8f5647","glass")
        for i,x in enumerate((-4.45,3.78)):
            box("head",f"chief_crown_flange_{i}",(x,h+.22,-2.73),(.67,1.37,4.74),p.trim,"metal")
        box("kit","hide_cape",(-6.45,hip-.62,-front-1.6),(12.9,shoulder-hip+1.2,1.5),"#51403c","trim",p.trim)
        cap = "#756957"
        for i in range(7):
            x = -8.53+i*2.34
            box("torso",f"fur_mantle_{i}",(x,shoulder-.68-(i%3)*.29,-front-.77),(2.27,2.23,3.65),cap,"hair")
        box("torso","chieftain_sash",(-4.32,hip+.89,front+.14),(8.64,2.88,.67),p.coat,"trim",p.trim)
        box("torso","clan_boss",(-1.51,hip+2.02,front+.84),(3.02,2.26,.68),BRASS,"metal")
        box("hand_right","chieftain_haft",(-arm_x-.55,hip-6.66,-.39),(1.07,12.2,1.18),"#6e5746","grain")
        for i in range(3):
            box("hand_right",f"axe_lobe_{i}",(-arm_x-2.21-i*.71,hip-7.11+i*.58,-.68),
                (3.66+i*.51,1.12,1.67),plate,"metal")
        for i,x in enumerate((-2.91,2.08)):
            box("head",f"chief_beard_bind_{i}",(x,h-7.48,2.31),(.86,.46,1.19),BRASS,"metal")
        box("head","chief_beard",(-3.39,h-7.36,2.43),(6.78,1.47,1.06),p.hair,"hair")


def locomotion(rig, stride, rise, accessory, arms=True, walk=None):
    rig.clip("idle", 64, {
        ("torso","rotation"): [(0,ZERO),(19,(-1.2,1,-.7)),(42,(1.1,-1,.8)),(64,ZERO)],
        ("head","rotation"): [(0,ZERO),(19,(1,-5,2)),(31,(3,-7,2)),(48,(0,4,-1)),(64,ZERO)],
        (accessory,"rotation"): [(0,ZERO),(23,(3,0,-1)),(46,(-1,0,1)),(64,ZERO)],
    }, True)
    for name, length, angle in (("walk",24,stride),("run",16,stride*1.55)):
        if name == "walk" and walk is not None:
            rig.clip(name, length, walk, True)
            continue
        frames = {( "root","position"): [(0,ZERO),(length//4,(0,rise,0)),(length//2,ZERO),
                                         (length*3//4,(0,rise,0)),(length,ZERO)],
                  ("torso","rotation"): [(0,(0,4,1)),(length//2,(0,-4,-1)),(length,(0,4,1))]}
        for side, sign in (("left", 1), ("right",-1)):
            frames[(f"leg_{side}","rotation")] = [(0,(angle*sign,0,0)),(length//4,ZERO),
                (length//2,(-angle*sign,0,0)),(length*3//4,ZERO),(length,(angle*sign,0,0))]
            shin = f"shin_{side}"
            if shin in rig.groups:
                bend = [(0,(7,0,0)),(length//4,(2,0,0)),(length//2,(14,0,0)),(length*3//4,(32,0,0)),(length,(7,0,0))]
                if sign < 0:
                    bend = [(tick,bend[(i+2)%4][1]) for i,(tick,_) in enumerate(bend)]
                frames[(shin,"rotation")] = bend
            if arms:
                frames[(f"arm_{side}","rotation")] = [(0,(-angle*.68*sign,0,0)),
                    (length//2,(angle*.68*sign,0,0)),(length,(-angle*.68*sign,0,0))]
        rig.clip(name, length, frames, True)
    rig.clip("hurt", 10, {("torso","rotation"): [(0,ZERO),(3,(15,-12,7)),(10,ZERO)],
                         ("head","rotation"): [(0,ZERO),(3,(8,5,-5)),(10,ZERO)]})
    rig.clip("death", 28, {("root","rotation"): [(0,ZERO),(7,(9,0,-12)),(16,(24,0,-51)),(26,(0,0,-87)),(28,(0,0,-87))],
                          ("torso","rotation"): [(0,ZERO),(9,(14,0,-9)),(19,(-8,0,-5)),(28,ZERO)],
                          ("arm_left","rotation"): [(0,ZERO),(9,(-33,0,14)),(28,(12,0,8))],
                          ("arm_right","rotation"): [(0,ZERO),(9,(-20,0,-13)),(28,(-5,0,-17))]})


def attack(rig, length):
    rig.clip("attack", length, {
        ("arm_right","rotation"): [(0,ZERO),(length*2//5,(-106,8,24)),
                                   (length*3//5,(-41,-24,-11)),(length,ZERO)],
        ("torso","rotation"): [(0,ZERO),(length*2//5,(-8,21,8)),
                               (length*3//5,(14,-21,-9)),(length,ZERO)],
        ("head","rotation"): [(0,ZERO),(length*2//5,(-8,-8,0)),(length*3//5,(8,8,0)),(length,ZERO)],
    })


def wizard_walk():
    # Contacts at ticks 0 and 12, then transfer weight onto the planted leg
    # while the other boot passes it at ticks 6 and 18.
    def cycle(contact, passing, opposite_contact, opposite_passing):
        return list(zip((0, 6, 12, 18, 24),
                        (contact, passing, opposite_contact, opposite_passing, contact)))

    return {
        ("root", "position"): cycle((0, -1, 0), (.86, 0, 0), (0, -1, 0), (-.86, 0, 0)),
        ("torso", "rotation"): cycle((2, 5, 0), (3, 1, -3.5), (2, -5, 0), (3, -1, 3.5)),
        ("head", "rotation"): cycle((-1, -2, 0), (-2, 0, 2), (-1, 2, 0), (-2, 0, -2)),
        ("leg_left", "rotation"): cycle((-24, 0, 0), ZERO, (22, 0, 0), (-13, 0, 0)),
        ("leg_right", "rotation"): cycle((22, 0, 0), (-13, 0, 0), (-24, 0, 0), ZERO),
        ("leg_left", "position"): cycle(ZERO, ZERO, ZERO, (0, 1.45, .75)),
        ("leg_right", "position"): cycle(ZERO, (0, 1.45, .75), ZERO, ZERO),
        ("robe_hem", "rotation"): cycle((-3, -4, 0), (-7, 1, 2), (3, 4, 0), (-7, -1, -2)),
        ("robe_hem", "position"): cycle(ZERO, (0, 1.4, -.45), ZERO, (0, 1.4, -.45)),
        ("mantle", "rotation"): cycle((2, -2, 0), (4, 1, 1), (0, 2, 0), (4, -1, -1)),
        ("arm_left", "rotation"): cycle((-8, 0, 4), (-4, 0, 5), (8, 0, 4), (3, 0, 3)),
        ("staff_grip", "rotation"): cycle((12, 0, 1), (4, 0, 2), (-13, 0, 2), (-5, 0, 1)),
    }


def wizard():
    raw = (REPO/WIZARD_SOURCE).read_bytes()
    source = json.loads(raw)
    rig = Rig("wizard", 512)
    rig.source = {"path": WIZARD_SOURCE.as_posix(), "sha256": hashlib.sha256(raw).hexdigest()}
    old_groups = {group["uuid"]: group for group in source["groups"]}
    old_cubes = {cube["uuid"]: cube for cube in source["elements"]}
    palette = {}
    for i, texture in enumerate(source["textures"]):
        rgba = Image.open(io.BytesIO(base64.b64decode(texture["source"].split(",",1)[1]))).convert("RGBA")
        colors = rgba.getcolors()
        _, color = max((count,color) for count,color in colors if color[3] >= 120)
        palette[i] = "#" + bytes(color[:3]).hex()
    palette[0] = shade_hex(palette[0],-14)
    palette[1] = shade_hex(palette[1],-5)
    palette[2] = shade_hex(palette[2],-14)
    renames = {"wizard": "root", "body": "torso"}

    def transform(point):
        x,y,z = point
        knots = ((-12, .15), (-2, 0), (7, 18.4), (16, 29.2), (28, 40.3), (49, 59))
        low, high = next(((lo,hi) for lo,hi in zip(knots,knots[1:]) if y <= hi[0]),
                         (knots[-2],knots[-1]))
        new_y = low[1]+(y-low[0])*(high[1]-low[1])/(high[0]-low[0])
        return tuple(round(value,4) for value in (x*.66,new_y,z*.72))

    def convert(node, parent=None):
        group = old_groups[node["uuid"]]
        name = renames.get(group["name"],group["name"])
        rig.group(name, ZERO if name == "root" else transform(group["origin"]), parent, group.get("rotation",ZERO))
        if name == "torso":
            rig.group("robe_hem", (0, 18.4, 0), name)
        if name == "arm_left":
            # Keep the crystal outside the brim at rest, including clip boundaries.
            rig.group("staff_grip", (5.64, 13.9, 0), name, (0, 0, -10))
        for part in node["children"]:
            if isinstance(part,dict):
                child = old_groups[part["uuid"]]["name"]
                convert(part, "staff_grip" if child == "sparkles" and name == "arm_left" else name)
                continue
            cube = old_cubes[part]
            element = cube["name"]
            material = cube["faces"]["south"]["texture"]
            patterns = {0:"cloth",1:"cloth",3:"grain",4:"glass",6:"glass",7:"hair",11:"metal",12:"stone"}
            start, end = transform(cube["from"]), transform(cube["to"])
            bone = name
            if element == "robe_skirt":
                bone = "robe_hem"
                start = (start[0], 4.3, start[2])
            elif element in ("staff", "orb"):
                bone = "staff_grip"
            dims = tuple(round(b-a,4) for a,b in zip(start,end))
            rig.box(bone, element, start, dims, palette[material], patterns.get(material,"plain"),
                    rotation=cube.get("rotation"),pivot=transform(cube.get("origin",cube["from"])))
    convert(source["outliner"][0])
    box = rig.box
    braid, coat, silver = "#757681", palette[0], "#a8abb4"
    rig.group("mantle", (0,28.9,-1.9), "torso")
    box("mantle","travel_mantle",(-4.27,20.84,-3.68),(8.54,8.12,1.48),coat,"trim",braid)
    box("mantle","mantle_yoke",(-4.51,27.59,-3.34),(9.02,1.38,4.25),braid,"trim",silver)
    box("torso","rope_belt",(-3.74,18.05,-3.17),(7.48,.63,6.38),LEATHER,"grain")
    box("torso","rope_belt_knot",(-.78,17.74,3.36),(1.56,1.04,.62),BRASS,"metal")
    box("torso","belt_loop",(-.52,15.3,3.57),(.54,2.65,.46),LEATHER,"grain")
    box("torso","small_book",(-4.65,14.36,.51),(2.52,3.52,2.34),"#66594e","grain")
    box("torso","book_leaf_edges",(-4.26,14.69,2.81),(1.75,2.88,.24),LINEN,"plaid")
    for i in range(7):
        x = -4.18+1.19*i
        box("robe_hem",f"lower_robe_fold_{i}",(x,4.55,3.42),(.81,11.33-(i%3)*1.11,.29+(i%2)*.12),
            shade_hex(coat,(i%3-1)*11),"cloth")
        box("robe_hem",f"lower_robe_stitch_{i}",(x,5.15,3.79),(.82,.48,.17),braid,"trim",silver)
    for i in range(7):
        box("head",f"divided_beard_lock_{i}",(-2.83+i*.82,17.4+abs(3-i)*1.24,5.48),
            (.77,9.3, .27+(i%2)*.21),shade_hex(palette[7],-9+(i%3)*8),"hair")
    for i,side in enumerate(("left","right")):
        sign = 1 if side == "left" else -1
        arm = f"arm_{side}"
        x = -6.71 if sign < 0 else 3.84
        for j in range(3):
            box(arm,f"sleeve_border_{i}_{j}",(x,15.61+j*.64,-2.29),(2.9,.28,4.58),braid,"trim",silver)
        box(arm,f"hand_{i}",(x+.36,12.77,-1.36),(2.19,2.02,2.7),palette[2])
        for j in range(4):
            box(arm, f"hand_{i}_digit_{j}", (x+.43+j*.52,12.74,1.06),(.42,1.22,.51),palette[2])
        box(f"leg_{side}",f"walking_boot_{i}",(-3.68 if sign<0 else .34,.02,-1.65),
            (3.34,2.1,5.05),LEATHER,"grain")
        box("head",f"ear_{i}",(-5.04 if sign<0 else 4.28,32.05,-1.2),(.76,1.86,1.7),palette[2])
    box("head","weathered_hat_band",(-4.07,42.21,-4.42),(8.14,.79,8.84),braid,"trim",silver)
    box("head","hat_band_buckle",(-1.23,42.03,4.31),(2.46,1.28,.39),silver,"metal")
    for i in range(9):
        box("head",f"brim_edge_seam_{i}",(-5.55+1.24*i,40.56,6.48),(1.04,.52,.22),braid,"trim",silver)
    for i in range(4):
        box("staff_grip",f"staff_ring_{i}",(4.81,33.54+i*1.08,-1.14),(1.87,.31,2.28),
            "#a49671","metal")
    for i,x in enumerate((3.96,7.1)):
        box("staff_grip",f"staff_orb_setting_{i}",(x,38.17,-1.98),(.72,3.60,3.96),BRASS,"metal")
    locomotion(rig,19,.56,"mantle",arms=False,walk=wizard_walk())
    attack(rig,25)
    rig.clip("look_at", 80, {("head","rotation"): [(0,ZERO),(21,(5,-24,4)),(42,(5,-24,4)),
                                                    (60,(4,19,-4)),(80,ZERO)],
                             ("torso","rotation"): [(0,ZERO),(21,(0,-8,0)),(60,(0,6,0)),(80,ZERO)]}, True)
    rig.clip("fidget",40,{("arm_right","rotation"): [(0,ZERO),(12,(-95,-10,-4)),(26,(-99,-14,-2)),(40,ZERO)],
                           ("head","rotation"): [(0,ZERO),(12,(6,-6,3)),(26,(6,-6,3)),(40,ZERO)],
                           ("smoke","position"): [(0,ZERO),(20,(0,.8,.2)),(40,ZERO)]},True)
    rig.clip("work_table",30,{("torso","rotation"): [(0,(9,0,0)),(15,(12,2,0)),(30,(9,0,0))],
                               ("arm_right","rotation"): [(0,(-76,0,0)),(15,(-62,-14,2)),(30,(-76,0,0))],
                               ("head","rotation"): [(0,(12,-3,0)),(15,(19,7,0)),(30,(12,-3,0))]},True)
    rig.clip("cast",53,{("arm_left","rotation"): [(0,ZERO),(15,(-28,0,14)),(34,(-51,3,22)),(53,ZERO)],
                        ("staff_grip","rotation"): [(0,ZERO),(15,(6,0,-15)),(26,(10,0,-21)),
                                                     (34,(8,0,-21)),(53,ZERO)],
                        ("sparkles","rotation"): [(0,ZERO),(17,(0,40,12)),(37,(0,270,24)),(53,(0,360,0))],
                        ("sparkles","scale"): [(0,(1,1,1)),(22,(1.4,1.4,1.4)),(53,(1,1,1))],
                        ("head","rotation"): [(0,ZERO),(22,(-6,17,-4)),(53,ZERO)]})
    return rig


def cinderhart():
    rig = Rig("cinderhart", 1024)
    box = rig.box
    basalt = Material("#35333b","stone")
    sooted = Material("#27262e","stone")
    warm = Material("#44404a","ember","#a04f38")
    ember = Material("#a55a3b","ember","#e39756")
    heart = Material("#ce7749","ember","#fad08c")
    rig.group("root",ZERO)
    rig.group("torso",(0,26,0),"root")
    rig.group("head",(0,49,0),"torso")
    rig.group("furnace",(0,40,6),"torso")
    rig.group("crown",(-1,57,0),"head")
    box("torso","basalt_pelvis",(-8.5,23,-5.6),(17,9,11.5),basalt)
    box("torso","floating_slag_breastplate",(-11.6,31.8,-6.85),(23.2,15.6,13.7),sooted)
    box("torso","rear_obsidian_spine",(-3.7,29,-8.3),(7.4,20.8,2.11),warm)
    box("torso","collar_plate",(-10,46,-6.65),(20,5.45,13.5),basalt)
    box("furnace","drowned_furnace_vault",(-5.35,34.04,6.8),(10.7,11.9,1.01),warm)
    box("furnace","heart_well",(-3.3,36.32,7.77),(6.6,7.55,1.1),ember)
    box("furnace","heart_lumencore",(-1.68,37.49,8.72),(3.36,5.39,1.22),heart)
    for i,y in enumerate((35.42,38.16,43.22)):
        box("torso",f"furnace_crossbar_{i}",(-5.17,y,9.14),(10.34,.72,1.24),basalt)
    for i in range(6):
        x = -8.34+i*2.91
        box("torso",f"stacked_vent_{i}",(x,29.15-(i%2)*1.22,5.89),(2.5,3.4+(i%2)*1.2,1.16),warm)
    box("head","kiln_mask",(-6.3,49.38,-5.31),(12.6,9.46,10.1),basalt)
    box("head","kiln_jaw",(-4.05,48.8,-4.17),(8.1,2.82,9.83),sooted)
    box("head","furnace_forehead",(-5.41,57.83,-4.86),(10.82,2.22,9.18),warm)
    box("head","mask_seam",(-.56,51.45,4.73),(1.12,5.09,.66),warm)
    box("head","breath_slit",(-2.55,50.52,5.59),(5.1,.62,.45),ember)
    for i, sign in enumerate((-1,1)):
        x = sign*3.25
        box("head",f"eye_recess_{i}",(x-1.96,54.23,4.62),(3.92,1.26,.71),OBSIDIAN)
        box("head",f"eye_coal_{i}",(x-1.49,54.52,5.29),(2.98,.48,.31),heart)
        box("head",f"ceramic_brow_{i}",(x-2.13,55.52,4.77),(4.26,1.15,.73),basalt)
        box("head",f"jaw_side_plate_{i}",(x-2.16,51.33,3.82),(4.32,2.18,1.34),basalt)
    for i, (x, y, z, w, h, d) in enumerate((
            (-7.9,57.6,-3.9,3.1,7.7,4.4),(-5.3,58.5,-2.4,2.7,8.9,2.9),
            (-2.9,59,-3.8,2.2,4.4,3.8),(1.2,58.4,-3.2,2.6,4.9,3.1),
            (3.55,57.4,-4.1,3.08,6.34,3.5),(5.45,56.9,-4.6,2.93,3.15,3.32))):
        box("crown",f"chimney_shard_{i}",(x,y,z),(w,h,d),warm if i%2 else basalt)
        box("crown",f"chimney_rim_{i}",(x-.18,y+h-.45,z-.13),(w+.36,.77,d+.26),sooted)
    for side, sign in (("left",1),("right",-1)):
        arm, hand, leg, shin = (f"{part}_{side}" for part in ("arm","hand","leg","shin"))
        x = sign*14.4
        lx = sign*5.55
        rig.group(arm,(x,44,0),"torso")
        rig.group(hand,(x,31.9,.22),arm)
        rig.group(leg,(lx,26,0),"root")
        rig.group(shin,(lx,13,0),leg)
        box(arm,side+"_armature",(x-3.25,30.9,-3.72),(6.5,14.88,7.44),warm)
        box(arm,side+"_shoulder_cap",(x-4.42,41.42,-5.59),(8.84,7.22+(1.8 if sign<0 else 0),11.18),basalt)
        for i in range(4):
            start = x-3.79+1.92*i
            box(arm,f"{side}_shoulder_scoria_{i}",(start,43.05+(i%2)*1.54,-6.52),
                (1.86,4.32+(i%3)*.47,1.89),warm if i%2 else basalt)
        box(hand,side+"_forearm",(x-3.07,22.68,-3.33),(6.14,8.43,6.66),basalt)
        box(hand,side+"_forearm_slag",(x-3.36,22.01,-3.71),(6.72,4.7,7.42),warm)
        box(hand,side+"_knuckles",(x-3.76,18.52,-2.98),(7.52,5.18,6.52),warm)
        for i in range(3):
            finger_x = x-3.34+2.23*i
            box(hand,f"{side}_finger_{i}",(finger_x,15.56+(i%2)*.55,.81),
                (1.84,4.78,2.8),basalt)
            box(hand,f"{side}_finger_fault_{i}",(finger_x+.24,17.8+(i%2)*.55,3.6),
                (1.33,.69,.33),ember)
        box(hand,side+"_thumb",(x+sign*3.36-1.1,18.44,-1.08),(2.2,4.45,2.9),basalt)
        box(leg,side+"_thigh",(lx-4.03,11.58,-4.04),(8.06,14.75,8.42),basalt)
        for i in range(3):
            box(leg,f"{side}_split_knee_{i}",(lx-3.85+i*2.4,13.46+(i%2)*.95,3.95),
                (2.28,4.76,1.81),warm)
        box(shin,side+"_shin",(lx-3.53,2.3,-3.87),(7.06,11.52,7.97),sooted)
        box(shin,side+"_shin_plate",(lx-3.8,3.14,3.74),(7.6,9.5,1.73),basalt)
        box(shin,side+"_planted_foot",(lx-4.53,.39,-4.13),(9.06,3.9,11.5),basalt)
        for i in range(3):
            box(shin,f"{side}_foot_ash_crust_{i}",(lx-4.23+i*2.89,0,1.27),
                (2.76,1.54,6.73), warm if i==1 else sooted)
    locomotion(rig,15,.92,"crown")
    attack(rig,42)
    rig.clip("flare",64,{("furnace","scale"): [(0,(1,1,1)),(19,(1.12,1.14,1.55)),(42,(1.12,1.14,1.55)),(64,(1,1,1))],
                         ("torso","rotation"): [(0,ZERO),(19,(-13,0,0)),(42,(-14,0,0)),(64,ZERO)],
                         ("head","rotation"): [(0,ZERO),(19,(-19,5,-2)),(42,(-21,-5,2)),(64,ZERO)],
                         ("arm_left","rotation"): [(0,ZERO),(19,(-18,0,-35)),(42,(-18,0,-35)),(64,ZERO)],
                         ("arm_right","rotation"): [(0,ZERO),(19,(-18,0,35)),(42,(-18,0,35)),(64,ZERO)]})
    return rig


def main(destination):
    destination.mkdir()
    models = (wizard(), *(person(name,p) for name,p in PASTORAL.items()),
              cinderhart(), *(person(name,p,orc=True) for name,p in ORCS.items()))
    entities = {rig.name: rig.write(destination) for rig in models}
    write_json(destination/"sources.json", {"schema": 1, "pack": "lantern_road",
                                             "entities": entities, "gear": {}, "icons": {}})


if __name__ == "__main__":
    main(Path(sys.argv[1]))
