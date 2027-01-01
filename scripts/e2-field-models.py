# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private static art adapters for planted crops, timber and mounted fixtures."""
import hashlib
import io
import json
from pathlib import Path
import re
import runpy
import zipfile
from PIL import Image

# Mekanism 9.8 EnumColor.DYES uses dye damage order, not the enum's ordinal order.
COLORS = ('000000','ff0000','00aa00','964b00','0000aa','aa00aa','00ffff','aaaaaa',
          '555555','ffc0cb','55ff55','ffff55','5555ff','ff55ff','ffaa00','ffffff')
SIDES = ('down','up','north','south','west','east')


def box(lo, hi, texture='all'):
    return dict(**{'from':lo,'to':hi},faces={face:dict(texture='#'+texture) for face in SIDES})


def panel_item(name, ref, assets, write, atlas):
    """Use the original frame and tint only the white light in its center."""
    frame = None
    if atlas:
        with Image.open(io.BytesIO(atlas)) as image:
            if image.size != (32,32):
                raise ValueError('Unexpected Glow Panel sprite')
            frame=image.convert('RGBA').crop((8,8,24,24))
    overrides=[]
    for dye,rgb in enumerate(COLORS):
        model=ref+'_part_'+str(3*16+dye)
        if frame:
            icon=frame.copy()
            icon.paste('#'+rgb,(2,2,14,14))
            stem='glow_panel_item_'+str(dye)
            icon.save(assets/'textures/block'/(stem+'.png'))
            write(assets/'models/item'/(stem+'.json'),dict(parent='minecraft:item/generated',
                  textures=dict(layer0='forge_unification:block/'+stem)))
            model='forge_unification:item/'+stem
        overrides.append(dict(predicate=dict(custom_model_data=dye+1),model=model))
    write(assets/'models/item'/(name+'.json'),dict(parent=ref,overrides=overrides))


