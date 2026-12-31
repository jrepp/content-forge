# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private resource adapters. Never execute archive code or export a mod archive."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image

PARENTS = {
    'block/'+kind: 'minecraft:block/'+kind
    for kind in ('cross','cube_all','leaves','cube_column','stairs')
}
PARENTS.update({'block/half_slab':'minecraft:block/slab','block/upper_slab':'minecraft:block/slab_top'})


def selector(name, meta, variants):
    if 'normal' in variants:
        return 'normal'
    if 'age=0' in variants:
        return 'age='+str(meta)
    if name in ('planks','leaves','sapling','log'):
        axis = ('y','x','z','none')[meta>>2]
        return (f'axis={axis},' if name=='log' else '')+'variant='+('ironwood' if meta&1 else 'olive')
    if name.endswith('_slab'):
        return 'half='+('top' if meta&1 else 'bottom')
    if name=='vase':
        return 'variant='+str(meta)
    if name.startswith('chair_') or name in ('apiary','brewing_barrel'):
        return 'facing='+('south','west','north','east')[meta%4]
    if name in ('candle','candle_gold') and 1<=meta<=5:
        return 'facing='+('east','west','south','north','up')[meta-1]
    if name in ('iron_lantern','golden_lantern') and meta<6:
        return 'facing='+('down','up','north','south','west','east')[meta]
    if name=='stairs_olive' and meta<8:
        return 'facing='+('east','west','south','north')[meta%4]+',half='+('top' if meta&4 else 'bottom')+',shape=straight'
    return None


def original_models(home, palette, assets):
    folder = home.parent/'jars'
    if folder.resolve()!=folder or not folder.is_dir():
        raise ValueError('Expected private jars directory')
    path, = folder.glob('rustic-*.jar')
    if path.is_symlink() or path.stat().st_size>64<<20:
        raise ValueError('Invalid Rustic archive')
    with zipfile.ZipFile(path) as archive:
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream,'sha256').hexdigest()
        def read(key):
            info=archive.getinfo(key)
            if info.file_size>2<<20:
                raise ValueError('Oversized original resource')
            return archive.read(info)
        mod, = json.loads(read('mcmod.info'))
        if (mod['modid'],mod['version'],mod['mcversion'])!=('rustic','1.1.7','1.12.2'):
            raise ValueError('Unsupported Rustic version')
        def texture(ref):
            if ref.startswith('rustic:blocks/'):
                stem=ref.split(':')[1]
                if not re.fullmatch('blocks/[a-z0-9_/]+',stem):
                    raise ValueError('Invalid texture')
                key='assets/rustic/textures/'+stem+'.png'
                if key+'.mcmeta' in archive.namelist():
                    raise LookupError('animated')
                data=read(key)
                with Image.open(io.BytesIO(data)) as image:
                    if image.format!='PNG' or max(image.size)>512 or image.width!=image.height:
                        raise LookupError('non-static texture')
                    image.verify()
                name='source_'+hashlib.sha256(data).hexdigest()
                (assets/'textures/block'/(name+'.png')).write_bytes(data)
                return 'forge_unification:block/'+name
            stem=ref.removeprefix('minecraft:').removeprefix('blocks/')
            wood=re.fullmatch('(planks|leaves|log)_(big_oak|oak|acacia|spruce|birch|jungle)(_top)?',stem)
            if wood:
                kind,species,top=wood.groups()
                stem=('dark_oak' if species=='big_oak' else species)+'_'+kind+(top or '')
            elif stem=='farmland_wet':
                stem='farmland_moist'
            elif stem not in ('glass','torch_on'):
                raise LookupError('unknown vanilla texture')
            return 'minecraft:block/'+('torch' if stem=='torch_on' else stem)

        def model(ref, depth=0):
            if depth>8 or not re.fullmatch('rustic:(block/)?[a-z0-9_]+',ref):
                raise LookupError('unsupported model')
            name=ref.split(':')[1].removeprefix('block/')
            raw=json.loads(read('assets/rustic/models/block/'+name+'.json'))
            parent=raw.get('parent')
            doc={'textures':{}}
            if parent in PARENTS:
                doc['parent']=PARENTS[parent]
            elif parent:
                doc=model(parent,depth+1)
            doc['textures'].update(raw.get('textures',{}))
            if 'elements' in raw:
                doc['elements']=raw['elements']
            if 'ambientocclusion' in raw:
                doc['ambientocclusion']=raw['ambientocclusion']
            return doc

        results={}
        for key,entry in palette.items():
            if not entry.get('legacy','').startswith('rustic:'):
                continue
            name=entry['legacy'].split(':')[1]
            source='assets/rustic/blockstates/'+name+'.json'
            try:
                state_file=json.loads(read(source))
                variants=state_file['variants']
                if name=='wildberry_bush':
                    variants={'normal':state_file['defaults']}
                selected=selector(name,entry['variant'],variants)
                if selected is None:
                    continue
                state=variants[selected]
                if not isinstance(state,dict) or set(state)-{'model','x','y','uvlock'}:
                    continue
                body=model(state['model'])
                textures=body['textures']
                if name=='wildberry_bush':
                    selected='berries='+str(bool(entry['variant'])).lower()
                    if entry['variant']:
                        # Use one of the archive's weighted berry overlays deterministically.
                        berry=state_file['variants']['berries']['true']['submodel']['berries'][0]
                        extra=model(berry['model'])
                        for part in extra['elements']:
                            for face in part['faces'].values():
                                if face['texture']!='#-1':
                                    face['texture']='#berry_'+face['texture'][1:]
                            body['elements'].append(part)
                        textures.update({'berry_'+k:v for k,v in extra['textures'].items()})
                for part in body.get('elements',[]):
                    # Old model creators marked deliberately hidden faces with this sentinel.
                    part['faces']={k:f for k,f in part['faces'].items() if f['texture']!='#-1'}
                resolved={}
                for slot,ref in textures.items():
                    seen=set()
                    while ref.startswith('#'):
                        if ref in seen:
                            raise LookupError('cyclic texture alias')
                        seen.add(ref)
                        ref=textures[ref[1:]]
                    resolved[slot]=texture(ref)
                body['textures']=resolved
                if not body.get('parent') and not body.get('elements'):
                    continue
                if any(face['texture'].removeprefix('#') not in textures
                       for element in body.get('elements',[]) for face in element['faces'].values()):
                    continue
            except (LookupError,json.JSONDecodeError):
                continue
            entry['original']=dict(archiveSha256=digest,blockstate=source,selector=selected,model=state['model'])
            results[key]=(body,state)
        return results
