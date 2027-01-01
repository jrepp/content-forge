# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Original joinery, pottery and garden models for the private 1.20.4 preview."""
from collections import defaultdict
import hashlib
import json
import random

from PIL import Image

ACCENTS = {
    'iron': (64, 70, 76), 'gold': (208, 151, 55), 'wax': (245, 218, 150),
    'ember': (255, 178, 43), 'linen': (231, 219, 180), 'ink': (40, 39, 46),
    'wine': (135, 48, 42), 'teal': (43, 105, 100), 'blue': (55, 77, 118),
    'clay': (179, 92, 60), 'walnut': (88, 54, 37), 'biscuit': (194, 124, 53),
    'green': (85, 123, 63), 'glass': (170, 222, 226),
}
WOODS = [(158,119,74),(102,69,44),(211,186,126),(161,111,77),(175,89,55),(79,51,36),(135,109,80)]
HERBS = {
    'aloe_vera':(111,176,106), 'chamomile':(255,246,207), 'horsetail':(142,177,77),
    'ginseng':(195,47,37), 'cohosh':(106,72,148), 'wind_thistle':(201,126,202),
    'marsh_mallow':(255,190,204), 'cloudsbluff':(118,184,238), 'blood_orchid':(203,39,57),
    'wildberry_bush':(180,39,75), 'grape_stem':(103,57,136), 'chili_crop':(220,44,26),
    'tomato_crop':(214,53,38), 'sapling':(82,141,55), 'core_root':(219,158,81),
    'mooncap_mushroom':(139,211,244), 'deathstalk_mushroom':(157,72,119),
}


def tile(color, name):
    image = Image.new('RGBA',(16,16))
    rng = random.Random(name)
    for y in range(16):
        for x in range(16):
            shade = rng.randint(-9,9)
            if name == 'glass' and x not in (0,15) and y not in (0,15) and (x+y)%11:
                continue
            image.putpixel((x,y),tuple(max(0,min(255,c+shade)) for c in color)+(255,))
    return image


