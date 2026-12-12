"""Three Bellweather sites. All entrances face north before jigsaw rotation."""
import gzip,io,json
import nbtlib as nb
from nbtlib import Compound,List,String,Int

SITES=['red_tide_court','vesper_cloister','sanguine_belfry']

def build(kind,catalog):
    cells={}
    width,depth=[(17,17),(19,23),(15,19)][kind]
    m=width//2
    center=[8,12,11][kind]
    def put(x,y,z,block,face='north'):
        assert 0<=x<width and 0<=z<depth and y>=0
        name=block if block in catalog else 'blood_'+block
        assert catalog[name]['kind']=='block',name
        cells[x,y,z]=(name,face)
    def pier(x,z,h,cap='capital'):
        for y in range(2,h):put(x,y,z,'ashlar' if y==2 else 'column')
        put(x,h,z,cap)
    def shrine(x,z):
        put(x,2,z,'font')
        put(x,1,z,'seal')
    def loop(radius):
        for i in range(-radius+1,radius):
            for sign in (-1,1):
                put(m+i,1,center+sign*radius,'channel','east')
                put(m+sign*radius,1,center+i,'channel')
        for a,b,f in [(-1,-1,'east'),(1,-1,'south'),(1,1,'west'),(-1,1,'north')]:
            put(m+a*radius,1,center+b*radius,'elbow',f)
    # Two-course foundation. Preserve trees and soil outside the site footprint.
    for z in range(depth):
        for x in range(width):
            if kind==0 and (x-m)**2+(z-center)**2>69:continue
            if kind and z<3 and abs(x-m)>z+2:continue
            put(x,0,z,'ashlar')
            put(x,1,z,'flagstone')
    loop(3)
    shrine(m,center)
    if kind==0:
        for i in (-2,-1,1,2):
            put(m+i,1,center,'channel','east')
            put(m,1,center+i,'channel')
        for dx,dz,face in [(3,0,'west'),(-3,0,'east'),(0,3,'north'),(0,-3,'south')]:
            put(m+dx,1,center+dz,'seal')
        for dx,dz in [(-5,-5),(5,-5),(-5,5),(5,5),(-7,0),(7,0)]:
            x,z=m+dx,center+dz
            h=5 if dz<0 else 7
            pier(x,z,h)
            put(x,h+1,z,'sconce')
            put(x,h-1,z,'oculus','east' if dx<0 else 'west')
        # Broken halo with a pendant over the far end of the court.
        for x in (m-3,m+3):pier(x,14,7)
        for dx in range(-3,4):
            y=8+min(2,3-abs(dx))
            put(m+dx,y,14,'ashlar')
            if abs(dx)<3:put(m+dx,y-1,14,'ashlar')
        put(m,8,14,'standard')
        put(m,2,14,'reliquary')
    elif kind==1:
        # A procession aisle with a collapsed west arcade and a lancet window.
        for x in (2,16):
            for z in range(4,21):
                put(x,2,z,'ashlar')
                put(x,3,z,'ashlar')
            for i,z in enumerate(range(4,21,4)):
                h=8 if x==16 else [8,8,3,5,8][i]
                pier(x,z,h)
                if h==8:put(x,h+1,z,'ashlar')
            for z in range(4,21):
                if x==2 and z>8:continue
                for dx in (-1,0,1):
                    put(x+dx,9,z,'flagstone')
                if z%4==2:
                    put(x,8,z,'standard','east' if x==2 else 'west')
                    put(x,7,z,'bone_chimes','east' if x==2 else 'west')
            for z in (6,10,14,18):
                put(x+(1 if x==2 else -1),2,z,'skull_altar','east' if x==2 else 'west')
        for x in range(3,16):
            h=11-abs(m-x)
            for y in range(2,h+1):
                pane=(abs(m-x)<=2 and 5<=y<=9-abs(m-x) and (m-x)%2==0)
                put(x,y,20,'oculus' if pane else 'ashlar')
            put(x,h+1,20,'capital')
        for x in (m-4,m+4):
            for z in (4,8,16,19):
                pier(x,z,3);put(x,4,z,'sconce')
        for x in (m-1,m,m+1):put(x,2,19,'reliquary' if x==m else 'tallow_cluster')
        for z in range(2,9):put(m,1,z,'channel')
        put(m,1,9,'seal')
    else:
        # Open-sided vaulted bell tower with four buttresses and a copper spire.
        for sign in (-1,1):
            for z in (4,7):
                x=m+sign*2
                pier(x,z,3);put(x,4,z,'sconce')
            for side in (-1,1):
                x,z=m+sign*4,center+side*4
                pier(x,z,10)
                for j in range(1,3):
                    pier(x+sign*j,z,9-3*j)
                put(x,6,z,'oculus')
                for y in (12,13,14):put(x,y,z,'column')
            for i in range(-4,5):
                put(m+sign*4,10,center+i,'ashlar')
                put(m+i,10,center+sign*4,'ashlar')
                if abs(i)>=2:
                    for j in range(abs(i)-1):
                        put(m+i,9-j,center+sign*4,'ashlar')
                        put(m+sign*4,9-j,center+i,'ashlar')
            put(m+sign*3,7,center-4,'standard')
            put(m+sign*2,2,center+2,'reliquary')
        for y in (11,15):
            for dx in range(-5,6):
                for dz in range(-5,6):
                    put(m+dx,y,center+dz,'flagstone' if max(abs(dx),abs(dz))<5 else 'capital')
        for h in range(5):
            radius=4-h
            for dx in range(-radius,radius+1):
                for dz in range(-radius,radius+1):
                    put(m+dx,16+h,center+dz,'storm_shingles','east' if dx<=0 else 'west')
        put(m,21,center,'sconce')
        # Suspend one heavy bell below the main vault. A brass lip and a
        # separate clapper keep its shape readable from the north approach.
        put(m,14,center,'column')
        put(m,13,center,'column')
        put(m,12,center,'vesper_bell')
        for y in (10,9):put(m,y,center,'column')
        for dx in range(-2,3):
            for dz in range(-2,3):
                r=max(abs(dx),abs(dz))
                if r<=1:
                    put(m+dx,8,center+dz,'capital')
                    for y in (7,6):put(m+dx,y,center+dz,'ashlar')
                if r==2 and abs(dx)+abs(dz)<4:
                    put(m+dx,5,center+dz,'capital')
        put(m,7,center-1,'oculus')
        put(m,5,center,'column')
        put(m,4,center,'reliquary')
    height=1+max(y for x,y,z in cells)
    palette=[Compound(Name=String('minecraft:air'))]
    keys={}
    blocks=[]
    for y in range(height):
        for z in range(depth):
            for x in range(width):
                if (x,1,z) not in cells:continue
                value=cells.get((x,y,z))
                if value and value not in keys:
                    keys[value]=len(palette)
                    palette.append(Compound(Name=String('seven_kettles:'+value[0]),Properties=Compound(facing=String(value[1]))))
                blocks.append(Compound(pos=List[Int]([x,y,z]),state=Int(keys.get(value,0))))
    buf=io.BytesIO()
    nb.File(dict(DataVersion=Int(3700),size=List[Int]([width,height,depth]),palette=List[Compound](palette),
        blocks=List[Compound](blocks),entities=List[Compound]())).write(buf)
    return gzip.compress(buf.getvalue(),mtime=0)

