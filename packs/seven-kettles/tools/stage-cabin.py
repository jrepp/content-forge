"""Stage the cabin kit in an empty directory. Run from packs/seven-kettles."""
from pathlib import Path
import subprocess
import json,sys,shutil,hashlib,io,gzip
import nbtlib as nb
from PIL import Image

from witch_biomes import BIOME_NAMES

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "producers" / "raster"))
from material_swatches import apply_swatches

# Weathered stilts, pale reed panels and contrasting basalt and oxblood.
# Row-major swatch numbers from the authoring palette, applied after export.
MATERIALS = {
    'apothecary_shelf': {1: 3, 2: 6, 3: 6},
    'blood_ashlar': {1: 2, 2: 3},
    'blood_column': {1: 6, 2: 7},
    'blood_flagstone': {1: 0, 2: 1},
    'blood_font': {1: 4},
    'blood_reliquary': {1: 2},
    'herbalists_table': {3: 6},
    'lashed_stilt': {1: 0, 2: 5, 3: 10},
    'reed_plaster': {4: 6, 2: 6, 1: 4},
    'rib_fence': {4: 2},
    'woven_rush': {1: 4, 2: 4, 3: 6},
}

seed,raw,out=map(Path,sys.argv[1:])
out.mkdir()
src=out/'source/cabin'
src.mkdir(parents=True)
res=out/'src/main/resources'
assets=res/'assets/seven_kettles'
data=res/'data/seven_kettles'
def write(p,d):
    p.parent.mkdir(exist_ok=True,parents=True)
    p.write_text(json.dumps(d,indent=2)+'\n')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
lang=json.loads(Path('src/main/resources/assets/seven_kettles/lang/en_us.json').read_text())
catalog=json.loads((seed/'catalog.json').read_text())
receipt=json.loads((raw/'editor.json').read_text())
atlas=assets/'textures/block/hearth.png'
atlas.parent.mkdir(parents=True)
pixels={}
for texture in ('hearth.png','garnet.png'):
    subprocess.run(['node', Path(__file__).resolve().parents[3]/'producers/raster/publish-atlas.mjs',
                    'seven_kettles:'+Path(texture).stem, seed/texture, atlas.parent], check=True)
    pixels[texture]=hashlib.sha256(Image.open(seed/texture).convert('RGBA').tobytes()).hexdigest()
assert list(catalog)==[p['name'] for p in receipt['projects']]
shutil.copy(raw/'editor.json',src)
shutil.copy(seed/'catalog.json',src)
display=dict(gui=dict(rotation=[25,210,0],scale=[.65]*3),ground=dict(scale=[.35]*3,translation=[0,3,0]),thirdperson_righthand=dict(scale=[.38]*3,rotation=[70,45,0]),firstperson_righthand=dict(scale=[.42]*3,rotation=[0,135,0]))
for proof in receipt['projects']:
    n=proof['name']
    spec=catalog[n]
    kind=spec['kind']
    file=n+'.json'
    name='seven_kettles:'+n
    assert proof['textures'][0]['rgbaSha256']==pixels[proof['textures'][0]['name']]
    assert sha(raw/file)==proof['javaSha256'] and sha(raw/(n+'.bbmodel'))==proof['projectSha256']
    shutil.copy(raw/(n+'.bbmodel'),src)
    model=json.loads((raw/file).read_text())
    model.pop('format_version',None)
    model['textures']['particle']='#0'
    apply_swatches(model, "seven_kettles:block/" + ("garnet" if n.startswith("blood_") else "hearth"), 4, MATERIALS.get(n))
    model['display']=display
    for e in model['elements']:
        e.pop('name',None)
        for j,d in enumerate(['west','down','north','east','up','south']):
            if kind=='block' and e['from' if j<3 else 'to'][j%3]==(0 if j<3 else 16):
                e['faces'][d]['cullface']=d
    write(assets/'models'/kind/file,model)
    if kind=='block':
        ref='seven_kettles:block/'+n
        write(assets/'models/item'/file,dict(parent=ref))
        write(assets/'blockstates'/file,dict(variants={'facing='+f:dict(model=ref,y=i*90) for i,f in enumerate(['north','east','south','west'])}))
        write(data/'loot_tables/blocks'/file,dict(type='minecraft:block',pools=[dict(rolls=1,entries=[dict(type='minecraft:item',name=name)],conditions=[dict(condition='minecraft:survives_explosion')])]))
    lang[kind+'.seven_kettles.'+n]=n.replace('_',' ').title().replace('Widows ',"Widow’s ").replace('Herbalists ',"Herbalist’s ")
    ingredients=[dict(item='seven_kettles:'+a[1:] if a.startswith('@') else 'minecraft:'+a) for a in spec['ingredients']]
    write(data/'recipes'/file,dict(type='minecraft:crafting_shapeless',category='misc',ingredients=ingredients,result=dict(item=name,count=spec['count'])))
