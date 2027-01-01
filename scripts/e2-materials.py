# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Index legacy resource names without loading classes. Build a private, original preview layer."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
import zipfile


def inventory(folder):
    """Only emit resource identifiers, counts and archive hashes. No archive paths or bytes."""
    records = []
    def inspect(stream, nested=False):
        sha = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1048576), b''):
            sha.update(chunk)
        digest = sha.hexdigest()
        stream.seek(0)
        with zipfile.ZipFile(stream) as jar:
            assets = set()
            for item in jar.infolist():
                name = item.filename.lower()
                if re.fullmatch(r'assets/(chisel|structurize)/(textures|models|blockstates)/[a-z0-9_./-]+\.(png|json|mcmeta)', name):
                    if '..' not in name:
                        assets.add(name)
                if not nested and re.fullmatch(r'meta-inf/libraries/structurize-[^/]+\.jar', name):
                    if item.file_size > 128 << 20:
                        raise ValueError('Oversized nested archive')
                    inspect(io.BytesIO(jar.read(item)), True)
            if assets:
                records.append(dict(sha256=digest, resources=sorted(assets)))
    for file in sorted(folder.glob('*.jar')):
        if not file.is_symlink() and file.is_file():
            with file.open('rb') as stream:
                inspect(stream)
    return records


if __name__ == '__main__' and sys.argv[1:2] == ['index']:
    print(json.dumps(inventory(Path(sys.argv[2]))))
    sys.exit()


