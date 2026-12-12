"""Build a sealed modular burial hall with a central aisle and twin rows of piers."""
from pathlib import Path
import json,sys,random,gzip,io
import nbtlib as nb
from nbtlib import Int,String,List,Compound

def hall(names,bays,seed):
    assert 2<=bays<=10
    rng=random.Random(seed)
    width,height,length=12,7,4*bays+3
    cells={}
    def put(x,y,z,tile,facing):
        cells[x,y,z]=(names[tile],facing)
    for z in range(length):
        for x in range(width):
            put(x,0,z,3 if x in (4,7) and z%4==3 else 9 if x in (5,6) and z in (1,length-2) else 1,'up')
            put(x,6,z,25 if x in (5,6) and z%4==3 else 1,'down')
        for x,f in [(0,'east'),(11,'west')]:
            for y,t in enumerate([0,1,rng.choice([16,18,21,23]) if z%4==1 else 17 if z%4==3 else 1,1,8 if z%4==3 else 0,7]):
                put(x,y+1,z,t,f)
    for z,f in [(0,'south'),(length-1,'north')]:
        for x in range(width):
            for y,t in enumerate([0,1,2,1,10,7]):
                put(x,y+1,z,t,f)
        for i,t in enumerate([24,12,13,26]):
            put(7-i if z==0 else 4+i,4,z,t,f)
        for x in (3,8):
            for y,t in enumerate([5,4,4,6,30]):put(x,y+1,z,t,f)
        for x in (5,6):
            for y in (1,2):put(x,y,z,29 if y==2 else 27,f)
    for j in range(bays):
        z=3+j*4
        for x,f in [(2,'east'),(9,'west')]:
            for y,t in enumerate([5,4,30,6,11]):put(x,y+1,z,t,f)
        for x,t in enumerate([7,14,15,7],4):put(x,5,z,t,'south')
        for x in (1,10):
            put(x,1,z+2,23,'up')
    for x,t in enumerate([16,28,31,18,19,20,22,21],2):
        put(x,3,0,t,'south')
    return (width,height,length),cells

def template(size,cells):
    states=[Compound(Name=String('minecraft:air'))]
    keys={}
    blocks=[]
    for y in range(size[1]):
        for z in range(size[2]):
            for x in range(size[0]):
                pos=x,y,z
                k=cells.get(pos)
                if k and k not in keys:
                    keys[k]=len(states)
                    states.append(Compound(Name=String('veilstone:'+k[0]),Properties=Compound(facing=String(k[1]))))
                blocks.append(Compound(pos=List[Int](pos),state=Int(keys.get(k,0))))
    nbt=nb.File(dict(DataVersion=Int(3700),size=List[Int](size),blocks=List[Compound](blocks),palette=List[Compound](states),entities=List[Compound]()))
    buf=io.BytesIO()
    nbt.write(buf)
    return gzip.compress(buf.getvalue(),mtime=0)

if __name__=='__main__':
    root=Path(sys.argv[1])
    names=json.loads((root/'veilstone.json').read_text())
    data=root/'data/veilstone'
    path=data/'structures/crypt.nbt'
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(template(*hall(names,int(sys.argv[2]),int(sys.argv[3]))))
    print(nb.load(path)['size'])
    def write(kind,obj):
        p=data/'worldgen'/kind/'crypt.json'
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text(json.dumps(obj,indent=2)+'\n')
    id='veilstone:crypt'
    write('template_pool',dict(name=id,fallback='minecraft:empty',elements=[dict(weight=1,element=dict(element_type='minecraft:single_pool_element',location=id,processors='minecraft:empty',projection='rigid'))]))
    write('structure',dict(type='minecraft:jigsaw',biomes='#minecraft:is_overworld',step='underground_structures',spawn_overrides={},start_pool=id,size=1,start_height=dict(type='minecraft:uniform',min_inclusive=dict(absolute=-36),max_inclusive=dict(absolute=16)),max_distance_from_center=80,use_expansion_hack=False))
    write('structure_set',dict(structures=[dict(structure=id,weight=1)],placement=dict(type='minecraft:random_spread',spacing=24,separation=10,salt=7315649)))
