"""Stage checked editor exports into a fresh resource tree."""
from pathlib import Path
import subprocess
import json,sys,shutil,hashlib,base64,io
from PIL import Image
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "producers" / "raster"))
from material_swatches import apply_swatches

# Basalt paving, slate pillars, limestone bases and bone insets.
# Row-major swatch numbers from the authoring palette, applied after export.
MATERIALS = {
    'beacon': {3: 1},
    'chain': {3: 5},
    'cyclopean': {0: 1, 4: 5, 2: 3, 3: 4},
    'herringbone': {3: 1, 4: 2, 2: 0, 1: 0},
    'lotus_base': {3: 4},
    'ossuary': {3: 2, 4: 3, 2: 1, 1: 0},
    'reed_shaft': {3: 2, 4: 3, 2: 1, 1: 0},
    'sunken_coffer': {3: 5, 2: 5},
    'watcher': {3: 5},
}

seed,raw,out=map(Path,sys.argv[1:])
out.mkdir()
res=out/'resources'
src=out/'source'
src.mkdir()
def write(p,data):
    p.parent.mkdir(exist_ok=True,parents=True)
    p.write_text(json.dumps(data,indent=2)+'\n')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
names=json.loads((seed/'names.json').read_text())
assert len(set(names))==len(names)==32
assets=res/'assets/veilstone'
data=res/'data/veilstone'
tex=assets/'textures/block/strata.png'
tex.parent.mkdir(parents=True)
subprocess.run(['node', Path(__file__).resolve().parents[3]/'producers/raster/publish-atlas.mjs',
                'veilstone:strata', seed/'strata.png', tex.parent], check=True)
write(res/'veilstone.json',names)
write(assets/'lang/en_us.json',{'block.veilstone.'+n:'Veilstone '+n.replace('_',' ').title() for n in names})
write(res/'data/minecraft/tags/blocks/mineable/pickaxe.json',dict(replace=False,values=['veilstone:'+n for n in names]))
log=dict(editor=json.loads((raw/'editor.json').read_text()),atlas=sha(tex),models={})
rotations=dict(north={},east=dict(y=90),south=dict(y=180),west=dict(y=270),up=dict(x=270),down=dict(x=90))
for name in names:
    project=src/(name+'.bbmodel')
    shutil.copy(raw/project.name,project)
    doc=json.loads(project.read_text())
    embedded=base64.b64decode(doc['textures'][0]['source'].split(',')[1])
    assert Image.open(io.BytesIO(embedded)).convert('RGB').tobytes()==Image.open(seed/'strata.png').convert('RGB').tobytes()
    path=raw/(name+'.json')
    m=json.loads(path.read_text())
    assert m['textures']['0']=='veilstone:block/strata'
    m.pop('format_version',None)
    apply_swatches(m, "veilstone:block/strata", 4, MATERIALS.get(name))
    m['textures']['particle']='#0'
    grid=np.full((32,32),-1)
    assert len(m['elements'])==len(doc['elements'])
    for e in m['elements'][1:]:
        x,y,z=[round(v*2) for v in e['from']]
        a,b,d=[round(v*2) for v in e['to']]
        assert d==6 and 0<=z<6 and 0<=x<a<=32 and 0<=y<b<=32
        assert np.all(grid[x:a,y:b]==-1)
        grid[x:a,y:b]=z
    assert grid.min()>=0
    # Retain vertical edges wherever at least one neighbour is lower.
    for i,e in enumerate(m['elements']):
        e.pop('name',None)
        x,y,z=[round(v*2) for v in e['from']]
        a,b,d=[round(v*2) for v in e['to']]
        for f,face in list(e['faces'].items()):
            assert face['texture']=='#0' and all(0<=v<=16 for v in face['uv'])
            if f=='north': continue
            if {'west':x==0,'east':a==32,'down':y==0,'up':b==32,'south':d==32}[f]:
                face['cullface']=f
            else:
                adjacent={'west':grid[x-1:x,y:b],'east':grid[a:a+1,y:b],'down':grid[x:a,y-1:y],'up':grid[x:a,b:b+1]}
                if adjacent[f].max()<=z: del e['faces'][f]
    block='veilstone:block/'+name
    target=assets/'models/block'/path.name
    write(target,m)
    write(assets/'models/item'/path.name,dict(parent=block,display=dict(gui=dict(rotation=[20,210,0],scale=[.67]*3),ground=dict(scale=[.25]*3,translation=[0,3,0]),thirdperson_righthand=dict(scale=[.375]*3,rotation=[75,45,0]),firstperson_righthand=dict(scale=[.4]*3,rotation=[0,135,0]))))
    write(assets/'blockstates'/path.name,dict(variants={'facing='+k:dict(model=block,**v) for k,v in rotations.items()}))
    write(data/'loot_tables/blocks'/path.name,dict(type='minecraft:block',pools=[dict(rolls=1,entries=[dict(type='minecraft:item',name='veilstone:'+name)],conditions=[dict(condition='minecraft:survives_explosion')])]))
    log['models'][name]=dict(project=sha(project),export=sha(path),runtime=sha(target),cubes=len(m['elements']),faces=sum(len(e['faces']) for e in m['elements']))
write(src/'inventory.json',log)
