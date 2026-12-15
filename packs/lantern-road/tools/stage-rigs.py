"""Publish verified Blockbench projects and their GeckoLib payloads."""
from pathlib import Path
import json, hashlib, shutil, os, sys

os.chdir(Path(__file__).resolve().parents[1])
def read(p):
    return json.loads(Path(p).read_bytes())
def write(p, obj):
    p = Path(p)
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,indent=2)+'\n')
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def require(ok, path):
    if not ok:
        raise ValueError(f'Inconsistent export at {path}')

inputs = Path('source')
resources = Path('src/main/resources')
assets = resources/'assets/lantern_road'
index = read(inputs/'sources.json')
provenance = resources/'lantern-road-provenance.json'
selection = sys.argv[2:]
require(len(selection) <= 1 and all(id in index['entities'] for id in selection), inputs)
previous = read(provenance) if selection else {}
lang_path = assets/'lang/en_us.json'
lang = read(lang_path if selection else 'source/croft/translations.json')
lang.update({'command.lantern_road.company.success':'The travelling company has arrived.',
             'command.lantern_road.company.failed':'Find open ground away from other companies.'})
rigs = previous.get('rigs', {})
copies = {}
require(set(index['entities']) == {p.stem.removesuffix('_spawn_egg') for p in (assets/'models/item').glob('*_spawn_egg.json')},inputs)
for id,row in index['entities'].items():
    if selection and id not in selection:
        continue
    name = 'The Wayfarer' if id=='wizard' else id.replace('_', ' ').title()
    lang['entity.lantern_road.'+id] = name
    lang[f'item.lantern_road.{id}_spawn_egg'] = name+' Spawn Egg'
    root = Path(sys.argv[1])/id
    receipt = read(root/'manifest.json')
    require(receipt['sourceMode']=='project' and len(receipt['textures'])==1,root)
    for file,h in receipt['files'].items():
        require(sha(root/file)==h,root/file)
    src = inputs/row['blockbench']
    model = read(src)
    geo = read(root/'fixture.geo.json')['minecraft:geometry'][0]
    require(geo['description']['identifier']=='geometry.'+id and
            sum(len(b.get('cubes',[])) for b in geo['bones'])==len(model['elements']),src)
    require(set(read(root/'fixture.animation.json')['animations'])=={a['name'] for a in model['animations']},src)
    texture = receipt['textures'][0]['path']
    require(sha(src)==sha(root/'source.bbmodel') and sha(inputs/row['atlas'])==sha(root/texture),src)
    exports = {'fixture.geo.json':assets/f'geo/{id}.geo.json','fixture.animation.json':assets/f'animations/{id}.animation.json',texture:assets/f'textures/entity/{id}.png'}
    for file,path in exports.items():
        require(file in receipt['files'],file)
        copies[path] = root/file
    dest = Path('source')/Path(row['blockbench']).parent
    for name in ('studio.png','studio.json','manifest.json'):
        copies[dest/('export.json' if name=='manifest.json' else name)] = root/name
    row['nativeFront'] = 180
    row['studio'] = (dest/'studio.png').relative_to('source').as_posix()
    rigs[id] = {**{k:receipt[k] for k in ('editorBuild','editorVersion','editorCommit','revision')},
                'sourceSha256':sha(src),'studioSha256':receipt['files']['studio.png'],
                'exports':{str(p.relative_to(resources)):sha(root/f) for f,p in exports.items()}}
for path,source in copies.items():
    path.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(source,path)
write('source/sources.json',index)
write(lang_path,lang)
if selection:
    files = previous['files']
    for path in (*copies, lang_path):
        if path.is_relative_to(resources):
            files[str(path.relative_to(resources))] = sha(path)
    files = dict(sorted(files.items()))
else:
    files = {str(p.relative_to(resources)):sha(p) for p in sorted(resources.rglob('*'))
             if p.is_file() and p.name not in ('fabric.mod.json','lantern-road-provenance.json','.DS_Store')}
write(provenance,dict(schema=1,rigs=rigs,files=files))
print(len(selection) if selection else len(rigs),'published rigs,',len(files),'resources')
