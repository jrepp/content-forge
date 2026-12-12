"""Generate seven survival huts and a manual exhibition hall. Coordinates face north."""
import gzip, io, json, random
from pathlib import Path
import nbtlib as nb
from nbtlib import Compound, List, Int, String, Double, Float, Byte

from witch_biomes import generate_biomes
from witch_habitats import PLANS

SCHOOLS='reedwife tallow_aunt briar_midwife glass_widow bellweather housewalker mother_midnight'.split()
ICONS='reed_still tallow_cluster briar_cradle widows_mirror vesper_bell storm_roost midnight_orrery'.split()
HANG='hanging_vials spirit_lantern drying_herbs shrunken_head bone_chimes thorn_head spirit_lantern'.split()
ITEMS='reed_wick snuffer cold_tallow unpicker heart_knot trueglass silvered_tear mute_bobbin silent_tongue hobble threshold_key dawn_spindle midnight_crown everfull_kettle'.split()

def make(catalog, school, seed):
    if school is not None and SCHOOLS[school] in PLANS:
        return PLANS[SCHOOLS[school]](catalog, random.Random(seed + school)).nbt()
    show=school is None
    rng=random.Random(seed+(-1 if show else school))
    w,d=(23,27) if show else (13,15)
    m=w//2
    lo,hi=2,w-3
    front,back=3,d-3
    floor=4
    eave=11 if show else 9
    cells={}
    entities=[]
    def put(x,y,z,n,f='north'):
        assert 0<=x<w and 0<=z<d and 0<=y<32,(x,y,z,n)
        assert n in catalog and catalog[n]['kind']=='block',n
        cells[x,y,z]=(n,f)
    # Raised apron, staggered legs and stone shoes. Leave the wetland below untouched.
    for x in range(lo,hi+1):
        for z in range(1,back+1):
            put(x,floor,z,'marsh_deck')
            wall=x in (lo,hi) or z in (front,back)
            post=(x in (lo,hi) and (z in (1,front,back) or (z-front)%4==0)) or (z in (front,back) and (x-m)%4==2)
            if post:
                for y in range(floor):put(x,y,z,'mossy_footing' if y==0 else 'lashed_stilt')
            if z<front:
                if z==1 and abs(x-m)>1:put(x,5,z,'rib_fence')
                continue
            if not wall:continue
            f='north' if z==front else 'south' if z==back else 'east' if x==hi else 'west'
            for y in range(5,eave):
                if z==front and abs(x-m)<=1 and y<=7:continue
                face='woven_rush' if y==5 else 'reed_plaster'
                if 6<=y<=7 and (z+x)%3==0:face='amber_lattice'
                put(x,y,z,'lashed_stilt' if post else face,f)
    for x in range(m-1,m+2):
        for z in (0,1):
            put(x,z+3,z,'marsh_deck')
    # Each pitched course sits on solid decking. Close the gables to the ridge.
    for x in range(1,w-1):
        rise=min(x-1,w-2-x)
        y=eave+rise
        for z in range(2,back+2):
            if rise:put(x,y-1,z,'marsh_deck')
            put(x,y,z,'moon_ridge' if x==m else 'rush_thatch','east' if x<m else 'west')
            if z in (front,back):
                for j in range(eave,y-1):
                    put(x,j,z,'amber_lattice' if x==m and j<eave+2 else 'reed_plaster','north' if z==front else 'south')
    # A projecting bargeboard and bracketed canopy carry the hanging lamps.
    for x in range(1,w-1):
        rise=min(x-1,w-2-x)
        put(x,eave+rise-1,2,'moon_ridge')
        if lo<=x<=hi:
            put(x,9,2,'marsh_deck')
            if show:put(x,10,2,'lashed_stilt')
    for x in (lo,hi):
        for y in range(5,9):put(x,y,2,'lashed_stilt')
    for x in (m-2,m+2):
        put(x,8,2,'bone_chimes')
    put(m,8,2,'hanging_vials')
    # Distinct roof silhouettes. Cap each tower with an overhanging hipped crown.
    def tower(x,z,base,icon):
        for dx in range(-1,2):
            for dz in range(-1,2):
                put(x+dx,base,z+dz,'marsh_deck')
                if dx and dz:
                    for dy in (1,2):put(x+dx,base+dy,z+dz,'lashed_stilt')
                put(x+dx,base+4,z+dz,'moon_ridge')
        for dx in range(-2,3):
            for dz in range(-2,3):put(x+dx,base+3,z+dz,'storm_shingles','east' if dx<0 else 'west')
        put(x,base+1,z-1,icon)
        put(x,base+5,z,'storm_roost')
    apex=eave+m-1
    if not show:
        for x in (lo+1,hi-1):
            for z in range(front,back,2):put(x,eave+3,z,'reed_still')
    if show:
        tower(m,front+3,apex,'vesper_bell')
        tower(m,back-3,apex,'midnight_orrery')
        # A lit eye in the public gable and two matching dormers on each slope.
        for dx in range(-5,6):
            radius=[3,3,2,2,1,0][abs(dx)]
            for dy in range(-radius,radius+1):
                n='moon_ridge' if abs(dy)==radius else 'amber_lattice'
                if abs(dx)<=1 and abs(dy)<2:n='woven_rush' if dx else 'soot_chimney'
                put(m+dx,14+dy,2,n)
        for x in (lo+2,hi-2):
            f='west' if x<m else 'east'
            for z in (9,17):
                for dz in range(-1,2):
                    for y in (eave+3,eave+4):
                        put(x,y,z+dz,'amber_lattice' if dz==0 else 'lashed_stilt',f)
                    for dx in range(-1,2):
                        put(x+dx,eave+5,z+dz,'storm_shingles','north' if dz>0 else 'south')
                    put(x+(1 if x<m else -1),eave+4,z+dz,'marsh_deck')
                for dx in range(-1,2):put(x+dx,eave+6,z,'moon_ridge',f)
    # Chimney and projecting beam ends.
    cx=lo+1 if rng.randrange(2) else hi-1
    for y in range(5,eave+5):put(cx,y,back-1,'soot_chimney')
    for z in range(front+2,back,4):
        for x in (lo+1,hi-1):
            put(x,eave-1,z,'lashed_stilt')
            put(x,eave,z,'marsh_deck')
            put(x,eave+1,z,'lashed_stilt')
            put(x,eave-2,z,rng.choice(HANG))
    for x in (lo+1,hi-1):
        put(x,5,2,'briar_trellis')
        put(x,8,2,'spirit_lantern')
    def hang(x,z,n,y=8):
        for j in range(y+1,eave+min(x-1,w-2-x)):
            put(x,j,z,'lashed_stilt' if j>y+1 else 'marsh_deck')
        put(x,y,z,n)
    if not show:
        for j,n in enumerate(['herbalists_table','apothecary_shelf','reed_still','skull_altar']):
            put(hi-1,5,5+j,n,'west')
        for i,n in enumerate(rng.sample(['poppet_shrine','tallow_cluster','briar_cradle','reed_still','widows_mirror'],3)):
            put(lo+1,5,6+i,n,'east')
        for i,n in enumerate(['hanging_vials','hanging_vials','bone_chimes']):
            hang(m-1+i,back-2,n)
        put(m,5,back-2,'bog_cauldron')
        put(m,4,6,'court_inlay')
    else:
        for z in range(4,back):
            for x in range(lo+1,hi):
                # Inset the kettle dais with the dark timber tops of framed panels.
                if max(abs(x-m),abs(z-12))==3 or (abs(x-m)==2 and 4<=z<9):
                    put(x,4,z,'reed_plaster')
                if (abs(x-m),abs(z-12)) in ((0,2),(2,0),(0,6)):put(x,4,z,'court_inlay')
        # Nine segments meet around a single emitting brew cell.
        for dx,dz,f in [(-1,-1,'north'),(1,-1,'east'),(1,1,'south'),(-1,1,'west'),
                        (0,-1,'north'),(1,0,'east'),(0,1,'south'),(-1,0,'west')]:
            put(m+dx,5,12+dz,'kettle_corner' if dx*dz else 'kettle_rim',f)
        put(m,5,12,'midnight_brew')
        for x in (5,17):
            for z in (8,13,18):
                put(x,4,z,'court_inlay')
                put(x,5,z,'moon_ridge')
        put(11,5,21,'moon_ridge')
        for i,n in enumerate(ICONS):
            x,z=(4 if i<3 else 18,7+5*(i%3)) if i<6 else (9,21)
            put(x,5,z,n,'east' if i<3 else 'west' if i<6 else 'north')
            hang(x,z,HANG[i],9)
        for i,n in enumerate(['apothecary_shelf','herbalists_table','skull_altar','poppet_shrine','bog_cauldron','ember_cauldron']):
            x=lo+1 if i%2==0 else hi-1
            put(x,5,6+4*(i//2),n,'east' if i%2==0 else 'west')
        for x in range(6,17):
            put(x,8,4,'storm_shingles')
            put(x,8,3,'marsh_deck')
            put(x,7,4,['hanging_vials','spirit_lantern','drying_herbs','bone_chimes'][x%4])
        # Item displays are confined to the manual template. No survival loot duplication.
        items=ITEMS+[n for n,row in catalog.items() if row['kind']=='item']
        assert len(items)==28
        for i,n in enumerate(items):
            x,z=(3,7+i) if i<14 else (19,7+i-14)
            face='east' if x==3 else 'west'
            if (x,5,z) not in cells:put(x,5,z,'mossy_footing',face)
            put(x,6,z,'woven_rush',face)
            pos=[x+(.5),7.55,z+.5]
            transform=Compound(translation=List[Float]([0,0,0]),scale=List[Float]([.85]*3),
                left_rotation=List[Float]([0,0,0,1]),right_rotation=List[Float]([0,0,0,1]))
            nbt=Compound(id=String('minecraft:item_display'),item=Compound(id=String('seven_kettles:'+n),Count=Byte(1)),
                item_display=String('fixed'),billboard=String('vertical'),transformation=transform,
                Tags=List[String]([String('kettle_gallery')]))
            entities.append(Compound(pos=List[Double](pos),blockPos=List[Int]([x,7,z]),nbt=nbt))
        # Bellweather's south gallery shows every piece of the red court kit.
        for i,n in enumerate(('ashlar','column','capital','oculus','standard','sconce',
                              'reliquary','font','flagstone','channel','elbow','seal')):
            x=5+i
            put(x,5 if i<8 else 4,23,'blood_'+n)
        put(9,6,23,'blood_ashlar')
        missing={n for n,row in catalog.items() if row['kind']=='block'}-{n for n,_ in cells.values()}
        assert not missing,missing
    h=max(y for x,y,z in cells)+1
    palette=[Compound(Name=String('minecraft:air'))]
    indices={}
    blocks=[]
    for y in range(h):
        for x in range(w):
            for z in range(d):
                key=cells.get((x,y,z))
                if not key and (y<=floor or not (lo<x<hi and front<=z<back and y<eave+min(x-1,w-2-x))):continue
                if key and key not in indices:
                    indices[key]=len(palette)
                    palette.append(Compound(Name=String('seven_kettles:'+key[0]),Properties=Compound(facing=String(key[1]))))
                blocks.append(Compound(pos=List[Int]([x,y,z]),state=Int(indices.get(key,0))))
    out=io.BytesIO()
    nb.File(dict(DataVersion=Int(3700),size=List[Int]([w,h,d]),blocks=List[Compound](blocks),
        palette=List[Compound](palette),entities=List[Compound](entities))).write(out)
    return gzip.compress(out.getvalue(),mtime=0)

# Structure ID, biomes, spacing, separation and the heightmap adjustment.
WORLDGEN = (
    ('witch_hut', ['minecraft:swamp', 'minecraft:mangrove_swamp'], 16, 8, -3),
    ('tallow_aunt_hut', ['minecraft:dark_forest'], 30, 12, -4),
    ('briar_midwife_hut', ['minecraft:flower_forest', 'minecraft:birch_forest'], 28, 11, -4),
    ('glass_widow_hut', ['minecraft:old_growth_pine_taiga', 'minecraft:snowy_taiga'], 30, 12, -4),
    ('bellweather_hut', ['seven_kettles:goat_farm'], 26, 10, -4),
    ('housewalker_hut', ['seven_kettles:lonely_mountain'], 26, 10, -3),
    ('mother_midnight_hut', ['seven_kettles:desecrated_swamp'], 26, 10, -3),
)


def generate(data, catalog, seed=771):
    def write(kind, name, obj):
        path = data / 'worldgen' / kind / (name + '.json')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(obj, indent=2) + '\n')

    huts = data / 'structures/huts'
    huts.mkdir(parents=True, exist_ok=True)
    (data / 'structures/witch_hall.nbt').write_bytes(make(catalog, None, seed))
    assert len(SCHOOLS) == len(WORLDGEN)
    for i, (school, placement) in enumerate(zip(SCHOOLS, WORLDGEN)):
        name, biomes, spacing, separation, height = placement
        (huts / (school + '.nbt')).write_bytes(make(catalog, i, seed))
        structure = 'seven_kettles:' + name
        element = dict(element_type='minecraft:single_pool_element', location='seven_kettles:huts/' + school,
                       processors='minecraft:empty', projection='rigid')
        write('template_pool', name, dict(name=structure, fallback='minecraft:empty',
                                          elements=[dict(weight=1, element=element)]))
        # Minecraft 1.20.4 requires a positive depth to place the root piece.
        # These templates have no jigsaw blocks, so they still stop at one piece.
        write('structure', name, dict(type='minecraft:jigsaw', biomes=biomes, step='surface_structures',
                                       spawn_overrides={}, start_pool=structure, size=1,
                                       start_height=dict(absolute=height),
                                       project_start_to_heightmap='WORLD_SURFACE_WG',
                                       max_distance_from_center=80, use_expansion_hack=False))
        spread = dict(type='minecraft:random_spread', spacing=spacing, separation=separation, salt=712034+i)
        if i in (0, 6):
            spread['exclusion_zone'] = dict(other_set='minecraft:swamp_huts', chunk_count=6)
        write('structure_set', name, dict(structures=[dict(structure=structure, weight=1)], placement=spread))

    generate_biomes(write)


if __name__=='__main__':
    import sys
    generate(Path(sys.argv[1]),json.loads(Path('source/cabin/catalog.json').read_text()),int(sys.argv[2]))