def herb(name, variant):
    image = Image.new('RGBA',(16,16))
    def paint(x,y,color,shade=0):
        if 0<=x<16 and 0<=y<16:
            image.putpixel((x,y),tuple(max(0,min(255,c+shade)) for c in color)+(255,))
    bloom=HERBS[name]
    if name.endswith('mushroom'):
        for x,y in ((6,6),(11,10)):
            for h in range(y,16):
                paint(x,h,(220,193,153))
                paint(x+1,h,(169,144,114))
            for dx in range(-4,5):
                for h in range(4-abs(dx)//2):
                    paint(x+dx,y-h,bloom,23*h-45)
            paint(x-2,y-2,(254,226,185))
        return image
    seed=hashlib.sha256(name.encode()).digest()
    for i,x in enumerate((4,8,12)):
        top=2+(seed[i]%5 if i!=1 else 0)
        for y in range(15,top-1,-1):
            stem=x+(8-x)*(y-top)//(16-top)
            paint(stem,y,(59,108,41),y%3*8)
            if y%3==i:
                side=1 if y%2 else -1
                for j in (1,2,3):
                    paint(stem+j*side,y-j//2,(82,141,52),j*5)
                    paint(stem+j*side,y-j//2-1,(64,118,44),j*7)
        if name in ('aloe_vera','horsetail','sapling'):
            for y in range(top,12):
                paint(x,y,bloom,10-y*3)
                paint(x+1,y+1,bloom,-25)
        else:
            for dx,dy in ((-1,0),(1,0),(0,-1),(0,1)):
                paint(x+dx,top+dy,bloom,dy*-20)
            paint(x,top,(236,181,56))
    return image


def style(entry):
    namespace,name=entry['legacy'].split(':')
    meta=entry['variant']
    if entry['legacy'] in ('gardenstuff:metal_lattice','chisel:ironpane'):
        entry.update(family='joinery',screen=True,color=(52,60,62) if name=='metal_lattice' else (90,98,108))
        return
    if entry['legacy']=='tconstruct:tooltables' and meta in range(6):
        entry.update(family='joinery',color=WOODS[0])
        return
    if entry['legacy']=='immersiveengineering:metal_decoration2' and meta in (4,5,6):
        entry.update(family='joinery',color=(66,69,74),light=15 if meta==4 else 0)
        return
    if entry['legacy']=='forestry:candle' and meta in range(1,6):
        entry.update(family='joinery',color=ACCENTS['wax'],light=14)
        return
    if namespace=='bibliocraft':
        entry.update(family='joinery',rotates=True,color=WOODS[min(meta,6)])
        if name=='bookcase':
            entry['bookcase']=True
        if name.startswith(('lamp','lantern')):
            entry['light']=14
        return
    if namespace!='rustic':
        return
    if name in HERBS:
        entry.update(family='plant',herb=name)
        if name=='mooncap_mushroom':
            entry['light']=6
        return
    wood=(117,86,59) if 'ironwood' in name else (168,139,78)
    if name in ('log','planks'):
        entry.update(family='grain',color=wood if not meta&1 else (96,78,62))
    elif name in ('leaves','grape_leaves'):
        entry.update(family='canopy',color=(105,127,56) if not meta&1 else (55,91,62))
    elif 'slab' in name or 'stairs' in name:
        entry.update(family='grain',color=wood)
        if 'slab' in name and 'double' not in name:
            entry['shape']='upper' if meta&1 else 'lower'
    elif name=='clay_wall':
        entry.update(family='soil',color=(219,202,171))
    elif name=='fertile_soil':
        entry.update(family='soil',color=(90,60,43))
    else:
        for i,kind in enumerate(('oak','spruce','birch','jungle','acacia','big_oak')):
            if name.endswith('_'+kind):
                wood=WOODS[i]
        entry.update(family='joinery',color=wood)
        if name.startswith(('candle','chandelier')) or 'lantern' in name:
            entry['light']=14


def orientations(world, *, ae2=False, tanks=False, kitchen=False, mekanism=False, botania=False, shape_links=None, ducts=False, devices=False, chests=False, furniture=False):
    # Store only display properties and approved XP volumes. Keep ownership and inventory private.
    import nbtlib as n
    from pathlib import Path
    import runpy
    if ae2:
        wire = runpy.run_path(str(Path(__file__).with_name('e2-ae2.py')))['wire']
    if tanks:
        saved_volume = runpy.run_path(str(Path(__file__).with_name('e2-openblocks.py')))['saved_volume']
    if kitchen:
        kitchen_adapter = runpy.run_path(str(Path(__file__).with_name('e2-kitchen.py')))
        dye = kitchen_adapter['saved_dye']
        kitchen_visuals = kitchen_adapter['SavedVisuals']()
    if mekanism:
        visuals = runpy.run_path(str(Path(__file__).with_name('e2-mekanism.py')))['SavedVisuals']()
    if ducts:
        pipes = runpy.run_path(str(Path(__file__).with_name('e2-ducts.py')))['SavedVisuals']()
    if botania:
        flower = runpy.run_path(str(Path(__file__).with_name('e2-botania.py')))['saved_flower']
    if furniture:
        furnishing_part = runpy.run_path(str(Path(__file__).with_name('e2-bibliocraft.py')))['saved']
    if devices:
        device_part = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['saved']
    if chests:
        chest_parts = runpy.run_path(str(Path(__file__).with_name('e2-quark.py')))['SavedVisuals']()
    by_chunk=defaultdict(list, shape_links or {})
    for file in sorted(world.glob('**/recovery/*.nbt')):
        for tag in n.load(file)['BlockEntities']:
            part = furnishing_part(tag) if furniture else None
            if part is None and devices:
                part = device_part(tag)
            if part is not None:
                x,y,z = (int(tag[k]) for k in 'xyz')
                if not 0 <= y <= 255:
                    raise ValueError('Invalid device position')
                folder = file.parent.parent/'furnishings'
                by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,*part])
                continue
            if chests:
                chest_parts.add(file.parent.parent,tag)
            if ducts:
                pipes.add(file.parent.parent, tag)
            if mekanism:
                visuals.add(file.parent.parent, tag)
            if botania and (kind := flower(tag)) is not None:
                x,y,z = (int(tag[k]) for k in 'xyz')
                if not 0 <= y <= 255 or kind not in (1,2):
                    raise ValueError('Invalid special flower')
                folder = file.parent.parent/'furnishings'
                by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,kind,'botania_flower'])
                continue
            if kitchen:
                kitchen_visuals.add(file.parent.parent, tag)
            if kitchen and (color := dye(tag)) is not None:
                x,y,z = (int(tag[k]) for k in 'xyz')
                if not 0 <= y <= 255:
                    raise ValueError('Invalid kitchen position')
                folder = file.parent.parent/'furnishings'
                by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,color,'kitchen'])
                continue
            if ae2 and tag.get('id') == 'appliedenergistics2:blockcablebus':
                x,y,z = (int(tag[k]) for k in 'xyz')
                if not 0 <= y <= 255:
                    raise ValueError('Invalid cable position')
                folder = file.parent.parent/'furnishings'
                by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,wire(tag),'ae2_cable'])
                continue
            if tanks and str(tag.get('id')) == 'openblocks:tank':
                x,y,z=(int(tag[k]) for k in 'xyz')
                volume=saved_volume(tag)
                if volume is not None and 0 <= y <= 255:
                    folder=file.parent.parent/'furnishings'
                    by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,volume,'open_tank'])
                continue
            if str(tag.get('id'))=='mekanism:glow_panel':
                x,y,z=(int(tag[k]) for k in 'xyz')
                side,color=int(tag['side']),int(tag['colour'])
                if side not in range(6) or color not in range(16):
                    raise ValueError('Invalid glow panel')
                folder=file.parent.parent/'furnishings'
                by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,side*16+color,'panel'])
                continue
            if 'angle' not in tag:
                continue
            x,y,z=(int(tag[k]) for k in 'xyz')
            turn=int(tag['angle'])
            if turn not in range(4) or not 0<=y<=255:
                continue
            folder=file.parent.parent/'furnishings'
            by_chunk[folder/f'{x//16}.{z//16}.json'].append([x,y,z,turn,int(tag.get('filledSlots',0))>0])
    for group in (visuals if mekanism else None, pipes if ducts else None, chest_parts if chests else None,
                  kitchen_visuals if kitchen else None):
        if group is None:
            continue
        for folder,row in group.rows():
            by_chunk[folder/f'{row[0]//16}.{row[2]//16}.json'].append(row)
    for file,rows in by_chunk.items():
        file.parent.mkdir(exist_ok=True)
        file.write_text(json.dumps(rows))


