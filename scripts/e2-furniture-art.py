# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Recover source-authored furniture and Forestry block art for E2 rows."""
import hashlib
import io
import json
import runpy
from pathlib import Path
import zipfile

from PIL import Image


def _read_json(jar, name):
    info = jar.getinfo(name)
    if info.file_size > 256 * 1024:
        raise ValueError('Oversized furniture source model')
    return json.loads(jar.read(info))


def _cocoon(path, candidates, assets, write, spec):
    """Bake the original age-specific cocoon mesh and PNG into a static row."""
    with zipfile.ZipFile(path) as jar:
        for key, entry in candidates.items():
            if entry.get('original') or entry.get('legacy') != 'forestry:cocoon':
                continue
            age = entry.get('variant', 0)
            if not isinstance(age, int) or age not in range(3):
                continue
            stem = ('cocoon_early', 'cocoon_middle', 'cocoon_late')[age]
            model_path = f'assets/forestry/models/block/{stem}.json'
            model = _read_json(jar, model_path)
            texture_refs = sorted(set(model.get('textures', {}).values()))
            remap = {}
            for ref in texture_refs:
                if ':' not in ref:
                    continue
                namespace, source = ref.split(':', 1)
                source_path = f'assets/{namespace}/textures/{source}.png'
                info = jar.getinfo(source_path)
                if info.file_size > 1024 * 1024:
                    raise ValueError('Oversized Forestry cocoon texture')
                raw = jar.read(info)
                with Image.open(io.BytesIO(raw)) as image:
                    if image.format != 'PNG':
                        raise ValueError('Invalid Forestry cocoon texture')
                    image.verify()
                token = 'source_' + hashlib.sha256(raw).hexdigest()
                target = assets / 'textures/block' / (token + '.png')
                target.parent.mkdir(parents=True, exist_ok=True)
                if not target.exists():
                    target.write_bytes(raw)
                remap[ref] = 'forge_unification:block/' + token
            cooked = dict(model)
            cooked['textures'] = {name: remap.get(ref, ref) for name, ref in model.get('textures', {}).items()}
            target_name = key.split(':', 1)[1]
            write(assets / 'models/block' / (target_name + '.json'), cooked)
            write(assets / 'blockstates' / (target_name + '.json'), {'variants': {'': {'model': 'forge_unification:block/' + target_name}}})
            entry['original'] = {'archiveSha256': spec['sha256'], 'model': model_path,
                                 'textures': sorted(set(remap.values()))}
            entry['forestry_cocoon'] = True