def fixtures(key, entry, spec, assets, write, panel_atlas=None):
    name=key.split(':')[1]
    ref='forge_unification:block/'+name
    panel=entry.get('legacy')=='mekanism:glowpanel'
    cable=entry.get('legacy')=='appliedenergistics2:cable_bus'
    if entry.get('legacy','').startswith('appliedenergistics2:') and entry['legacy'].split(':')[1] in (
            'wireless_access_point','security_station','quartz_growth_accelerator',
            'drive','controller','interface','energy_acceptor','energy_cell','dense_energy_cell','inscriber','charger','chest','molecular_assembler'):
        spec.update(surface='network_node')
    if not panel and not cable:
        return
    spec.update(surface='glow_panel' if panel else 'cable',light=15 if panel else 0)
    entry.update(family='joinery',fixture=spec['surface'],light=spec['light'])
    variants={}
    for mask in range(96 if panel else 64):
        suffix='_part_'+str(mask) if mask else ''
        tex=dict(all=ref,particle='#all')
        if panel:
            side,color=divmod(mask,16)
            tex['face']='forge_unification:block/glow_face_'+str(color)
            tex['rim']='forge_unification:block/detail_iron'
            if not side:
                tile=Image.new('RGB',(16,16),'#'+COLORS[color])
                tile.save(assets/'textures/block'/f'glow_face_{color}.png')
            parts=[]
            axis=(1,2,0)[side//2]
            for width,depth,mat in ((4,2,'rim'),(3,2.4,'face')):
                lo=[8-width]*3
                hi=[8+width]*3
                lo[axis],hi[axis]=(16-depth,16) if side%2 else (0,depth)
                parts.append(box(lo,hi,mat))
            selector='panel='+str(mask)
        else:
            parts=[box([5,5,5],[11,11,11])]
            for i in range(6):
                if mask & (1<<i):
                    axis=(1,2,0)[i//2]
                    lo,hi=[6]*3,[10]*3
                    lo[axis],hi[axis]=(11,16) if i%2 else (0,5)
                    parts.append(box(lo,hi))
            selector='links='+str(mask)
        if panel:
            parts[1]['shade']=False
        write(assets/'models/block'/(name+suffix+'.json'),dict(elements=parts,textures=tex,ambientocclusion=not panel))
        variants[selector]=dict(model=ref+suffix)
    if cable:
        tile=Image.new('RGB',(16,16),'#7656b1')
        for i in (5,10):
            for j in range(16):
                tile.putpixel((i,j),(183,161,236))
                tile.putpixel((j,i),(183,161,236))
        tile.save(assets/'textures/block'/(name+'.png'))
    if panel:
        panel_item(name,ref,assets,write,panel_atlas)
    write(assets/'blockstates'/(name+'.json'),dict(variants=variants))


# Original archive of a stored good, by the namespace of its source.
GOODS = {'harvestcraft': 'Harvest-zg.jar', 'chisel': 'Chisel-MC1.12.2-1.0.2.45.jar'}
# Natura's license allows its art in this repository. See the notice beside it.
NATURA = Path(__file__).resolve().parents[1]/'packs/forge-unification/source/natura'


def goods(home, folder, assets, write, labels):
    """Draw stored goods from machines and players. Report any icons that use a stand-in."""
    manifest=home/'server/e2-lab/recovered-items.json'
    player=runpy.run_path(str(Path(__file__).with_name('e2-player-items.py')))
    gaps=[]
    for item,spec in sorted(json.loads(manifest.read_text()).items()) if manifest.is_file() else ():
        if not re.fullmatch('(produce|stored)_[a-z0-9_]+',item):
            raise ValueError('Unknown stored item')
        target=assets/'models/item'/(item+'.json')
        if target.exists():
            continue
        if 'iconSha256' in spec or 'layers' in spec:
            data=player['sprite'](home.parent,spec)
            texture='source_'+hashlib.sha256(data).hexdigest()
            (assets/'textures/block'/(texture+'.png')).write_bytes(data)
            labels['item.forge_unification.'+item]=spec['label']
            if 'modelSha256' in spec:
                model=player['model'](home.parent,spec)
                ref='forge_unification:block/'+texture
                write(target,dict(model,textures=dict(atlas=ref,particle=ref)))
                continue
            parent='minecraft:item/'+('generated' if '@' in spec['source'] or 'equipment' in spec else 'handheld')
            write(target,dict(parent=parent,textures=dict(layer0='forge_unification:block/'+texture)))
            continue
        ns,name=spec['source'].split('@')[0].split(':')
        title={'chisel':'diamond_chisel','natura':'wheat_flour'}.get(ns,item.removeprefix('produce_'))
        label=title.replace('_',' ').title()
        image='minecraft:item/paper'
        try:
            if ns=='natura':
                data=(NATURA/(title+'.png')).read_bytes()
            else:
                file=folder/GOODS[ns] if folder else None
                if not file or not file.exists():
                    raise LookupError('archive')
                if file.resolve()!=file or file.stat().st_size>64<<20:
                    raise ValueError('Invalid private archive')
                with zipfile.ZipFile(file) as jar:
                    def read(path):
                        info=jar.getinfo(f'assets/{ns}/'+path)
                        if info.file_size>2<<20:
                            raise ValueError('Oversized resource')
                        return jar.read(info)
                    data=read(f'textures/items/{name}.png')
                    names=dict(line.split('=',1) for line in read('lang/en_us.lang').decode().splitlines() if '=' in line)
                    label=names.get(f"item.{'chisel.' if ns=='chisel' else ''}{name}.name",label).strip()
            with Image.open(io.BytesIO(data)) as img:
                if img.format!='PNG' or img.width!=img.height or img.width>512:
                    raise LookupError('Unsupported texture dimensions')
                img.verify()
            image='source_'+hashlib.sha256(data).hexdigest()
            (assets/'textures/block'/(image+'.png')).write_bytes(data)
            image='forge_unification:block/'+image
        except LookupError as gap:
            gaps.append(f'{item}: {gap}')
        labels['item.forge_unification.'+item]=label
        write(target,dict(parent='minecraft:item/'+('handheld' if 'maxDamage' in spec else 'generated'),textures=dict(layer0=image)))
    return gaps


def adapt(home, palette, traits, assets, write, labels):
    folder=home.parent/'jars'
    for key,entry in palette.items():
        if key in traits:
            atlas=None
            if entry.get('legacy')=='mekanism:glowpanel':
                player=runpy.run_path(str(Path(__file__).with_name('e2-player-items.py')))
                panel=player['available'](home.parent).get('mekanism:glowpanel@2')
                if panel:
                    atlas=player['icon'](home.parent,panel['layers'][0][1])
            fixtures(key,entry,traits[key],assets,write,atlas)
    if not folder.is_dir():
        return
    for ns,pattern in [('chisel','Chisel-MC1.12.2-1.0.2.45.jar'),('actuallyadditions','ActuallyAdditions.jar'),
                       ('biomesoplenty','bop.jar'),('animania','animania.jar'),('harvestcraft','Harvest-zg.jar'),('cyclicmagic','Cyclic.jar')]:
        file=folder/pattern
        if not file.exists():
            continue
        if file.resolve()!=file or file.stat().st_size>64<<20:
            raise ValueError('Invalid private archive')
        with zipfile.ZipFile(file) as jar, file.open('rb') as stream:
            digest=hashlib.file_digest(stream,'sha256').hexdigest()
            root='assets/'+ns+'/'
            def read(path):
                info=jar.getinfo(root+path)
                if info.file_size>2<<20:
                    raise ValueError('Oversized resource')
                return jar.read(info)
            def doc(path):
                return json.loads(read(path+'.json'))
            def texture(path):
                if path.startswith('minecraft:'):
                    return path
                if not re.fullmatch(r'[a-z0-9_/-]+',path):
                    raise ValueError('Invalid texture path')
                data=read('textures/'+path+'.png')
                with Image.open(io.BytesIO(data)) as img:
                    if img.format!='PNG' or img.width!=img.height or img.width>512:
                        raise LookupError('Unsupported texture dimensions')
                    img.verify()
                name='source_'+hashlib.sha256(data).hexdigest()
                (assets/'textures/block'/(name+'.png')).write_bytes(data)
                return 'forge_unification:block/'+name
            def simple(parent, **slots):
                return dict(parent='minecraft:block/'+parent,textures={k:texture(t) for k,t in slots.items()})
            def load(state):
                path=state['model'].split(':')[-1]
                raw=doc('models/block/'+path)
                kind=raw['parent'].split('/')[-1]
                if kind=='leaves_overlay' and ns=='biomesoplenty':
                    textures={k:texture(v.split(':')[1]) for k,v in raw['textures'].items()}
                    textures['particle']=textures['under']
                    return dict(textures=textures,elements=doc('models/block/leaves_overlay')['elements'])
                if kind=='pamscross':
                    kind='cross'
                if kind not in ('cube_all','cross','cube_column','crop','leaves'):
                    raise LookupError(kind)
                return simple(kind,**{k:v.split(':')[-1] for k,v in raw['textures'].items()})
            def machine(state):
                ref=state['model'].split(':')[-1].lower()
                raw=doc('models/block/'+ref)
                parent=raw.get('parent','')
                if parent.startswith(ns+':parent/'):
                    base=doc('models/'+parent.split(':')[1])
                    raw={**base,**raw,'textures':{**base.get('textures',{}),**raw.get('textures',{})}}
                slots={}
                for slot,t in raw['textures'].items():
                    if t.startswith(ns+':'):
                        slots[slot]=texture(t.split(':')[1].lower())
                    elif t.startswith(('blocks/','minecraft:blocks/')):
                        path=t.split('/')[-1]
                        path={'sandstone_normal':'sandstone','anvil_base':'anvil','planks_oak':'oak_planks','stonebrick':'stone_bricks',
                              'stone_slab_top':'smooth_stone','stone_slab_side':'smooth_stone_slab_side'}.get(path,path)
                        if not re.fullmatch('[a-z0-9_]+',path):
                            raise LookupError(path)
                        slots[slot]='minecraft:block/'+path
                    else:
                        raise LookupError(t)
                if raw.get('elements'):
                    parts=raw['elements']
                    for part in parts:
                        part['faces']={k:v for k,v in part['faces'].items() if v['texture']!='#-1'}
                        if any(f['texture'].removeprefix('#') not in slots for f in part['faces'].values()):
                            raise LookupError('unknown face')
                    return dict(textures=slots,elements=parts)
                if parent=='block/cube_all':
                    return dict(parent='minecraft:block/cube_all',textures=slots)
                if parent in ('block/cube','block/cube_directional') and all(x in slots for x in SIDES):
                    return dict(parent='minecraft:block/cube',textures=slots)
                raise LookupError(parent)
            for key,entry in palette.items():
                if not entry.get('legacy','').startswith(ns+':'):
                    continue
                name=entry['legacy'].split(':')[1]
                meta=entry['variant']
                stem=key.split(':')[1]
                model='forge_unification:block/'+stem
                surface=traits[key]['surface']
                orientation={}
                crop=None
                source='blockstates/'+name
                try:
                    if ns=='chisel' and name.startswith('carpet_'):
                        source='blockstates/carpet'
                        variant=('llama_' if meta==1 else 'legacy_')+name[7:]
                        path=doc(source)['variants'][variant][0]['textures']['all'].split(':')[1]
                        bodies=[simple('carpet',wool=path)]
                        surface='carpet'
                    elif ns=='actuallyadditions' and name=='block_rice':
                        ages=doc(source)['variants']['age']
                        bodies=[simple('crop',crop=ages[str(i)]['textures']['crop'].split(':')[1]) for i in range(8)]
                        crop='rice'
                        icon=texture('items/item_food_rice')
                        seed=texture('items/item_rice_seed')
                    elif ns=='biomesoplenty' and name.startswith(('leaves_','log_','sapling_')):
                        variants=doc(source)['variants']
                        species=list(dict.fromkeys(k.split('variant=')[-1] for k in variants if 'variant=' in k))
                        selector='variant='+species[meta&3]
                        if name.startswith('log_'):
                            selector='axis='+('y','x','z','none')[meta>>2]+','+selector
                        state=variants[selector]
                        bodies=[load(state)]
                        orientation={k:state[k] for k in ('x','y') if k in state}
                    elif ns=='harvestcraft' and name.endswith('garden'):
                        bodies=[load(doc(source)['defaults'])]
                        surface='plant'
                    elif ns=='harvestcraft' and name.startswith('pam'):
                        variants=doc(source)['variants']
                        bodies=[load(variants['age='+str(i)]) for i in range(sum(k.startswith('age=') for k in variants))]
                        if not bodies or meta>=len(bodies):
                            continue
                        crop=name[3:].removesuffix('crop')
                        try:
                            icon=texture('items/'+('maplesyrup' if crop=='maple' else crop)+'item')
                        except KeyError:
                            icon=next(iter(bodies[-1]['textures'].values()))
                        seed=icon
                    elif ns in ('cyclicmagic','harvestcraft'):
                        variants=doc(source)['variants']
                        facing=('down','up','north','south','west','east')[meta%6]
                        if name.startswith('candledeco'):
                            facing=('up','east','west','south','north','up')[meta%6]
                        elif name in ('harvester_block','block_library','block_anvil'):
                            facing=('south','west','north','east')[meta%4]
                        state=next((v for k,v in variants.items() if k.startswith('facing='+facing) and 'lit=true' not in k),
                                   variants.get('normal',next(iter(variants.values()))))
                        if isinstance(state,list):
                            state=state[0]
                        bodies=[machine(state)]
                        orientation={k:state[k] for k in ('x','y','uvlock') if k in state}
                        surface='joinery' if 'elements' in bodies[0] else 'solid'
                    elif ns=='animania':
                        if name=='wool':
                            bodies=[load(list(doc(source)['variants'].values())[meta])]
                            surface='solid'
                        elif name in ('block_seeds','block_straw'):
                            bodies=[simple('carpet',wool='blocks/'+name[6:])]
                            surface='carpet'
                        elif name in ('block_hive','block_wild_hive','block_mud'):
                            bodies=[simple('cube_all',all='blocks/'+('bee_hive' if name=='block_hive' else name[6:]))]
                            surface='solid'
                        elif name=='invisiblock':
                            bodies=[dict(parent='minecraft:block/air',textures={})]
                            surface='plant'
                        elif name in ('block_trough','block_nest','cheese_mold','block_hamster_wheel','salt_lick'):
                            tile={'block_trough':'trough','block_nest':'nest','cheese_mold':'cheese_mold_side',
                                  'block_hamster_wheel':'hamster_wheel','salt_lick':'salt_lick'}[name]
                            tex=texture(('items/' if name=='salt_lick' else 'blocks/')+tile)
                            height=4 if name=='block_nest' else 9
                            parts=[box([1,0,1],[15,2,15]),box([1,2,1],[15,height,3]),box([1,2,13],[15,height,15]),
                                   box([1,2,3],[3,height,13]),box([13,2,3],[15,height,13])]
                            if name=='block_hamster_wheel':
                                parts=[box([1,0,5],[15,14,11])]
                            if name=='salt_lick':
                                parts=[box([3,0,3],[13,8,13])]
                            bodies=[dict(textures=dict(all=tex,particle=tex),elements=parts)]
                            surface='joinery'
                        else:
                            continue
                    else:
                        continue
                except (LookupError,json.JSONDecodeError):
                    continue
                light=14 if name.startswith('candledeco') else 0
                entry.update(light=light,original=dict(archiveSha256=digest,blockstate=root+source+'.json'))
                traits[key].update(light=light,surface=surface)
                if name.endswith('garden') and ns=='harvestcraft':
                    traits[key]['surface']='garden'
                if crop:
                    if not re.fullmatch('[a-z0-9_]+',crop):
                        raise ValueError('Invalid produce name')
                    produce='produce_'+crop
                    traits[key].update(surface='crop',produce=produce,start=round(7*meta/(len(bodies)-1)))
                    entry.update(family='plant',crop=produce)
                    labels['item.forge_unification.'+produce]=crop.replace('_',' ').title()
                    if ns=='actuallyadditions':
                        labels['block.forge_unification.'+stem]='Rice Seeds'
                    for item,image in ((produce,icon),(stem,seed)):
                        write(assets/'models/item'/(item+'.json'),dict(parent='minecraft:item/generated',textures=dict(layer0=image)))
                    bodies=[bodies[round(i*(len(bodies)-1)/7)] for i in range(8)]
                else:
                    entry.update(family=surface)
                variants={}
                for i,body in enumerate(bodies):
                    suffix='_age_'+str(i) if i else ''
                    write(assets/'models/block'/(stem+suffix+'.json'),body)
                    variants['age='+str(i) if crop else '']=dict(model=model+suffix,**orientation)
                write(assets/'blockstates'/(stem+'.json'),dict(variants=variants))
