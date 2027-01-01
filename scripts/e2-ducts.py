# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Thermal Dynamics 2.5.6.1 saved connections and original private sprite layers."""
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

from PIL import Image


# TDDucts registration offsets. Item, fluid and energy cores are six pixels wide.
TYPES = {
    ('duct_0',0): ('energy_basic','lead'),
    ('duct_0',5): ('energy_super','enderium'),
    ('duct_16',0): ('fluid_fragile_transparent','copper'),
    ('duct_16',2): ('fluid_hardened_transparent','invar'),
    ('duct_32',0): ('item_transparent','tin'),
    ('duct_32',1): ('item_opaque','tin'),
    ('duct_64',0): ('transport_basic','copper'),
    ('duct_64',1): ('transport_long_range','lead'),
    ('duct_64',2): ('transport_linking','enderium'),
}
TRANSPORT_ALPHA = {'transport_basic':96,'transport_long_range':80,'transport_linking':128}
TILES = {'thermaldynamics:duct_'+name:name for name,_ in TYPES.values()}
FACES = ('down','up','north','south','west','east')
DIRECTIONS = ((0,-1,0),(0,1,0),(0,0,-1),(0,0,1),(-1,0,0),(1,0,0))
AXES = (1,1,2,2,0,0)
# Explicit endpoints only. Arbitrary tiles, foreign conduits and solid blocks are not ports.
ENDPOINTS = {
    'item': frozenset(('minecraft:chest minecraft:trapped_chest minecraft:hopper minecraft:furnace '
                       'actuallyadditions:giantchest actuallyadditions:giantchestlarge actuallyadditions:giantchestmedium '
                       'mekanism:bin quark:quark_chest xu2:tiletrashcan').split()),
    'fluid': frozenset(('mekanism:fluid_tank xu2:tank65536 minecraft:bucketstorage '
                        'industrialforegoing:protein_generator_tile industrialforegoing:mob_slaughter_factory_tile '
                        'nuclearcraft:water_source nuclearcraft:water_source_compact').split()),
    'energy': frozenset(('mekanism:energycube mekanismgenerators:solar_generator '
                         'mekanismgenerators:advanced_solar_generator appliedenergistics2:energy_acceptor').split()),
    'transport': frozenset(),
}
PORT_IDS = frozenset.union(*ENDPOINTS.values())


def compatible(kind, other, fluid, adjacent_fluid):
    family = kind.split('_')[0]
    if other in ENDPOINTS[family]:
        return True
    if not other.startswith(family+'_'):
        return False
    if family=='energy':
        return kind==other  # DuctUnitEnergy requires equal transfer limits.
    if family=='fluid':
        return not fluid or not adjacent_fluid or fluid==adjacent_fluid
    if family=='transport':
        # Only a linking duct joins the basic and long-range grids.
        return {kind,other} != {'transport_basic','transport_long_range'}
    return True


class SavedVisuals:
    """Resolve masks across chunk boundaries without copying inventories into visual evidence."""
    def __init__(self):
        self.tiles = {}
        self.ports = {}

    def add(self, world, tag):
        tile = str(tag.get('id',''))
        if tile not in TILES and tile not in PORT_IDS:
            return
        x,y,z = (int(tag[k]) for k in 'xyz')
        key = world,x,y,z
        if tile in PORT_IDS:
            self.ports[key] = tile
            return
        if y not in range(256):
            raise ValueError('Invalid Thermal duct height')
        connections = tuple(map(int,tag.get('Connections',(0,)*6)))
        if len(connections)!=6 or any(c not in range(4) for c in connections):
            raise ValueError('Invalid Thermal duct connections')
        attachments = 0
        for attachment in tag.get('Attachments',()):
            side = int(attachment['side'])
            if side not in range(6):
                raise ValueError('Invalid Thermal attachment side')
            attachments |= 1<<side
        stack = tag.get('Fluid',{}).get('ConnFluid',{})
        fluid = (str(stack['FluidName']),stack.get('Tag')) if 'FluidName' in stack else None
        self.tiles[key] = TILES[tile],connections,attachments,fluid

    def rows(self):
        for (world,x,y,z),(kind,connections,attachments,fluid) in self.tiles.items():
            mask = 0
            for side,(dx,dy,dz) in enumerate(DIRECTIONS):
                # ConnectionType.NORMAL, BLOCKED, ENERGY, FORCED in Forge facing order.
                if connections[side]==1 or (connections[side]==2 and not kind.startswith('energy_')):
                    continue
                pos = world,x+dx,y+dy,z+dz
                if attachments & (1<<side) or connections[side]==3:
                    mask |= 1<<side
                    continue
                adjacent = self.tiles.get(pos)
                if adjacent:
                    other,links,ports,adjacent_fluid = adjacent
                    facing = side^1
                    if links[facing]==1 or (links[facing]==2 and not other.startswith('energy_')) or ports & (1<<facing):
                        continue
                else:
                    other,adjacent_fluid = self.ports.get(pos,''),None
                if compatible(kind,other,fluid,adjacent_fluid):
                    mask |= 1<<side
            yield world/'furnishings',[x,y,z,mask,'duct']


def tube(mask, radius, slot):
    """Box faces use block-relative UVs for the source's cross-shaped texture."""
    lo,hi = [8-radius]*3,[8+radius]*3
    def box(start,end,omit):
        return {'from':start,'to':end,'faces':{face:dict(texture='#'+slot) for i,face in enumerate(FACES)
                                             if not omit & (1<<i)}}
    elements = []
    if mask!=63:
        elements.append(box(lo,hi,mask))
    for side,axis in enumerate(AXES):
        if mask & (1<<side):
            start,end = lo.copy(),hi.copy()
            if side%2:
                start[axis],end[axis] = hi[axis],16
            else:
                start[axis],end[axis] = 0,lo[axis]
            elements.append(box(start,end,3<<(side&~1)))
    return elements