def texture(family, variant):
    """Original seamless 16px masonry, stamped panels and lapped roof courses."""
    from PIL import Image
    import random
    rng = random.Random(f'{family}:{variant}')
    palette = {'cobblestone': (117, 120, 119), 'stonebrick': (133, 133, 128),
               'andesite': (131, 135, 137), 'diorite': (202, 198, 191),
               'hardenedclay': (173, 100, 73), 'marblepillar': (222, 218, 208),
               'factory': (122, 131, 128), 'technical': (82, 99, 109),
               'technicalnew': (84, 112, 117), 'shingle': (184, 89, 57)}
    image = Image.new('RGB', (16, 16))
    tones = [rng.randrange(-13, 14) for _ in range(64)]
    base = palette[family]
    for y in range(16):
        for x in range(16):
            color = base
            grain = rng.randint(-6, 6)
            if family == 'shingle':
                u, v = (x + (y//8)*4) % 8, y % 8
                delta = [-32, -10, 3, 10, 13, 8, -2, -16][u] + (v-4)*3 + variant*5
                if v == 7:
                    delta = -52
                elif v == 6:
                    delta += 20
            elif family in ('technical', 'technicalnew', 'factory'):
                u, v = (x, y) if variant % 2 else (y, x)
                edge = min(x, y, 15-x, 15-y)
                delta = -36 if not edge else 22 if edge == 1 else tones[variant%64]
                if edge >= 3:
                    motif = (variant//2) % 4
                    if motif == 0:
                        delta += [-38, -20, 14, 0][v%4]
                    elif motif == 1:
                        delta += -31 if u in (5, 9) else 14 if u in (6, 10) else 0
                    elif motif == 2:
                        delta += -23 if edge == 4 else 17 if edge == 5 else 0
                    elif (v+u)%8 < 4:
                        color = (188, 137, 59)
                if x in (2, 13) and y in (2, 13):
                    delta = 39
                if variant >= 16 and edge == 2:
                    color = (154, 93, 55)
            elif family == 'marblepillar':
                delta = [1, 8, -28, -9][(x+variant)%4] if y not in (0, 15) else (6 if y else -30)
            else:
                u, v = (x,y) if variant%2 else (y,x)
                width = (4, 8, 8, 16)[(variant//2)%4]
                height = (4, 8)[(variant//8)%2]
                shift = (v//height)*(width//2) if variant%3 else 0
                col, row = (u+shift)%width, v%height
                delta = tones[v//height*8+(u+shift)%16//width]
                if not col or not row:
                    delta = -37
                elif col == 1 or row == 1:
                    delta += 14
                elif col == width-1 or row == height-1:
                    delta -= 8
                if variant >= 16 and min(col,row,width-col,height-row) == 2:
                    delta += 12 if variant < 32 else -18
            image.putpixel((x,y),tuple(max(0,min(255,c+delta+grain)) for c in color))
    return image


def describe(key, meta):
    namespace, block = key.split(':')
    if namespace == 'structurize':
        return 'shingle', ('oak','spruce','acacia').index(block.split('_')[-1]), block
    family = block.rstrip('12')
    index = int(block[len(family):] or 0)*16+meta
    return family, index, {'technicalnew':'technical/new','stonebrick':'stone'}.get(family, family)


def build(home, archives, originals=False):
    import runpy
    import tempfile
    from PIL import Image
    repo = Path(__file__).resolve().parents[1]
    material_id = runpy.run_path(str(repo/'scripts/e2-convert.py'))['material_id']
    ids = json.loads((home/'server/e2-lab/recovered-materials.json').read_text())
    report = json.loads((home/'conversion.json').read_text())
    sources = {}
    for archive in archives:
        for path in archive['resources']:
            if path in sources and sources[path] != archive['sha256']:
                raise ValueError('Conflicting archive versions')
            sources[path] = archive['sha256']
    palette = {}
    for raw, count in sorted(report.items()):
        if not raw.startswith('material:'):
            continue
        key, number = raw.removeprefix('material:').split('@')
        meta = int(number)
        target = material_id(key, meta)
        if not target or target not in ids:
            raise ValueError('Unexpected material in conversion')
        family, variant, group = describe(key, meta)
        state = 'assets/'+key.split(':')[0]+'/blockstates/'+group+'.json'
        if state not in sources:
            raise ValueError('Missing original blockstate family '+state)
        entry = palette.setdefault(target,dict(family=family, variant=variant, source=state,
                                               archiveSha256=sources[state], placements={}))
        entry['placements'][key+'@'+number] = count
    legacy = home/'server/e2-lab/legacy-states.json'
    traits = {}
    furnishing = runpy.run_path(str(repo/'scripts/e2-furnishings.py'))
    if legacy.is_file():
        surfaces = runpy.run_path(str(repo/'scripts/e2-surfaces.py'))
        identity = runpy.run_path(str(repo/'scripts/e2-convert.py'))['legacy_id']
        for raw, row in json.loads(legacy.read_text()).items():
            key, meta, target = row['key'], row['meta'], row['id']
            if target != identity(key, meta) or target in palette or int(raw) & 15 != meta:
                raise ValueError('Inconsistent legacy identity')
            entry = surfaces['describe'](key, meta)
            furnishing['style'](entry)
            entry['placements'] = {f'{key}@{meta}': report['legacy:'+raw]}
            entry['evidence'] = 'saved-state'
            palette[target] = entry
            traits[target] = dict(surface='aquatic' if key=='biomesoplenty:seaweed' else entry['family'], light=entry['light'], shape=entry['shape'])
            if entry.get('screen'):
                traits[target]['surface'] = 'screen'
            if entry.get('rotates'):
                traits[target]['surface'] = 'bookcase' if entry.get('bookcase') else 'furniture'
        for label, amount in report.items():
            if not label.startswith('detail:'):
                continue
            key = label.removeprefix('detail:')
            target = identity(key, 0)
            entry = surfaces['architectural_surface'](key)
            entry.update(placements={key:amount}, evidence='saved-shape')
            palette[target] = entry
            traits[target] = dict(surface='joinery', light=0, shape=entry['shape'])
    if sorted(palette) != ids:
        raise ValueError('Mismatched recovered material IDs')
    templates = repo/'packs/forge-unification/src/main/resources/assets/forge_unification'
    target = home/'material-pack'
    if target.exists() or target.is_symlink():
        raise ValueError('Build into a fresh preview only')
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        stage = Path(tmp)
        assets = stage/'assets/forge_unification'
        for folder in ('textures/block','models/block','models/item','blockstates'):
            (assets/folder).mkdir(parents=True, exist_ok=True)
        def write(path, content):
            path.write_text(json.dumps(content, sort_keys=True)+'\n')
        def template(path, name):
            return json.loads((templates/path).read_text().replace('guild_stone_bricks_stairs',name)
                              .replace('forge_unification:block/guild_stone_bricks','forge_unification:block/'+name))
        if any(entry.get('family')=='joinery' for entry in palette.values()):
            for accent, color in furnishing['ACCENTS'].items():
                furnishing['tile'](color,accent).save(assets/'textures/block'/('detail_'+accent+'.png'))
        imported = {}
        if originals:
            adapter=runpy.run_path(str(repo/'scripts/e2-originals.py'))
            imported=adapter['original_models'](home,palette,assets)
        labels = {}
        columns = 48 if traits else 12
        sheet = Image.new('RGB',(16*columns,16*((len(ids)+columns-1)//columns)))
        for i, full in enumerate(ids):
            name = full.split(':')[1]
            entry = palette[full]
            source = next(iter(entry['placements']))
            label = source.split(':')[1].split('@')[0].replace('_',' ').replace('.',' ').title()
            labels['block.forge_unification.'+name] = f'{label} ({source})'
            model = 'forge_unification:block/'+name
            image = surfaces['swatch'](entry) if full in traits else texture(entry['family'], entry['variant'])
            if entry.get('herb'):
                image = furnishing['herb'](entry['herb'], entry['variant'])
            sheet.paste(image, (i%columns*16,i//columns*16))
            image.save(assets/'textures/block'/(name+'.png'))
            if entry['family']=='shingle':
                states = template('blockstates/guild_stone_bricks_stairs.json',name)
                for suffix in ('','_inner','_outer'):
                    body = template('models/block/guild_stone_bricks_stairs'+suffix+'.json',name)
                    write(assets/'models/block'/(name+suffix+'.json'),body)
            else:
                states = {'variants':{'':{'model':model}}}
                body = dict(parent='minecraft:block/cube_all',textures={'all':model})
                shape = entry.get('shape','cube')
                detail = entry.get('detail')
                if entry['family']=='joinery':
                    body=furnishing['model'](entry,model)
                    if entry.get('screen'):
                        variants = {'links=0':dict(model=model)}
                        for mask in range(1,16):
                            suffix = '_links_'+str(mask)
                            write(assets/'models/block'/(name+suffix+'.json'),furnishing['model'](entry,model,links=mask))
                            variants['links='+str(mask)] = dict(model=model+suffix)
                        states = dict(variants=variants)
                    elif entry.get('rotates'):
                        variants={}
                        for turn in range(4):
                            # A south-facing front rotates west, north, east, south for angles 0..3.
                            result=dict(model=model,y=(turn+1)*90%360)
                            if entry.get('bookcase'):
                                variants[f'turn={turn},filled=true']=result
                                variants[f'turn={turn},filled=false']=dict(result,model=model+'_empty')
                            else:
                                variants[f'turn={turn}']=result
                        if entry.get('bookcase'):
                            write(assets/'models/block'/(name+'_empty.json'),furnishing['model'](entry,model,True))
                        states=dict(variants=variants)
                    elif entry['legacy'].startswith(('rustic:chair_', 'rustic:cabinet', 'rustic:apiary', 'rustic:brewing_barrel')):
                        states['variants']['']['y']=90*(entry['variant']&3)
                elif detail is not None and detail not in (90,91,92,93):
                    body = surfaces['architecture_model'](entry, model)
                    states['variants']['']['y'] = (-90*entry['turn']) % 360
                elif shape.startswith('stair'):
                    bits = int(shape[-1])
                    facing = ('east','west','south','north')[bits & 3]
                    half = 'top' if bits & 4 else 'bottom'
                    stair = template('blockstates/guild_stone_bricks_stairs.json',name)
                    corner = {92:'outer_right',93:'inner_right'}.get(detail, 'straight')
                    states['variants'][''] = stair['variants'][f'facing={facing},half={half},shape={corner}']
                    states['variants']['']['model'] = model
                    suffix = {92:'_outer',93:'_inner'}.get(detail,'')
                    body = template('models/block/guild_stone_bricks_stairs'+suffix+'.json',name)
                elif shape in ('upper','lower'):
                    suffix = '_top' if shape == 'upper' else ''
                    body = template('models/block/guild_stone_bricks_slab'+suffix+'.json',name)
                elif full in traits and entry['family']=='plant':
                    body = dict(parent='minecraft:block/cross',textures={'all':model,'cross':model})
                if full in imported:
                    body,state=imported[full]
                    states={'variants':{'':dict(state,model=model)}}
                write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),states)
            write(assets/'models/item'/(name+'.json'),dict(parent=model))
        fields=runpy.run_path(str(repo/'scripts/e2-field-models.py'))
        shape_links = {}
        if originals:
            fields['adapt'](home,palette,traits,assets,write,labels)
            adapters = runpy.run_path(str(repo/'scripts/e2-adapters.py'))
            write(stage/'ports.json', adapters['adapt'](home,palette,traits,assets,write))
            shapes = runpy.run_path(str(repo/'scripts/e2-shape-materials.py'))
            shape_links = shapes['bind'](legacy.parent,palette,traits,assets,write,adapters['adapt'])
        # After the fields, which draw their own produce.
        gaps=fields['goods'](home,home.parent/'jars' if originals else None,assets,write,labels)
        if gaps:
            print('Stored goods without original art: '+'; '.join(gaps), file=sys.stderr)
        (assets/'lang').mkdir()
        write(assets/'lang/en_us.json',labels)
        write(stage/'pack.mcmeta',dict(pack=dict(pack_format=22,description='Recovered masonry preview')))
        write(stage/'materials.json',dict(artwork='private-mixed' if imported else 'original-procedural',evidence='source-family',blocks=palette))
        sheet.resize((sheet.width*(4 if traits else 8),sheet.height*(4 if traits else 8)),Image.Resampling.NEAREST).save(stage/'sheet.png')
        ae2 = any(entry.get('ae2') for entry in palette.values())
        tanks = any(entry.get('openblocks') == 'tank' for entry in palette.values())
        kitchen = any(entry.get('dyed') or entry.get('kitchenStates') for entry in palette.values())
        mekanism = any(entry.get('mekanismStates') for entry in palette.values())
        botania = any(entry.get('botaniaFlower') for entry in palette.values())
        ducts = any(entry.get('ductStates') for entry in palette.values())
        furniture = any(e.get('partStates') and e.get('furnitureMesh') for e in palette.values())
        devices = any(e.get('partStates') and not e.get('quark') and not e.get('furnitureMesh') for e in palette.values())
        chests = any(e.get('partStates') and e.get('quark') for e in palette.values())
        if furniture or devices or chests or ducts or shape_links or ae2 or tanks or kitchen or mekanism or botania or any(entry.get('rotates') or entry.get('fixture')=='glow_panel' for entry in palette.values()):
            furnishing['orientations'](legacy.parent, ae2=ae2, tanks=tanks, kitchen=kitchen, mekanism=mekanism, botania=botania, shape_links=shape_links, ducts=ducts, devices=devices, chests=chests, furniture=furniture)
        if traits:
            write(legacy.with_name('recovered-traits.json'), traits)
        stage.rename(target)
    return dict(blocks=len(ids),placements=sum(sum(v['placements'].values()) for v in palette.values()))


def sweep(home):
    """Report appearance coverage only, independently of behavior or release status."""
    from collections import Counter, defaultdict
    groups = defaultdict(Counter)
    blocks = json.loads((home/'material-pack/materials.json').read_text())['blocks']
    for entry in blocks.values():
        if 'legacy' not in entry:
            continue
        mod = entry['legacy'].split(':')[0]
        if entry.get('vanillaSurface') or entry.get('shapeBases'):
            kind = 'custom'
        elif entry.get('original'):
            kind = 'archive'
        elif entry.get('fixture') or entry['family']=='joinery':
            kind = 'custom'
        elif entry['family']=='panel':
            kind = 'genericPanel'
        else:
            kind = 'family'
        groups[mod][kind] += 1
        groups[mod][kind+'Placements'] += sum(entry['placements'].values())
    return dict(sorted(groups.items(),key=lambda pair:(-pair[1]['genericPanel'],pair[0])))


if __name__ == '__main__':
    if sys.argv[1:] not in (['build'],['build','--originals'],['sweep']):
        raise SystemExit('Use index MODS_DIRECTORY or build [--originals] or sweep')
    root = Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    home = root/'e2-1204-restored'
    if root.is_relative_to(Path(__file__).resolve().parents[1]) or root.stat().st_mode & 0o077 or home.resolve()!=home:
        raise ValueError('Expected private external workspace')
    os.umask(0o077)
    if sys.argv[1]=='sweep':
        print(json.dumps(sweep(home)))
        sys.exit()
    print(json.dumps(build(home,json.loads((root/'archive-index.json').read_text()),'--originals' in sys.argv)))
