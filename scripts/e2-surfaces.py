# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Original private preview surfaces selected from saved block semantics."""
import hashlib
import random
import re

from PIL import Image


# Ordered rules keep e.g. marble deposits distinct from machine casings.
STYLES = (
    ('plant', 'waterlily|trollber|block_wild|aloe|chamomile|horsetail|mushgloom|cicada|cohosh|enderlilly|candelilla|orchid|thistle|vishroom|thorn_rose|mallow|lotus|blue_fire|sapling|flower(?!pot)|trollvidr|seaweed|bamboo|garden|plant|crop|ivy|vine|roots$|hemp|ginseng|sprout|herb|fern|mushroom|reeds|wildberry|hops|bush|wheat|lilypad|firefly|^pam', (84, 137, 54)),
    ('canopy', 'leaves|hedge|leaf_', (60, 107, 53)),
    ('glass', 'glass|window|force_field|fused_quartz|hard_ice', (153, 208, 219)),
    ('water', 'river/|hot_spring_water|^water$|fluid_water', (48, 111, 173)),
    ('liquid', 'poison|crude_oil|petroleum|fluid|blood|sewage|molten', (58, 56, 59)),
    ('ore', '(^|_)ore|_ore$|resources|oreblock|customore', (115, 111, 105)),
    ('grain', 'thatch|log|wood|root|thorns|plank|bark|crate|barrel|chest|fence', (116, 82, 53)),
    ('cloud', 'cloud', (220, 231, 241)),
    ('facets', 'slime|coral|crystal|aurora|prismarine|quartz|gem|amethyst', (89, 179, 176)),
    ('brick', 'wall|archaic_edge|brick|tile|pillar|castle|cobble|ruin|carved|shingle', (151, 146, 138)),
    ('rock', 'alabaster|marble|limestone|stone|rock|slate|obsidian|basalt|jasper|steinn|speleothem|netherrack|block_misc', (111, 111, 113)),
    ('soil', 'soil|earth|mud|dirt|sand|turf|grass|ash|gravel|flesh|biome_block|clay|snow|ground', (125, 93, 67)),
    ('lamp', 'glow|lantern|lamp|light|torch|illumin|lumen', (234, 187, 94)),
    ('conduit', 'duct|transmitter|cable|wire|pipe|conduit|connector|tube', (87, 95, 99)),
    ('hive', 'hive|honey|comb', (186, 129, 47)),
    ('panel', '.', (96, 107, 113)),
)
COLORS = {
    'deadrock': (76, 73, 82), 'flesh': (154, 76, 70), 'jasper': (156, 92, 77),
    'marble': (218, 219, 212), 'basalt': (62, 63, 71), 'limestone': (199, 183, 149),
    'slate': (80, 86, 93), 'mud': (83, 66, 56), 'ash_block': (117, 112, 110),
    'moonturf_dark': (65, 64, 71), 'moonturf': (157, 154, 157), 'dry_earth': (166, 123, 87),
    'blood': (132, 27, 32), 'crude_oil': (32, 29, 38), 'grass': (92, 145, 54),
    'dark_leaves': (39, 69, 51), 'obsidian': (43, 33, 60), 'netherrack': (111, 58, 56),
    'aqua': (57, 151, 224), 'ignis': (221, 72, 37), 'terra': (84, 186, 47),
    'ordo': (226, 226, 217), 'aer': (247, 217, 58), 'perditio': (66, 56, 77),
}


def describe(key, meta):
    name = key.split(':')[1]
    family, _, base = next(style for style in STYLES if re.search(style[1], name))
    shape = 'cube'
    if 'stair' in name:
        shape = 'stair'+str(meta & 7)
    elif 'slab' in name and 'double' not in name:
        shape = 'upper' if meta & 8 else 'lower'
    if ('stair' in name or 'slab' in name) and family == 'panel':
        family, base = 'grain', (133, 94, 61)
    color = next((rgb for token, rgb in COLORS.items() if token in name), base)
    light = 14 if family == 'lamp' or 'blue_fire' in name or 'molten' in name else 8 if 'firefly' in name or 'crystal' in name else 0
    return dict(family=family, color=color, variant=meta, shape=shape, light=light, legacy=key)


def swatch(entry):
    family = entry['family']
    variant = entry['variant']
    if entry['shape'].startswith('stair'):
        variant = 0
    elif entry['shape'] != 'cube':
        variant &= 7
    seed = hashlib.sha256((entry['legacy']+'@'+str(variant)).encode()).digest()
    rng = random.Random(seed)
    rgb = tuple(v + rng.randint(-10, 10) for v in entry['color'])
    trim = tuple(75 + v % 165 for v in seed[:3])
    image = Image.new('RGBA', (16, 16))
    for y in range(16):
        for x in range(16):
            base, shade = rgb, rng.randint(-10, 10)
            u, v = x % 8, y % 8
            if family == 'plant':
                stem = 7 + (y//5 + seed[0]) % 2
                if y < 4 and abs(x-8) < 3:
                    base = trim
                elif x != stem and not (2 < x < 14 and (y-abs(x-8)) % 6 < 2 and y > 4):
                    continue
            elif family == 'glass':
                if x not in (0, 15) and y not in (0, 15) and (x+y) % 16 not in (5, 7):
                    continue
            elif family == 'canopy':
                if rng.random() < 0.15:
                    continue
                shade += rng.randint(-26, 21)
            elif family == 'ore':
                if (u-2-v//4)**2 + (v-3-x//8)**2 < 5:
                    base, shade = trim, shade + (3-v)*16
            elif family == 'grain':
                shade += ((x*7 + (y//4 if x%3 else 0)) % 9 - 4)*4
            elif family in ('panel', 'conduit', 'lamp'):
                if x in (0,15) or y in (0,15):
                    shade -= 35
                elif x in (1,14) or y in (1,14):
                    shade += 24
                elif family == 'panel' and 3 <= x <= 12 and 4 <= y <= 10:
                    base = trim if y in (5,6) and x < 10 else (42, 46, 52)
                elif family == 'conduit' and 5 <= x <= 10:
                    base = trim
            elif family in ('brick','hive'):
                if y % 4 == 0 or (x + (y//4)*4) % 8 == 0:
                    shade -= 41
                elif y % 4 == 1:
                    shade += 16
            elif family == 'facets':
                shade += 22 if u <= v else -24
            elif family in ('cloud','liquid','water'):
                shade = shade//2 + ((y + x//6) % 4)*3
            else:
                shade += ((seed[(x//3+y//2*5)%32] % 17)-8)
            image.putpixel((x,y),tuple(max(0,min(255,c+shade)) for c in base)+(255,))
    return image
