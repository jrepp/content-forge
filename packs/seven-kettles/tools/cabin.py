"""Seven Kettles / The Crooked Still. Write editable Blockbench inputs into a new directory."""
from pathlib import Path
from PIL import Image
import json, random, sys, uuid, base64, math

out=Path(sys.argv[1])
out.mkdir()
# Pitch, oak, cedar, honey, reed, moss, linen, wax, copper, gold, patina,
# sea glass, ink, pearl, berry, orchid. A 32 texel material square per swatch.
palette='25252d 413638 584441 715649 8b6d52 52655b bda584 f3d697 805544 c49559 486360 83ceb4 393541 93aaa8 914759 9b80bb'.split()
atlas=Image.new('RGB',(128,128))
rng=random.Random(331)
# Long grain clusters keep the silhouette legible at a distance.
for i,c in enumerate(palette):
    wood=i in (1,2,3,4)
    field=[[rng.randrange(-3,4) for _ in range(8)] for _ in range(16)]
    for y in range(32):
        for x in range(32):
            grain=round(3*math.sin(y*.84+math.sin(x*.24+y*.19))) if wood else 0
            v=grain+field[y//2 if wood else y//4][x//8 if wood else x//4]
            atlas.putpixel((32*(i%4)+x,32*(i//4)+y),tuple(k+v for k in bytes.fromhex(c)))
atlas.save(out/'hearth.png')
catalog={}
def start(name,ingredients,light=0,count=4,kind='block'):
    global boxes
    boxes=[]
    catalog[name]=dict(kind=kind,ingredients=ingredients.split(),light=light,count=count,boxes=boxes)
def b(c,x,y,z,w,h,d):
    assert min(x,y,z)>=0 and max(x+w,y+h,z+d)<=16 and min(w,h,d)>0
    boxes.append((c,[x,y,z],[x+w,y+h,z+d]))
def band(c,y,r,h=1):
    b(c,8-r,y,8-r,2*r,h,2*r)
def bottle(x,y,z,c):
    b(10,x,y,z,3,1,3);b(c,x,y+1,z,3,3,3)
    b(13,x+.5,y+4,z+.5,2,1,2);b(3,x+1,y+5,z+1,1,1,1)
    b(7,x+.5,y+2,z-.25,.5,1.5,.25)
def frame():
    for x in (0,14):b(1,x,0,0,2,16,16)
    for y in (0,14):b(2,2,y,0,12,2,16)
    for x in (2,13):
        for y in (2,13):b(9,x,y,0,1,1,1)
start('marsh_deck','spruce_planks spruce_planks vine')
for j in range(4):
    b(3,0,0,j*4,16,16,3.75);b(2,0,0,j*4+3.75,16,15.75,.25)
    for x in (1,14):b(8,x,15.75,j*4+3.75,1,.25,.25)
start('lashed_stilt','spruce_log string')
band(1,0,5,15.875)
for x in (2,11):
    for z in (2,11):b(2,x,0,z,3,16,3)
for y in (2,12):band(3,y,6.5,1.5)
for x in (6,8):b(4,x,1,1,1,3,.5)
start('reed_plaster','mud wheat clay_ball')
frame();b(4,2,2,2,12,12,14)
for i in range(12):b(2,2+i,2+i,1,1,1.5 if i<11 else 1,1)
start('woven_rush','sugar_cane bamboo')
frame();b(3,2,2,2,12,12,14)
for i in range(6):
    for j in range(6):b(4 if (i+j)%2 else 3,2+i*2,2+j*2,1 if (i+j)%2 else .5,2,1.75,1 if (i+j)%2 else 1.5)
start('mossy_footing','stone_bricks moss_block')
for j in range(4):
    for x,w in ([(0,8),(8,8)] if j%2 else [(0,4),(4,8),(12,4)]):
        b(0,x,j*4,1,w,4,15)
        b(5 if (x+j)%3==0 else 10,x+.125,j*4+.125,0,w-.25,3.75,1)
start('soot_chimney','bricks charcoal')
for j in range(4):
    band(1,j*4,6,3);band(0,j*4+3,6.5)
    for x in range(2+2*(j%2),14,4):b(8,x,j*4,1.75,1,3,.25)
start('storm_shingles','cut_copper spruce_planks')
for j in range(4):
    for k in range(4):
        b(10,k*4,0,j*4,4,16-j*3,4)
        b(5,k*4,16-j*3-1,j*4+3.75,4,.875,.5) if j<3 else None
start('rush_thatch','hay_block spruce_planks')
for i in range(4):
    b(4,0,0,i*4,16,16-i*3,4)
start('moon_ridge','deepslate_tiles amethyst_shard')
for j in range(4):b(12 if j%2==0 else 0,0,j*4,2*j,16,4,16-4*j)
for x in (1,13):b(8,x,15.25,5,2,.5,6)
start('amber_lattice','glass_pane glowstone_dust spruce_planks',10)
frame();b(7,2,2,3,12,12,1)
for x in (5,10):b(2,x,2,1,1,12,2)
for y in (5,10):b(3,2,y,.5,12,1,.5)
for i in range(-4,5):
    for y in {4-abs(i),abs(i)-4}:b(8,7.5+i,7.5+y,0,1,1,.5)
start('briar_trellis','vine oak_fence')
for x in (0,14):b(2,x,0,6,2,16,4)
for y in (2,7,12):b(3,2,y,7,12,1,2)
for i in range(14):
    x=6+round(4*math.sin(i*.55));b(5,x,i,5,3,1,2)
    if i%3==0:b(14,x-1,i,4,2,2,1)
start('apothecary_shelf','barrel glass_bottle spruce_slab',0,1)
b(1,0,0,13,16,16,3)
for x in (0,15):b(2,x,0,1,1,16,12)
for y in (0,7,14):b(3,1,y,1,14,1,12)
for j in range(2):
    for i in range(3):bottle(2+i*4,1+j*7,3+j*3,[11,14,15,9][i+j])
start('herbalists_table','crafting_table spruce_slab fern',0,1)
for x in (1,12):
    for z in (1,12):
        b(2,x,0,z,3,11,3);b(8,x-.25,2,z-.25,3.5,1,3.5)
band(3,11,8,2);b(6,2,13,0,6,.5,16)
for i in range(3):b(5,3+i,13.5,4+i,1,1,6)
b(12,9,13,5,5,2,6);b(9,11,15,5,1,.5,6)
start('court_inlay','polished_blackstone gold_nugget redstone')
band(0,0,8,15)
for z in range(16):
    def color(x):
        r=math.hypot(x-7.5,z-7.5)
        return 9 if 5.4<r<6.6 else 14 if abs(x-7.5)+abs(z-7.5)<4 else 12
    x=0
    while x<16:
        end=x+1
        while end<16 and color(end)==color(x):end+=1
        b(color(x),x,15,z,end-x,1,1)
        x=end
# Signature furnishings and their craft components, ordered by encounter.
props=['reed_still','tallow_cluster','briar_cradle','widows_mirror','vesper_bell','storm_roost','midnight_orrery']
parts=['marsh_ampoule','braided_wick','root_spool','mirror_shard','bell_blank','copper_vane','star_lens']
for i,n in enumerate(props):
    start(n,'@'+parts[i]+' '+['cauldron','candle','flower_pot','glass','gold_ingot','lightning_rod','clock'][i],[6,14,0,5,0,0,12][i],1)
    if i==0:
        for x in (2,9):
            for z in (2,9):b(1,x,0,z,3,4,3)
        for c,y,r,h in [(8,4,6,2),(10,6,7,4),(9,10,7.5,1),(11,11,6,.5)]:band(c,y,r,h)
        b(8,3,11.5,9,2,4.5,2);b(9,5,14,9,7,2,2);b(8,11,12,9,1,2,2)
    elif i==1:
        band(8,0,6,1);band(9,1,5,1)
        for x,z,h in [(4,4,5),(9,4,7),(6,9,10)]:
            b(6,x,2,z,3,h-1,3);b(7,x,1+h,z,3,1,3)
            b(7,x+.5,h-1,z-.5,1,3,.5);b(0,x+1,h+2,z+1,1,1,1)
            b(9,x+.5,h+3,z+.5,2,2,2);b(7,x+1,h+5,z+1,1,1,1)
    elif i==2:
        for j in range(4):band(2+j%2,j*1.5,4+j*.75,1.5)
        band(5,6,6,1)
        for x,z,h in [(3,6,6),(9,9,7),(7,4,4)]:
            b(5,x,7,z,1,h,1);b(5,x-2,8,z,2,1,2);b(14,x-1,h+7,z-1,3,2,3)
    elif i==3:
        band(12,0,6,2);b(1,6,2,7,4,12,3)
        for j,w in enumerate([6,10,12,12,12,10,6]):
            b(13,8-w/2,2+j*2,5,w,2,2)
            b(10,9-w/2,2+j*2,4.5,w-2,2,.5)
            b(7,6+j*.5,2+j*2,4,1,2,.5)
    elif i==4:
        for x in (1,13):b(1,x,0,6,2,14,4)
        b(3,0,14,5,16,2,6)
        for c,y,r,h in [(8,2,1.5,2),(9,4,5,1),(8,5,4,2),(9,7,3,4),(8,11,2,2),(0,13,1,1)]:band(c,y,r,h)
    elif i==5:
        for c,y,r,h in [(1,0,5,2),(3,2,4,5),(10,7,6,2),(8,9,4,2),(10,11,2,2),(9,13,1,3)]:band(c,y,r,h)
        b(7,6,3,3.5,4,3,.5);b(2,7.5,3,3,1,3,.5)
    else:
        band(12,0,6,2);band(9,2,4,1);band(8,3,1,5);band(15,8,2,4)
        for j in range(12):
            a=math.pi*j/6
            b(7 if j%3==0 else 9,7+round(6*math.sin(a)),9+round(4*math.sin(a)),7+round(6*math.cos(a)),2,2,2)
        band(7,14,1,2)
for i,n in enumerate(parts):
    start(n,['glass_bottle seagrass','string honeycomb','stick hanging_roots','glass quartz','gold_nugget iron_ingot','copper_ingot feather','amethyst_shard glowstone_dust'][i],0,1,'item')
    if i==0:
        for c,y,r,h in [(10,1,3,1),(11,2,4,6),(10,8,3,1),(13,9,2,3),(3,12,2,2)]:band(c,y,r,h)
        b(7,5,4,3.5,1,3,.5)
    if i in (1,2):
        for y in (1,12):band(3,y,4,2)
        for j in range(9):band(([6,7] if i==1 else [2,5])[j%2],3+j,3-j%2*.5)
        b(4 if i==1 else 5,7,13,7,2,3,2)
    if i==3:
        for j,w in enumerate([2,4,6,8,6,4,2]):
            b(13,5+j*.5,1+j*2,7,w,2,2);b(11,5+j*.5,1+j*2,6,1,2,1)
    if i==4:
        for j in range(5):band(8 if j%2 else 9,3+2*j,6-j,2)
    if i==5:
        band(8,1,1,14);b(9,1,8,6,14,2,1)
        for j in range(3):b(10,1+j,6+j,5,1,6-2*j,1)
    if i==6:
        for j,w in enumerate([6,10,12,12,10,6]):
            b(9,8-w/2,2+j*2,7,w,2,2);b(12,9-w/2,2+j*2,6,w-2,2,1)
        b(15,7,4,5,2,8,1);b(7,5,7,4,6,2,1)
from ritual import carve
carve(start,b,band,bottle)
from blood import carve as red_court
red_court(out,start,b,band)
for name,row in catalog.items():
    texture='garnet.png' if name.startswith('blood_') else 'hearth.png'
    elements=[]
    def uid(k):return str(uuid.uuid5(uuid.NAMESPACE_URL,'seven_kettles:'+name+str(k)))
    for i,(c,a,t) in enumerate(row.pop('boxes')):
        u,v=c%4*4,c//4*4
        faces={}
        for f in 'north south east west up down'.split():
            j,k=(2,1) if f in ('east','west') else (0,2) if f in ('up','down') else (0,1)
            faces[f]=dict(uv=[u+a[j]/4,v+(16-t[k])/4,u+t[j]/4,v+(16-a[k])/4],texture=0)
        elements.append(dict(uuid=uid(i),name=f'piece_{i}',faces=faces,**{'from':a,'to':t,'box_uv':False}))
    model=dict(meta=dict(format_version='5.0',model_format='java_block',box_uv=False),name=name,resolution=dict(width=16,height=16),elements=elements,outliner=[e['uuid'] for e in elements],textures=[dict(uuid=uid('atlas'),id='0',name=texture,namespace='seven_kettles',folder='block',width=128,height=128,uv_width=16,uv_height=16,source='data:image/png;base64,'+base64.b64encode((out/texture).read_bytes()).decode())])
    (out/(name+'.bbmodel')).write_text(json.dumps(model))
(out/'names.json').write_text(json.dumps(list(catalog)))
(out/'catalog.json').write_text(json.dumps(catalog,indent=2))
