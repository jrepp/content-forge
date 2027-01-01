"""Bellweather's red courts. Geometry is in sixteenths on the cabin grid."""
from PIL import Image
import math,random

def carve(out,start,b,band):
    # Basalt, smoked slate, iron, edge, old brass, parchment, oxblood, lacquer, ember.
    colors='242329 323036 403d41 514b4b 98744c c4ae88 491e2a 822738 c33d46 f49164'.split()
    atlas=Image.new('RGB',(128,128))
    rng=random.Random(702)
    for i,c in enumerate(colors):
        field=[[rng.randint(-2,2) for _ in range(8)] for _ in range(8)]
        for y in range(32):
            for x in range(32):
                v=field[y//4][x//4]+round(2*math.sin(y*.37+x*.14))
                atlas.putpixel((i%4*32+x,i//4*32+y),tuple(k+v for k in bytes.fromhex(c)))
    atlas.save(out/'garnet.png')
    def piece(n,items,light=0,count=4):
        start('blood_'+n,items,light,count)
    def drop(x,y,z):
        for j,w in enumerate([4,6,8,8,8,6,6,4,4,2,2]):
            b(7 if j<2 else 8,x-w/2,y+j,z,w,1,.5)
        b(9,x+1,y+3,z-.25,1,3,.25)
    piece('ashlar','deepslate_bricks red_dye')
    b(1,0,0,1,16,16,15)
    for j in range(2):
        for x,w in ([(0,16)] if j else [(0,8),(8,8)]):
            b(2,x+.125,j*8+.125,0,w-.25,7.75,1)
    piece('flagstone','polished_deepslate red_dye')
    band(1,0,8,15.75);band(2,15.75,7.875,.25)
    piece('column','polished_basalt blackstone')
    band(1,0,5,16)
    for j in (3,7,11):
        for edge in (2,13):
            b(2,j,0,edge,2,16,1);b(2,edge,0,j,1,16,2)
    piece('capital','polished_basalt gold_nugget')
    for c,y,r,h in [(1,0,6,3),(4,3,6.5,1),(2,4,6,4),(3,8,7,2),(1,10,8,4),(2,14,7.5,2)]:band(c,y,r,h)
    for x in (3,7,11):b(4,x,6,1.5,2,2,.5)
    for corner in (False,True):
        piece('elbow' if corner else 'channel','redstone polished_deepslate '+('brick' if corner else 'flint'),3)
        band(2,0,8,15)
        # North to east bend or north/south run.
        b(2,0,15,0,6,1,16)
        b(0,6,15,0,1,1,10 if corner else 16)
        b(7,7,15,0,2,1,9 if corner else 16)
        b(0,9,15,0,1,1,7 if corner else 16)
        b(2,10,15,0,6,1,6 if corner else 16)
        if corner:
            b(0,10,15,6,6,1,1);b(7,9,15,7,7,1,2)
            b(0,7,15,9,9,1,1);b(2,6,15,10,10,1,6)
    piece('seal','redstone gold_nugget polished_deepslate',6,1)
    band(1,0,8,15)
    for z in range(16):
        def color(x):
            r=math.hypot(x-7.5,z-7.5)
            c=4 if 5.5<r<6.5 else 8 if min(abs(x-7.5),abs(z-7.5))<1 or r<2 else 1
            return c
        x=0
        while x<16:
            end=x+1
            while end<16 and color(end)==color(x):end+=1
            b(color(x),x,15,z,end-x,1,1)
            x=end
    piece('font','cauldron redstone_block gold_nugget',10,1)
    for c,y,r,h in [(1,0,7,2),(3,2,6,1),(1,3,4,5),(4,8,5,1),(2,9,7,2),(1,11,8,1),(7,12,7,1)]:band(c,y,r,h)
    for z in (0,14):b(3,0,13,z,16,1,2)
    for x in (0,14):b(3,x,13,2,2,1,12)
    for x in (2,12):
        for z in (2,12):b(4,x,13,z,2,2,2)
    b(8,5,13,6,6,.25,1);b(8,6,13,7,1,.25,3)
    piece('sconce','redstone_torch iron_nugget blackstone',12,2)
    for c,y,r,h in [(1,0,5,2),(4,2,3,1),(2,3,2,4),(4,7,4,1),(6,8,3,5),(8,13,2,2),(9,15,1,1)]:band(c,y,r,h)
    for x in (4,11):
        for z in (4,11):b(4,x,8,z,1,6,1)
    b(9,7,9,4.5,2,4,.5)
    piece('reliquary','bone_block gold_nugget redstone',7,1)
    band(1,0,7,2);band(4,2,6,1);band(0,3,5,10);band(4,13,6,1);band(2,14,7,2)
    for x in (2,13):
        for z in (2,13):b(5,x,3,z,1,10,1)
    drop(8,3,2.5)
    piece('standard','red_wool string gold_nugget',0,2)
    b(4,0,14,7,16,2,2);b(6,2,4,7,12,10,1)
    for j in range(4):b(6,2+j,3-j,7,12-j*2,1,1)
    drop(8,3,6.5)
    piece('oculus','red_stained_glass glowstone_dust blackstone',9,2)
    b(1,0,0,2,16,16,14)
    for y in range(16):
        w=min(12,2+2*min(y,15-y))
        b(4,8-w/2,y,1.5,w,1,.5)
        if w>2:b(6,9-w/2,y,.75,w-2,1,.75)
    drop(8,2,0.25)