def model(entry, texture, empty=False, links=0):
    name=entry['legacy'].split(':')[1]
    parts=[]
    refs={'all':texture,'particle':'#all'}
    def box(x,y,z,X,Y,Z,mat='all'):
        if not (0<=x<X<=16 and 0<=y<Y<=16 and 0<=z<Z<=16):
            raise ValueError('Invalid furniture dimensions for '+name)
        if mat!='all':
            refs[mat]='forge_unification:block/detail_'+mat
        parts.append({'from':[x,y,z],'to':[X,Y,Z],'faces':{
            face:{'texture':'#'+mat} for face in ('up','down','east','west','north','south')}})
    def legs(height):
        for x in (1,13):
            for z in (1,13):
                box(x,0,z,x+2,height,z+2)
    def candle(x,y,z):
        box(x-1,y,z-1,x+1,y+5,z+1,'wax')
        box(x-.5,y+5,z-.5,x+.5,y+7,z+.5,'ember')
    metal='gold' if 'gold' in name else 'iron'
    meta=entry['variant']
    if entry.get('screen'):
        # Half spans meet exactly at block borders. Rotate around the central post.
        box(7,0,7,9,16,9)
        for side in range(4):
            if not links & (1<<side):
                continue
            def span(x,y,z,X,Y,Z,mat='all'):
                for _ in range(side):
                    x,z,X,Z=16-Z,x,16-z,X
                box(x,y,z,X,Y,Z,mat)
            if name=='metal_lattice':
                for i in (1,5):
                    span(7,0,i,8,16,i+1)
                for i in (1,5,9,13):
                    span(8,i,0,9,i+1,7,'iron')
            else:
                for i in ((1,4) if meta!=11 else (3,)):
                    span(7.5,0,i,8.5,14 if meta==8 else 16,i+1)
                    if meta==8:
                        span(7,13,i-.5,9,14,i+1.5,'iron')
                        span(7.75,14,i+.25,8.25,16,i+.75)
                for y in ((2,11) if meta!=11 else (1,7,13)):
                    span(7,y,0,9,y+1,7,'iron')
    elif entry['legacy']=='tconstruct:tooltables':
        if meta>=4:
            box(1,0,1,15,13,15,'walnut')
            box(0,13,0,16,15,16)
            for y in ((2,6,10) if meta==4 else (3,9)):
                box(2,y-1,15,14,y+1,15.5)
                box(6,y-1,15.5,10,y,16,'gold' if meta==4 else 'iron')
        else:
            legs(12)
            box(0,12,0,16,15,16)
            for x in (1,13):
                box(x,3,3,x+2,5,13,'walnut')
            if meta==0:
                for i in (5,10):
                    box(i,15,1,i+1,15.25,15,'walnut')
                    box(1,15.25,i,15,15.5,i+1,'walnut')
            elif meta==1:
                box(2,15,2,14,15.5,14,'linen')
                box(7,15.5,3,9,16,13,'walnut')
                box(4,15.5,4,12,16,6,'walnut')
            elif meta==2:
                box(3,1,3,13,12,13,'walnut')
                box(3,15,3,13,16,13,'biscuit')
            else:
                box(1,5,1,15,7,15,'walnut')
                box(2,15,7,14,16,9,'walnut')
                box(10,15,4,14,16,12,'iron')
    elif entry['legacy']=='immersiveengineering:metal_decoration2':
        if meta==4:
            box(4,2,4,12,4,12)
            box(5,4,5,11,12,11,'wax')
            for x in (4,11):
                for z in (4,11):
                    box(x,4,z,x+1,12,z+1,'iron')
            box(3,12,3,13,13,13)
            box(5,13,5,11,14,11)
            box(7,14,7,9,16,9,'iron')
        elif meta==5:
            for z in (3,11):
                for y in (3,8,13):
                    box(0,y,z,16,y+.75,z+.75)
                    for x in (2,7,12):
                        box(x,y-1,z-.5,x+1,y+2,z+1,'iron')
        else:
            box(1,0,3,15,8,13,'wine')
            box(1,8,3,15,10,13,'iron')
            box(5,10,7,11,12,9)
            for x in (3,11):
                box(x,7,13,x+2,9,14,'gold')
    elif entry['legacy']=='forestry:candle':
        if meta!=5:
            # Torch metadata describes the direction away from the support.
            if meta in (1,2):
                box(0 if meta==1 else 7,3,7,9 if meta==1 else 16,5,9,'iron')
            else:
                box(7,3,0 if meta==3 else 7,9,5,9 if meta==3 else 16,'iron')
        y=0 if meta==5 else 5
        box(6,y,6,10,y+1,10,'gold')
        candle(8,y+1,8)
    elif name in ('bookcase','shelf','discrack','toolrack','cabinet'):
        box(0,0,0,16,16,1,'walnut')
        for x in (0,15):
            box(x,0,1,x+1,16,9)
        for y in (0,5,10,15):
            box(1,y,1,15,y+1,9)
        if name=='bookcase' and not empty:
            for row,y in enumerate((1,6,11)):
                for i in range(8):
                    x=1.5+i*1.6
                    h=3.1+((i*3+row)%4)*.22
                    box(x,y,2,x+1.5,y+h,7,('wine','teal','blue','walnut','green')[(i+row)%5])
                    box(x,y+h-.8,7,x+1.5,y+h-.5,7.12,'gold')
        elif name=='cabinet':
            for x in (1,8):
                box(x,1,9,x+7,15,10)
            box(7,7,10,9,9,11,'gold')
        elif name=='toolrack':
            for x in (3,7,11):
                box(x,6,2,x+1,8,5,'iron')
    elif name=='seat' or name.startswith('chair_'):
        legs(6)
        box(0,6,0,16,8,16)
        if name=='seat':
            box(1,8,1,15,9,15,'wine')
        for x in (1,5,9,13):
            box(x,8,0,x+2,14,1)
        box(0,14,0,16,16,2)
    elif name=='desk' or name=='table' or name.startswith('table_') or name in ('typesettingtable','furniturepaneler'):
        legs(13)
        box(1,11,3,15,13,13,'walnut')
        box(0,13,0,16,15,16)
        if name=='desk':
            box(1,15,2,10,15.4,11,'linen')
            box(12,15,3,14,16,5,'ink')
    elif name in ('case','cookiejar','vase','dinnerplate','crushing_tub'):
        if name=='case':
            box(0,0,1,16,2,15)
            box(1,2,2,15,9,14,'glass')
            box(7,2,14,9,4,15,'gold')
        elif name=='dinnerplate':
            box(3,0,3,13,1,13,'linen')
            box(4,1,4,12,1.25,12,'blue')
        elif name=='crushing_tub':
            box(0,0,0,16,2,16)
            for z in (0,14):
                box(0,2,z,16,9,z+2)
            for x in (0,14):
                box(x,2,2,x+2,9,14)
        else:
            pot='clay' if name=='vase' else 'glass'
            box(5,0,5,11,2,11,pot)
            box(3,2,3,13,9,13,pot)
            box(5,9,5,11,12,11,pot)
            box(4,12,4,12,13,12,'blue' if name=='vase' else 'walnut')
            if name=='cookiejar':
                box(4,2,4,12,6,12,'biscuit')
    elif 'lantern' in name or name.startswith('lamp'):
        if 'wood' in name:
            metal='all'
        box(4,3,4,12,12,12,'wax')
        for y in (1,12):
            box(3,y,3,13,y+2,13,metal)
        for x in (3,12):
            for z in (3,12):
                box(x,3,z,x+1,12,z+1,metal)
        box(6,14,6,10,16,10,metal)
    elif name.startswith('chandelier'):
        box(7,0,7,9,16,9,metal)
        box(1,3,7,15,5,9,metal)
        box(7,3,1,9,5,15,metal)
        for x,z in ((2,8),(14,8),(8,2),(8,14)):
            candle(x,5,z)
    elif name.startswith('candle'):
        box(5,0,5,11,2,11,metal)
        box(7,2,7,9,6,9,metal)
        box(6,6,6,10,7,10,metal)
        candle(8,7,8)
    elif name in ('chain','chain_gold'):
        for y in range(0,16,4):
            for i in (6,9):
                if y%8:
                    box(i,y,7,i+1,y+4,9,metal)
                else:
                    box(7,y,i,9,y+4,i+1,metal)
            box(7,y,7,9,y+1,9,metal)
    elif name in ('barrel','liquid_barrel','brewing_barrel','apiary'):
        box(2,0,2,14,16,14)
        for y in (2,12):
            box(1,y,1,15,y+2,15,'iron')
        box(5,6,14,11,8,15,'ink')
        if name=='brewing_barrel':
            box(7,5,14,9,7,16,'gold')
    elif name in ('crop_stake','stake_tied','rope'):
        box(7,0,7,9,16,9)
        if name=='stake_tied':
            box(0,11,7,16,13,9,'linen')
    elif name=='iron_lattice':
        for i in (1,5,10,14):
            box(i,0,7,i+1,16,8,'iron')
            box(0,i,8,16,i+1,9,'iron')
    elif name.endswith('_door'):
        box(0,0,0,16,16,2)
        for x in (1,13):
            box(x,0,2,x+2,16,3,'walnut')
        box(11,6,2,13,8,4,'gold')
    elif 'frame' in name or name in ('label','fancysign','clock'):
        box(0,0,0,16,16,2)
        box(1,1,2,15,15,2.5,'linen')
        if name=='clock':
            box(7,7,2.5,8,13,3,'ink')
            box(7,7,2.5,12,8,3,'ink')
            box(7,7,3,9,9,4,'gold')
    elif name in ('printingpress','paintingpress','typewriter'):
        box(1,0,1,15,3,15,'iron')
        box(2,3,2,14,11,6,'ink')
        box(3,6,6,13,14,7,'linen')
        for x in range(3,14,2):
            box(x,3,10,x+1,4,13,'wax')
    elif name=='gargoyle':
        box(2,0,2,14,3,14,'iron')
        box(4,3,4,12,10,11,'iron')
        box(3,9,6,13,14,15,'iron')
        for x in (4,10):
            box(x,11,15,x+2,12,16,'ember')
    else:
        raise ValueError('Unclassified furnishing '+name)
    if entry.get('light',0)>0:
        for part in parts:
            if part['faces']['up']['texture'] in ('#ember','#wax','#glass'):
                part['shade']=False
        return dict(textures=refs,elements=parts,ambientocclusion=False)
    return dict(textures=refs,elements=parts)