def _biblio_models(path, candidates, assets, write, spec):
    """Convert remaining authored OBJ furniture with its original material images."""
    from collections import defaultdict
    emit = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
    stems = {'mapframe':'mapframe','furniturepaneler':'paneler','fancysign':'sign',
             'typewriter':'typewriter','printingpress':'printpress','desk':'desk','clock':'clock',
             'paintingframeborderless':'paintingframe','paintingframeflat':'paintingframe',
             'paintingframesimple':'paintingframe','paintingframefancy':'paintingframe',
             'typesettingtable':'typesettingtable','cookiejar':'cookiejar','paintingpress':'paintpress'}
    woods = ('oak','spruce','birch','jungle','acacia','dark_oak')
    default_groups = {
        'desk': {'candle','pen','deskTopRight','deskTopLeft','legLeft','legRight','shelfSingle'},
        'furniturepaneler': {'wood','paneler'},
        # The item meshes have the transforms baked in for the idle position.
        'clock': {'smallClock','face','itemhardware'},
        'fancysign': {'front','sign'},
        'printingpress': {'press','bed_item','arm_item'},
        'paintingpress': {'base','lid_item'},
    }
    with zipfile.ZipFile(path) as jar:
        for key, entry in candidates.items():
            kind = entry.get('legacy','').removeprefix('bibliocraft:')
            stem = stems.get(kind)
            if not stem or entry.get('original'):
                continue
            if kind.startswith('paintingframe') and entry.get('variant') not in range(len(woods)):
                continue
            if kind == 'typewriter' and entry.get('variant') not in range(16):
                continue
            obj = f'assets/bibliocraft/models/block/{stem}.obj'
            mtl = f'assets/bibliocraft/models/block/{stem}.mtl'
            if obj not in jar.namelist() or mtl not in jar.namelist():
                continue
            materials, slot = {}, None
            for line in jar.read(mtl).decode('ascii').splitlines():
                fields = line.split()
                if len(fields)==2 and fields[0]=='newmtl': slot=fields[1]
                elif len(fields)>=2 and fields[0]=='map_Kd' and slot: materials[slot]=fields[-1]
            groups=defaultdict(list); points=[]; coords=[]; group='mesh'; slot='Default'
            for line in jar.read(obj).decode('ascii').splitlines():
                fields=line.split()
                if not fields: continue
                op,*values=fields
                if op=='o': group=values[0]
                elif op=='usemtl': slot=values[0]
                elif op=='v':
                    x,y,z=map(float,values)
                    if kind in ('clock','printingpress','paintingpress'):
                        points.append((1-z,y,x+(0.5 if kind=='clock' else 0)))
                    else:
                        points.append((1+z,y,-x))
                elif op=='vt':
                    u,v=map(float,values); coords.append((u,1-v))
                elif op=='f':
                    poly=[]
                    for ref in values:
                        pi,ti=map(int,ref.split('/')[:2]); poly.append(points[pi-1]+coords[ti-1])
                    groups[group].append((slot,poly))
            selected_groups = sorted(groups)
            if kind in default_groups:
                selected_groups = [group for group in selected_groups if group in default_groups[kind]]
            if kind == 'typewriter':
                # The renderer bakes the selected dye body, one static slide, and
                # paper write-count 0 by default. It does not show all 15 page lines.
                selected_groups = [group for group in selected_groups
                                   if group in {'base','slide','paperLine1'}]
            if kind == 'cookiejar':
                # Cookie meshes represent inventory state, never bake them into an empty jar.
                selected_groups = ['jar','lid']
            frame_prefix = {'paintingframeflat':'flat','paintingframesimple':'simple',
                            'paintingframefancy':'fancy'}.get(kind)
            if kind == 'paintingframeborderless':
                selected_groups = [g for g in selected_groups if g in {'largeCanvas','back'}]
            elif frame_prefix:
                selected_groups = [g for g in selected_groups
                                   if g in {'canvas','back','woodinner'} or g.startswith(frame_prefix)]
            faces=[]
            for group in selected_groups:
                for material,poly in groups[group]: faces.extend(emit(material,poly))
            if not faces: continue
            tex={}
            for material in sorted({face['texture'][1:] for face in faces}):
                ref=materials.get(material)
                if not ref: continue
                if ':' in ref: ns,stemref=ref.split(':',1)
                else: ns,stemref='bibliocraft',ref
                if ns == 'minecraft':
                    aliases={'blocks/planks_oak':'block/oak_planks','blocks/wool_colored_red':'block/red_wool',
                             'blocks/wool_colored_white':'block/white_wool','blocks/iron_block':'block/iron_block',
                             'blocks/glass':'block/glass'}
                    mapped=aliases.get(stemref)
                    if stemref == 'models/typewriter_paper_blank':
                        ns,stemref='bibliocraft','models/typewriter_paper_blank'
                    elif mapped:
                        tex[material]='minecraft:'+mapped
                        continue
                source=f'assets/{ns}/textures/{stemref}.png'
                if source not in jar.namelist(): continue
                raw=jar.read(source); token='source_'+hashlib.sha256(raw).hexdigest()
                target=assets/'textures/block'/(token+'.png'); target.parent.mkdir(parents=True,exist_ok=True)
                if not target.exists(): target.write_bytes(raw)
                tex[material]='forge_unification:block/'+token
            wood=entry.get('variant',0)
            if isinstance(wood,int) and 0<=wood<len(woods):
                for slot, source_ref in materials.items():
                    if slot in tex and source_ref == 'minecraft:blocks/planks_oak':
                        tex[slot]='minecraft:block/'+woods[wood]+'_planks'
            if kind == 'typewriter':
                main_ref=f'assets/bibliocraft/textures/models/typewriter{wood}.png'
                blank_ref='assets/bibliocraft/textures/models/typewriter_paper_blank.png'
                if main_ref not in jar.namelist() or blank_ref not in jar.namelist():
                    continue
                def import_texture(source_ref):
                    raw=jar.read(source_ref); token='source_'+hashlib.sha256(raw).hexdigest()
                    dest=assets/'textures/block'/(token+'.png'); dest.parent.mkdir(parents=True,exist_ok=True)
                    if not dest.exists(): dest.write_bytes(raw)
                    return 'forge_unification:block/'+token
                tex['Default']=import_texture(main_ref)
                tex['paper1']=import_texture(blank_ref)
            if any(face['texture'][1:] not in tex for face in faces): continue
            target_name=key.split(':',1)[1]
            write(assets/'models/block'/(target_name+'.json'),{'textures':{**tex,'particle':next(iter(tex.values()))},'minosoft:quads':faces})
            # Saved angles start facing west. These idle groups face south.
            initial = {'clock':1, 'printingpress':1, 'paintingpress':1, 'fancysign':1}.get(kind,0)
            variants = {f'turn={turn}':{'model':'forge_unification:block/'+target_name,
                                       'y':(turn+initial)%4*90} for turn in range(4)}
            write(assets/'blockstates'/(target_name+'.json'),{'variants':variants})
            used_materials=sorted({materials[face['texture'][1:]] for face in faces if face['texture'][1:] in materials})
            original={'archiveSha256':spec['sha256'],'model':obj,'materials':used_materials,
                      'groups':selected_groups}
            if any(materials.get(face['texture'][1:]) == 'minecraft:blocks/planks_oak' for face in faces):
                original['wood']='minecraft:block/'+woods[wood]+'_planks'
            if kind == 'typewriter':
                original.update(textures=[f'bibliocraft:models/typewriter{wood}',
                                          'bibliocraft:models/typewriter_paper_blank'],
                                paperWriteCount=0,colorVariant=wood)
            if kind in ('clock','fancysign','printingpress','paintingpress'):
                original['pose']='idle'
            entry['original']=original
            entry['bibliocraft_source_mesh']=True


def adapt(path, candidates, traits, assets, write, spec):
    namespace = spec['namespace']
    if namespace == 'bibliocraft':
        _biblio_models(path, candidates, assets, write, spec)
    elif namespace == 'forestry':
        _cocoon(path, candidates, assets, write, spec)
    else:
        raise ValueError('Unsupported furniture art archive')
    for entry in candidates.values():
        if entry.get('forestry_cocoon') or entry.get('bibliocraft_source_mesh'):
            entry['furniture_art'] = True
