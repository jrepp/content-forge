# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Restore Magic Bees, Extra Bees and Forestry column models from pinned private jars."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image


# EnumBeeHives and EnumHiveType use ordinal metadata, not blockstate file order.
MAGIC = (('curious',12),('unusual',12),('resonant',12),('deep',4),('infernal',15),('oblivion',7))
EXTRA = ('water','rock','nether','marble')
# EnumForestryWoodType is distinct from the TreeDefinition order for foliage.
WOODS = (
    'larch teak acacia lime chestnut wenge baobab sequoia kapok ebony mahogany balsa '
    'willow walnut greenheart cherry mahoe poplar palm papaya pine plum maple citrus '
    'giganteum ipe padauk cocobolo zebrawood'
).split()
OAK = {'blocks/log_oak':'minecraft:block/oak_log', 'blocks/log_oak_top':'minecraft:block/oak_log_top'}


def species(page, meta, size):
    offset = page*size
    if not 0 <= offset < len(WOODS) or not 0 <= meta <= 15:
        raise ValueError('Invalid Forestry wood metadata')
    # BlockForestryLog takes the remainder by the number of species on this page.
    return WOODS[offset + meta % min(size,len(WOODS)-offset)]


def wood(page, meta):
    return species(page,meta,4), ('y','x','z','none')[meta >> 2]


def timber(name, meta):
    match = re.fullmatch(r'(logs|planks|fences|slabs)\.(double\.)?(?:fireproof\.)?(\d+)',name)
    if match:
        kind,double,page = match.groups()
        page = int(page)
        if kind == 'logs':
            variant,axis = wood(page,meta)
            return variant,'log','axis='+axis
        if kind == 'slabs':
            variant = species(page,meta & 7,8)
            if double:
                return variant,'double_slab','normal'
            return variant,'slab','half='+('top' if meta & 8 else 'bottom')
        if kind == 'fences':
            return species(page,meta,16),'fence',None
        return species(page,meta,16),'planks','normal'
    named = re.fullmatch(r'(stairs|fence\.gates)\.(?:fireproof\.)?([a-z]+)',name)
    if named and named[2] in WOODS:
        if named[1]=='stairs':
            facing = ('east','west','south','north')[meta & 3]
            half = 'top' if meta & 4 else 'bottom'
            return named[2],'stairs',f'facing={facing},half={half},shape=straight'
        facing = ('south','west','north','east')[meta & 3]
        return named[2],'fence_gate',f'facing={facing},in_wall=false,open={str(bool(meta & 4)).lower()}'
    return None


PARENTS = {'block/half_slab':'block/slab','block/upper_slab':'block/slab_top',
           'block/fence_gate_closed':'block/template_fence_gate','block/fence_gate_open':'block/template_fence_gate_open'}


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    root = 'assets/'+ns+'/'
    with zipfile.ZipFile(path) as jar:
        files = set(jar.namelist())

        def read(file):
            info = jar.getinfo(root+file)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized hive or wood resource')
            return jar.read(info)

        def texture(ref):
            if ns == 'forestry' and ref in OAK:
                return OAK[ref]
            if not ref.startswith(ns+':') or not re.fullmatch(r'blocks/(?:[a-z0-9_]+/)*[a-z0-9_.]+',ref.split(':',1)[1]):
                raise ValueError('Unexpected hive or wood texture '+ref)
            source = 'textures/'+ref.split(':')[1]+'.png'
            data = read(source)
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096 or image.height % image.width:
                    raise ValueError('Invalid hive or wood PNG')
                image.verify()
            key = 'source_'+hashlib.sha256(data).hexdigest()
            dest = assets/'textures/block'/(key+'.png')
            dest.write_bytes(data)
            if root+source+'.mcmeta' in files:
                write(dest.with_suffix('.png.mcmeta'),json.loads(read(source+'.mcmeta')))
            return 'forge_unification:block/'+key

        for full,row in rows.items():
            legacy = row.get('legacy','')
            if row.get('original') or not legacy.startswith(ns+':'):
                continue
            name = legacy.split(':')[1]
            meta = row['variant']
            timber_state = timber(name,meta) if ns=='forestry' else None
            rotation = {}
            if legacy == 'magicbees:hiveblock' and 0 <= meta < len(MAGIC):
                variant,light = MAGIC[meta]
                source = 'blockstates/hiveblock.json'
                state = json.loads(read(source))['variants']['hivetype='+variant]
                body = json.loads(read('models/block/'+state['model'].removeprefix('magicbees:')+'.json'))
                row['light'] = traits[full]['light'] = light
            elif legacy == 'extrabees:hive' and 0 <= meta < len(EXTRA):
                variant = EXTRA[meta]
                source = 'blockstates/hive.json'
                doc = json.loads(read(source))
                body = dict(parent='block/'+doc['defaults']['model'],textures=doc['variants']['type'][variant]['textures'])
                # BlockExtraBeeHives sets the vanilla light fraction to 0.2.
                row['light'] = traits[full]['light'] = 3
                if variant == 'water':
                    traits[full]['surface'] = 'glass'
            elif timber_state:
                variant,kind,selector = timber_state
                source = 'blockstates/arboriculture/'+kind+'.json'
                doc = json.loads(read(source))
                if kind == 'fence':
                    state = next(part['apply'] for part in doc['multipart'] if 'when' not in part)
                else:
                    state = doc['variants'][selector]
                if kind in ('fence','fence_gate'):
                    traits[full]['surface'] = 'joinery'
                rotation = {k:v for k,v in state.items() if k in ('x','y','uvlock')}
                body = json.loads(read('models/block/'+state['model'].removeprefix('forestry:')+'.json'))
                # Forestry retextures one acacia template per species, including fireproof logs.
                body['textures'] = {k:v.removesuffix('.acacia')+'.'+variant for k,v in body['textures'].items()}
            elif legacy == 'forestry:wood_pile' and meta == 0:
                variant = 'wood_pile'
                source = 'blockstates/wood_pile.json'
                state = json.loads(read(source))['variants']['normal']
                body = json.loads(read('models/block/'+state['model'].removeprefix('forestry:')+'.json'))
                traits[full]['surface'] = 'joinery'
            else:
                continue
            slots = body['textures']
            result = dict(textures={k:texture(v) for k,v in slots.items()})
            if body.get('elements'):
                result['elements'] = body['elements']
            else:
                result['parent'] = 'minecraft:'+PARENTS.get(body['parent'],body['parent'])
            target = full.split(':')[1]
            block = dict(model='forge_unification:block/'+target,**rotation)
            write(assets/'models/block'/(target+'.json'),result)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':block}))
            row.update(hives=True,original=dict(archiveSha256=spec['sha256'],blockstate=root+source,
                                                variant=variant,textures=sorted(set(slots.values()))))