def generate(data,catalog):
    folder=data/'structures/blood'
    folder.mkdir()
    elements=[]
    for i,name in enumerate(SITES):
        (folder/(name+'.nbt')).write_bytes(build(i,catalog))
        elements.append(dict(weight=[4,2,1][i],element=dict(element_type='minecraft:single_pool_element',
            location='seven_kettles:blood/'+name,processors='minecraft:empty',projection='rigid')))
    def write(kind,value):
        (data/'worldgen'/kind/'blood_court.json').write_text(json.dumps(value,indent=2)+'\n')
    key='seven_kettles:blood_court'
    write('template_pool',dict(name=key,fallback='minecraft:empty',elements=elements))
    write('structure',dict(type='minecraft:jigsaw',biomes=['minecraft:dark_forest','minecraft:swamp','minecraft:old_growth_pine_taiga'],
        step='surface_structures',spawn_overrides={},start_pool=key,size=1,start_height=dict(absolute=-2),
        project_start_to_heightmap='WORLD_SURFACE_WG',max_distance_from_center=80,use_expansion_hack=False))
    write('structure_set',dict(structures=[dict(structure=key,weight=1)],placement=dict(type='minecraft:random_spread',
        spacing=22,separation=10,salt=729172,exclusion_zone=dict(other_set='seven_kettles:witch_hut',chunk_count=3))))