def frame(mask, radius, slot):
    # RenderDuct uses an octagonal tube for through runs. Vanilla elements can
    # rotate the four bevels around a single axis. Junctions use box segments.
    if mask not in (3,12,48):
        return tube(mask,radius,slot)
    axis = {3:1,12:2,48:0}[mask]
    half = .1812*16
    elements = []
    for bevel in (False,True):
        distance = (radius+half)/math.sqrt(2) if bevel else radius
        width = (radius-half)/math.sqrt(2) if bevel else half
        for side,normal in enumerate(AXES):
            if normal==axis:
                continue
            start,end = [8-width]*3,[8+width]*3
            start[axis],end[axis] = 0,16
            start[normal] = end[normal] = 8+(distance if side%2 else -distance)
            element = {'from':start,'to':end,'faces':{FACES[i]:dict(texture='#'+slot) for i in (side,side^1)}}
            if bevel:
                element['rotation'] = dict(origin=[8,8,8],axis='xyz'[axis],angle=45)
            elements.append(element)
    return elements


def geometry(kind,mask):
    if kind in TRANSPORT_ALPHA:
        return frame(mask,7.92,'frame')+frame(mask,7.8408,'glass')
    result = tube(mask,3,'base')
    if kind.startswith('energy_'):
        result += tube(mask,2.97,'redstone')
    if kind=='energy_super':
        result += frame(mask,6,'frame')+frame(mask,5.94,'cryotheum')
    return result


def adapt(path,rows,traits,assets,write,spec):
    foundation = next(s for s in json.loads(Path(__file__).with_name('e2-adapters.json').read_text())['adapters']
                      if s['namespace']=='thermalfoundation')
    with zipfile.ZipFile(path) as jar:
        def image(archive,src):
            if archive.getinfo(src).file_size > 2 << 20:
                raise ValueError('Oversized Thermal duct texture')
            with Image.open(io.BytesIO(archive.read(src))) as im:
                if im.format!='PNG' or im.width>512 or im.height>4096 or im.height%im.width:
                    raise ValueError('Invalid Thermal duct texture')
                return im.convert('RGBA')

        def save(im,alpha=None,animation=None):
            if alpha is not None:
                im.putalpha(im.getchannel('A').point(lambda a:alpha if a else 0))
            out=io.BytesIO()
            im.save(out,format='PNG')
            data=out.getvalue()
            name='source_'+hashlib.sha256(data).hexdigest()
            dest=assets/'textures/block'/(name+'.png')
            dest.write_bytes(data)
            if animation is not None:
                write(dest.with_suffix('.png.mcmeta'),dict(animation=animation))
            return 'forge_unification:block/'+name

        def base(stem):
            sources.add('thermaldynamics:blocks/duct/base/'+stem)
            return image(jar,'assets/thermaldynamics/textures/blocks/duct/base/'+stem+'.png')

        for key,row in rows.items():
            name=row.get('legacy','').removeprefix('thermaldynamics:')
            selected=TYPES.get((name,row['variant']))
            if not selected or row.get('original'):
                continue
            kind,metal=selected
            sources=set()
            textures={}
            original=dict(archiveSha256=spec['sha256'],tile=kind)
            if kind in TRANSPORT_ALPHA:
                textures.update(frame=save(base(metal+'_trans')),glass=save(base('green_glass'),TRANSPORT_ALPHA[kind]))
            else:
                metal_image=base(metal)
                if kind!='item_opaque':
                    cutout=base('trans')
                    size=max(metal_image.width,cutout.width)
                    metal_image=metal_image.resize((size,size),Image.Resampling.NEAREST)
                    cutout=cutout.resize((size,size),Image.Resampling.NEAREST)
                    metal_image.paste((0,0,0,0),mask=cutout.getchannel('A').point(lambda a:255 if a else 0))
                textures['base']=save(metal_image)
            if kind=='energy_basic':
                textures['redstone']=save(base('redstone_background'))
            if kind=='energy_super':
                other=Path(path).with_name(foundation['archive'])
                if not other.is_file():
                    continue
                if other.is_symlink() or hashlib.sha256(other.read_bytes()).hexdigest()!=foundation['sha256']:
                    raise ValueError('Thermal Foundation duct source mismatch')
                original['fluidArchiveSha256']=foundation['sha256']
                textures['frame']=save(base('electrum_trans'))
                with zipfile.ZipFile(other) as fluids:
                    for slot,alpha in [('redstone',255),('cryotheum',96)]:
                        src='assets/thermalfoundation/textures/blocks/fluid/'+slot+'_still.png'
                        sources.add('thermalfoundation:blocks/fluid/'+slot+'_still')
                        textures[slot]=save(image(fluids,src),alpha,json.loads(fluids.read(src+'.mcmeta'))['animation'])
            original['textures']=sorted(sources)
            textures['particle']=next(iter(textures.values()))
            target=key.split(':')[1]
            variants={}
            for mask in range(64):
                model=target+('_part_'+str(mask) if mask else '')
                body=dict(textures=textures,elements=geometry(kind,mask),ambientocclusion=False)
                write(assets/'models/block'/(model+'.json'),body)
                variants['part='+str(mask)]=dict(model='forge_unification:block/'+model)
            write(assets/'blockstates'/(target+'.json'),dict(variants=variants))
            row.update(ducts=True,ductStates=64,original=original)
            traits[key]['surface']='duct'