lang.update({f'biome.seven_kettles.{key}': name for key, name in BIOME_NAMES.items()})
write(assets/'lang/en_us.json',lang)

# Air is explicit in the cabin, leaving terrain beneath the raised deck intact.
cells={}
def put(x,y,z,n,f='north'):
    assert n in catalog
    cells[x,y,z]=(n,f)
for x in range(7):
    for z in range(9):
        if x in (0,6) and z in (0,8):
            for y in range(6):put(x,y,z,'lashed_stilt')
        elif x in (0,6) or z in (0,8):
            f='west' if x==0 else 'east' if x==6 else 'north' if z==0 else 'south'
            for y in range(3,6):
                if z==0 and x==3 and y<5:continue
                put(x,y,z,'amber_lattice' if y==4 and (x+z)%2 else 'reed_plaster' if y>3 else 'woven_rush',f)
        put(x,2,z,'court_inlay' if (x,z)==(3,4) else 'marsh_deck')
        for y in range(6,6+min(x,6-x)):
            if z in (0,8) or y==5+min(x,6-x):
                put(x,y,z,'reed_plaster' if z in (0,8) else 'marsh_deck','north' if z==0 else 'south')
        put(x,6+min(x,6-x),z,'moon_ridge' if x==3 else 'rush_thatch','east' if x<3 else 'west')
for x,z,n in [(1,2,'apothecary_shelf'),(1,3,'herbalists_table'),(1,5,'briar_cradle'),(1,7,'widows_mirror'),(3,7,'reed_still'),(5,7,'tallow_cluster'),(5,5,'vesper_bell'),(5,3,'midnight_orrery')]:
    put(x,3,z,n,'east' if x==1 else 'west' if x==5 else 'north')
for y in range(3,10):put(5,y,1,'soot_chimney')
put(5,10,1,'storm_roost')
states=[nb.Compound(Name=nb.String('minecraft:air'))]
keys={}
blocks=[]
for y in range(11):
    for x in range(7):
        for z in range(9):
            key=cells.get((x,y,z))
            if not key and y<2:continue
            if key and key not in keys:
                keys[key]=len(states)
                states.append(nb.Compound(Name=nb.String('seven_kettles:'+key[0]),Properties=nb.Compound(facing=nb.String(key[1]))))
            blocks.append(nb.Compound(pos=nb.List[nb.Int]([x,y,z]),state=nb.Int(keys.get(key,0))))
buf=io.BytesIO()
nb.File(dict(DataVersion=nb.Int(3700),size=nb.List[nb.Int]([7,11,9]),blocks=nb.List[nb.Compound](blocks),palette=nb.List[nb.Compound](states),entities=nb.List[nb.Compound]())).write(buf)
(data/'structures').mkdir()
(data/'structures/crooked_still.nbt').write_bytes(gzip.compress(buf.getvalue(),mtime=0))
from huts import generate
generate(data,catalog)
from blood_sites import generate as courts
courts(data,catalog)
# Exclude the shared translation file from the standalone kit fingerprint.
write(res/'seven-kettles-cabin.json',dict(entries=catalog,translations={row['kind']+'.seven_kettles.'+n:lang[row['kind']+'.seven_kettles.'+n] for n,row in catalog.items()},files={str(p.relative_to(res)):sha(p) for p in sorted(res.rglob('*')) if p.is_file() and p.parent.name!='lang'}))
provenance='seven-kettles-provenance.json'
existing=Path('src/main/resources')
manifest=json.loads((existing/provenance).read_text())
for path,digest in manifest['files'].items():
    if not (res/path).exists() and sha(existing/path)!=digest:
        raise ValueError('Existing resource has changed: '+path)
manifest['files'].update({str(p.relative_to(res)):sha(p) for p in res.rglob('*') if p.is_file()})
manifest['files']=dict(sorted(manifest['files'].items()))
write(res/provenance,manifest)
assert (res/provenance).stat().st_size<=65536
