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
    if 'blockshingleslab' in name:
        family, base = 'brick', (173, 81, 51)
    if key == 'industrialforegoing:tree_fluid_extractor':
        family, base = 'panel', (99, 104, 108)
    if 'blocktimberframe_' in name:
        family, base = 'grain', (113, 79, 52)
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
    if 'detail' in entry:
        # Use the same grain on adjoining pieces of the same building material.
        entry = dict(entry, legacy='architecturecraft:'+family,
                     family={'wood':'grain','marble':'rock','glass':'glass','brick':'brick','stone':'rock'}[family])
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
            if 'blocktimberframe_' in entry['legacy']:
                style = entry['legacy'].split('oak_')[-1]
                beam = x in (0,1,14,15) or y in (0,1,14,15)
                if style in ('doublecrossed','onecrossedlr'):
                    beam |= abs(x-y) < 2
                if style in ('doublecrossed','onecrossedrl'):
                    beam |= abs(x+y-15) < 2
                if style == 'downgated':
                    beam |= y > 8 and x%5 < 2
                if style == 'sideframed':
                    beam |= x in (7,8)
                base = (94,63,41) if beam else (212,193,153)
            elif family == 'plant':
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


def architectural_surface(key):
    """Keep the saved shape, turn, support side and broad material class."""
    _, number, surface, turn, side = key.split(':')[1].split('_')
    kind, turn, side = int(number), int(turn), int(side)
    entry = describe('architecturecraft:'+surface, 0)
    entry.update(legacy=key, detail=kind, turn=turn, side=side, family=surface,
                 color={'wood': (141, 98, 60), 'stone': (127, 127, 122), 'marble': (219, 219, 213),
                        'glass': (167, 209, 216), 'brick': (140, 137, 134)}[surface])
    if kind in (0, 1, 2, 7, 8, 9, 91, 92, 93):
        entry['shape'] = 'stair'+str((2, 0, 3, 1)[turn]+4*side)
    elif kind == 90:
        entry['shape'] = 'upper' if side else 'lower'
    return entry


def architecture_model(entry, model):
    """Build original 16-unit joinery and masonry with integral, bounded boxes."""
    kind = entry['detail']
    parts = []

    def box(x, y, z, x2, y2, z2):
        if entry['side']:
            y, y2 = 16-y2, 16-y
        lower, upper = [x,y,z], [x2,y2,z2]
        if not all(0 <= a < b <= 16 for a,b in zip(lower,upper)):
            raise ValueError('Invalid building detail')
        parts.append({'from':lower, 'to':upper, 'faces':{
            face:dict(texture='#all') for face in ('up','down','east','west','north','south')}})

    if kind in (0,1,2,7,8,9):
        for i in range(8):
            box(0,2*i,2*i,16,2*i+2,2*i+2)
            if i:
                box(0,2*i-2,2*i,16,2*i,2*i+2)
    elif kind in (3,4):
        for i in range(8):
            box(0,0,2*i,16,2+min(i,7-i)*3,2*i+2)
    elif kind in (10,11,12,13,15,16):
        if kind == 16:
            box(5,0,5,11,16,11)
        else:
            start = 8 if kind in (11,12,13) else 2
            for z in range(8 if kind in (12,13) else 2,14,2):
                inset = 2 + (2 if z in (2,12) else 0)
                box(max(start,inset),0,z,16-inset,16,z+2)
    elif kind in (20,22,56):
        for a,b,inset in ((0,3,0),(3,5,1),(5,7,2),(7,16,3)):
            lo,hi = (a,b) if kind == 20 else (16-b,16-a)
            box(inset,lo,inset,16-inset,hi,16-inset)
    elif kind in (24,26):
        box(0,0,0,16,16,13)
        for x in ((1,6,11) if kind == 24 else (2,)):
            box(x,1,13,x+(3 if kind == 24 else 12),15,16)
    elif kind == 30:
        for x in (0,14):
            box(x,0,6,x+2,16,10)
        for y in (0,14):
            box(2,y,6,14,y+2,10)
        box(7,2,7,9,14,9)
        box(2,7,7,7,9,9)
        box(9,7,7,14,9,9)
    elif kind in (61,62,66,67,68,19,38):
        profiles = {61:(0,4,7,9,10,11,12,12),62:(0,2,4,6,7,8,9,10),
                    66:(0,0,1,2,4,7,10,14),67:(0,2,4,6,8,10,11,12),68:(8,9,10,11,11,12,12,12)}
        for i,height in enumerate(profiles.get(kind,(0,2,5,8,10,11,12,12))):
            box(i*2,height,0,i*2+2,16,16)
    elif 70 <= kind <= 88:
        slope = kind in (70,71,72,80,85,86,87,88)
        for i in range(4):
            bottom = i*3 if slope else 0
            top = bottom+5 if slope else 16
            box(i*4,top-2,6,i*4+4,top,10)
            if not slope:
                box(i*4,0,6,i*4+4,2,10)
            box(i*4+1,0 if slope else 2,7,i*4+3,top-2,9)
        if kind in (78,79,81,82,83):
            box(0,0,2,4,16,6)
    else:
        raise ValueError('Unsupported architectural detail')
    return dict(textures={'all':model,'particle':'#all'}, elements=parts)
