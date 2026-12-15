"""Ash Regent. Design coordinates follow the supplied 1284 x 2000 ink plate."""
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "packs/lantern-road/tools"))
from travellers import Rig

r = Rig("ash_regent", 1024)
ink, void, iron, tin, silver, bone, milk, gold, light = (
    "#141322", "#252436", "#414155", "#717080", "#aaa7a5",
    "#d6ceb9", "#fff3d4", "#b7814e", "#ffca69")
r.source = {"referenceSha256": "d25a69b952bce571e249c069a5c692461e1e725ee3a668bd8fa3b0d8b5f457e3"}

def pt(x,y,z):
    return (round((x-635)/16,4), round((1680-y)/16,4), round(z/16,4))

def group(name, parent, x,y,z):
    r.group(name,pt(x,y,z),parent)
    return name

def box(b,x,y,z,w,h,d,c,a=0,name="plate",tilt=0):
    center=pt(x,y,z)
    size=[round(t/16,4) for t in (w,h,d)]
    start=[round(t-u/2,4) for t,u in zip(center,size)]
    r.box(b,f"{name}_{len(r.elements):04}",start,size,c,
          rotation=[tilt,0,round(a,3)],pivot=center)

def stroke(b,x,y,X,Y,z,w,d,c,name="ridge"):
    box(b,(x+X)/2,(y+Y)/2,z,math.hypot(X-x,Y-y)+1,w,d,c,
        math.degrees(math.atan2(y-Y,X-x)),name)

def path(b,z,d,c,points,name="flare"):
    for (x,y,w),(X,Y,W) in zip(points,points[1:]):
        n=max(1,math.ceil(abs(w-W)/8))
        for i in range(n):
            u,v=i/n,(i+1)/n
            stroke(b,x+(X-x)*u,y+(Y-y)*u,x+(X-x)*v,y+(Y-y)*v,
                   z,(w*(1-(u+v)/2)+W*(u+v)/2),d,c,name)

def oval(b,x,y,z,w,h,d,c,a=0):
    # Octagonal cross section, with a narrower face and back.
    box(b,x,y,z,w,h,d*.66,c,a)
    box(b,x,y,z,w*.79,h*.96,d,c,a)

root=group("root",None,635,1680,0)
hips=group("hips",root,635,1190,0)
ch=group("cuirass",hips,635,1170,0)
head=group("helm",ch,635,896,52)
mantle=group("mantle",ch,635,922,-70)
oval(hips,635,1197,0,231,115,156,ink)
oval(ch,635,1088,0,219,203,155,void)
oval(ch,635,980,0,294,144,182,iron)
oval(ch,635,902,17,95,98,94,tin)
# Helm, pierced faceplate and sickle-shaped gorget.
oval(head,635,837,60,78,92,89,ink)
for i,w in enumerate([42,61,72,79,83,78,70,62,54,46,36,25,14]):
    box(head,635,793+i*8,88+i*1.7,w,9,44,bone if i<9 else silver,0,"visor")
for i in range(5):
    for j in range(3-i%2):
        box(head,635+(j-1+i%2*.5)*13,823+i*9,122,4,6,13,ink,40,"piercing")
path(head,117,12,milk,[(635,817,16),(635,794,10),(635,775,1)])
for s in [-1,1]:
    def line(b,z,d,c,*ps):
        path(b,z,d,c,[(635+s*x,y,w) for x,y,w in ps])
    line(head,97,28,bone,(24,815,20),(39,790,13),(45,764,1))
    line(head,111,21,milk,(5,810,9),(11,791,15),(7,769,1))
    line(head,124,15,bone,(3,882,9),(13,867,7),(27,855,1))
    line(head,99,36,silver,(30,845,22),(38,821,15),(32,786,1))
    line(head,116,14,milk,(4,820,8),(20,806,16),(21,784,1))
    line(head,129,16,ink,(14,840,5),(37,825,8))
    line(head,138,3,light,(20,836,3),(34,828,3))
    line(head,113,10,milk,(39,845,12),(30,867,11),(9,894,2))
    line(head,124,7,ink,(6,879,4),(24,855,5))
    line(ch,81,52,ink,(10,885,28),(35,945,31),(64,936,32),(78,895,24),(45,805,1))
    line(ch,111,24,bone,(13,890,15),(35,937,21),(60,939,19),(72,907,17),(45,805,1))
    line(ch,125,7,milk,(61,934,7),(69,905,6),(47,816,1))
    line(ch,80,31,silver,(0,973,28),(31,923,31),(25,892,9))
    line(ch,111,13,iron,(0,976,7),(21,946,9),(20,916,4))
    line(ch,118,12,milk,(0,983,11),(24,957,8),(35,947,2))
    # High collar, beast heads and interlocking rib armor.
    x=lambda dx:635+s*dx
    for i in range(3):
        line(ch,94+i*9,14,[tin,bone,silver][i],(9,1009-i*11,12),(86,935-i*10,14))
    oval(ch,x(104),984,73,92,70,85,silver,-s*15)
    line(ch,117,12,bone,(64,994,18),(104,1014,18),(139,986,14),(148,963,2))
    box(ch,x(105),994,124,18,18,10,ink,45)
    box(ch,x(105),994,130,9,9,4,gold,45)
    for i in range(4):
        y=1031+i*41
        line(ch,84-i,44,ink,(5,y+10,45),(67,y+39,47),(123-i*4,y+2,32),(135-i*4,y-33,1))
        line(ch,109-i,20,[bone,silver,bone,silver][i],(10,y+9,36),(69,y+32,40),(119-i*4,y+1,23),(133-i*4,y-33,1))
        line(ch,120-i,6,milk,(21,y+1,6),(72,y+18,6),(114-i*4,y,4))
    line(ch,111,39,bone,(86,1108,36),(126,1092,31),(152,1041,2))
    line(ch,112,36,bone,(69,1160,47),(128,1153,23),(165,1114,1))
    line(ch,121,35,iron,(0,1165,14),(40,1215,14),(76,1230,3))
    line(ch,140,9,milk,(0,1159,8),(43,1213,8),(78,1228,1))
    # Scapular plates visible through the opening in the cloak.
    for k in range(5):
        line(ch,-86,22,tin,(4,952+k*42,26),(86,923+k*41,31),(125,938+k*39,6))
for y,w in [(1040,75),(1120,55)]:
    for i,c in enumerate([ink,bone,iron,milk]):
        box(ch,635,y,124+i*6,w*(1-i*.24),w*(1-i*.24),12,c,45,"lozenge")
    box(ch,635,y,150,7,23,9,gold,0,"inlay")
stroke(ch,594,1095,682,1030,149,13,15,bone)
stroke(ch,596,1091,675,1031,158,3,5,milk)

# Shoulder shells and gauntlets. The two arms hang at different depths.
for s in (-1,1):
    left=s<0
    side="sword" if left else "free"
    X,Y,Z=(450,1260,212) if left else (984,1150,26)
    E,F,G=(435,1060,85) if left else (882,1023,-12)
    A=635+s*171
    arm=group(side+"_arm",ch,A,934,0)
    fore=group(side+"_bracer",arm,E,F,G)
    hand=group(side+"_hand",fore,X,Y,Z)
    shoulder=group(side+"_pauldron",arm,A,923,0)
    oval(arm,(A+E)/2,(950+F)/2,G*.45,97,F-890,128,void,s*24)
    for j in range(3):
        t=.3+j*.3
        oval(arm,A+(E-A)*t,944+(F-944)*t,G*t,115-j*9,52,131-j*8,[silver,iron,tin][j],s*(13 if left else 40))
    oval(shoulder,A,922,0,146,107,162,iron)
    for i,c in enumerate([ink,silver,bone]):
        oval(shoulder,A,931-i*16,20+i*11,161-i*19,70,154-i*7,c,-s*11)
    for i in range(4):
        u=A+s*(i-1.5)*28
        path(shoulder,112,18,milk,[(u-12*s,893,14),(u+2*s,929,17),(u+21*s,949,1)])
    for j in range(5):
        u=96+j*28
        length=[65,57,67,91,71][j]*(1.32 if left else 1.08)
        t=874+j*10
        line(shoulder,7-j*10,47,ink,(u,t+25,48),(u+21,t-18,32),(u+29+j*9,t-length,1))
        line(shoulder,30-j*10,26,bone,(u,t+14,38),(u+20,t-19,25),(u+29+j*9,t-length,1))
    for i in range(3):
        v=105+i*33
        line(shoulder,126+i,10,[tin,silver,bone][i],(v,894,12),(v+8,926,17),(v+51,956,3))
    line(shoulder,138,14,iron,(88,898,12),(118,938,13),(169,959,8),(211,950,1))
    line(shoulder,142,15,milk,(88,920,13),(113,953,14),(156,968,10),(212,950,1))
    for j in range(4):
        box(shoulder,A+(j-1.5)*21,893+j*3,111,8,8,43,gold,45,"stud")
    if left:
        line(shoulder,126,43,bone,(128,900,56),(170,880,49),(200,840,28),(214,786,1))
        line(shoulder,151,8,milk,(132,886,14),(163,864,12),(192,839,8),(214,786,1))
        line(shoulder,132,35,bone,(120,912,39),(137,864,26),(155,812,1))
        line(shoulder,120,14,ink,(119,907,29),(153,945,21),(201,930,2))
        line(shoulder,131,9,milk,(119,913,17),(158,952,16),(202,930,1))
    for j in range(3):
        t=.25+.29*j
        x,y= A+(E-A)*t,946+(F-946)*t
        box(arm,x,y,G*t+68,78,11,17,[tin,silver,bone][j],s*(13 if left else 40),"lamella")
    oval(fore,E,F,G,105,97,112,iron)
    for j in range(6):
        t=(j+.5)/6
        x,y,z=E+(X-E)*t,F+(Y-F)*t,G+(Z-G)*t
        angle=-5 if left else 37
        oval(fore,x,y,z,122-6*j,59 if left else 44,122-7*j,
             [iron,bone,bone,silver,bone,tin][j],angle)
        box(fore,x,y+13,z+53-3*j,91-5*j,8,11,iron,angle,"cuff")
        if j<3:
            path(fore,z,27,silver,[(x+s*42,y,38),(x+s*75,y-35,21),(x+s*78,y-76,1)])
    if left:
        box(fore,448,1145,189,76,152,62,tin,-4,"vambrace",-31)
        for i in [-1,0,1]:
            box(fore,448+i*25,1145,222,22,160,17,bone,-4+i*4,"flute",-31)
    for j in ([-1,1] if left else []):
        stroke(fore,E+j*35,F+25,X+j*25,Y-35,Z+14,8,18,iron)
    oval(hand,X,Y,Z,85,74,76,iron,-s*14)
    for j in range(4):
        x=X-33+j*22
        y=Y+12+(j-1.5)*(-10 if left else 5)
        digit=hand if left else group(f"claw_{j}",hand,x,y-18,Z+32)
        oval(digit,x,y,Z+40,21,49,46,bone if left else tin,-s*12)
        box(digit,x,y+20,Z+44,18,20,33,silver,12,"knuckle")
        path(digit,Z+59,14,ink,[(x,y+24,18),(x-6,y+40,13),(x-14,y+45,2)])
    box(hand,X-s*40,Y-11,Z+42,28,55,38,bone,s*41,"thumb")
    if not left:
        for w,c in [(27,ink),(22,gold),(17,void),(9,milk)]:
            box(hand,925,1141,85-w*.3,w,w,5,c,45,"seal")

# Braided lappets and asymmetric feather mantle, extending well behind the stance.
for s in [-1,1]:
    wing=group("train_"+("left" if s<0 else "right"),mantle,635+s*130,920,-70)
    r.groups[wing][0]["rotation"]=[13 if s>0 else 9,0,0]
    for i in range(10):
        u=15+i*22
        dx=u*(1.95 if s<0 else 2.18)
        tip=1585-(i%3)*54-i*i*1.35
        z=-151+(i%4)*11
        line(wing,z,38,[ink,void,ink,iron][i%4],(u*.74,918,70),(u*1.2,1090,94),
             (dx*.85,tip-142,90),(dx,tip-57,48),(dx-40,tip,1))
        line(wing,z-24,12,iron,(u*.71,937,10),(u*1.2,1090,11),(dx*.85,tip-142,8),(dx-29,tip-8,1))
        if i%2:
            line(wing,z+20,7,tin,(dx*.85,tip-143,6),(dx+9,tip-61,9),(dx-40,tip,1))
    for j in range(4):
        for i in range(6):
            u=66+i*34
            v=841+j*64+i*8
            L=(78+i*24)*(1 if s>0 else .52)
            z=-82+j*6-i*6
            line(wing,z,31,ink,(u,v+28,54),(u+L*.64,v+31+j*15,44),(u+L,v-8+j*44,1))
            line(wing,z+18,13,[silver,iron,tin,void][j],(u,v+21,35),(u+L*.52,v+25+j*15,24),(u+L,v-8+j*44,1))
    for j in range(3):
        u=39+j*43
        line(hips,94-j*28,34,void,(u,1192,67),(u+s*6,1317,70),(u+24,1430-j*53,1))
        line(hips,114-j*28,8,tin,(u,1210,9),(u+s*6,1317,9),(u+24,1430-j*53,1))

for s in [-1,1]:
    K,H,D=(483,1393,-56) if s<0 else (770,1346,109)
    B=635+s*211
    side="far" if s<0 else "near"
    thigh=group(side+"_leg",hips,635+s*81,1215,0)
    shin=group(side+"_greave",thigh,K,H,D)
    foot=group(side+"_foot",shin,B,1616,D)
    for j in range(4):
        t=j*.27
        oval(thigh,635+s*83*(1-t)+(K-635)*t,1211+(H-1211)*t,D*t,134-7*j,81,133,
             [iron,silver,tin,void][j],s*23)
    for i in range(6):
        t=i/6
        x=K+(B-K)*t
        y=H+(1612-H)*t
        oval(shin,x,y,D,116-5*i,70,121-4*i,[iron,void,tin,silver,tin,iron][i],s*14)
        box(shin,x,y+15,D+61-i*2,85-4*i,11,8,bone,s*14,"greave_band")
    for sign in [-1,1]:
        path(shin,D+65,17,silver,[(K+sign*44,H+34,20),(B+sign*36,1565,22),(B+sign*19,1613,4)])
        path(shin,D+77,11,iron,[(K+sign*32,H+29,13),(B+sign*21,1552,14),(B,1614,2)])
        path(shin,D+94,20,tin,[(K+sign*12,H+5,28),(K+sign*55,H-23,31),(K+sign*69,H-61,1)])
    stroke(shin,K,H,B,1612,D+65,27,23,bone)
    for j,c in enumerate([ink,silver,bone]):
        oval(shin,K,H-j*9,D+41+j*16,146-24*j,90,80-j*14,c,s*15)
    for j in [-1,0,1]:
        path(shin,D+106,20,milk,[(K+j*28,H-12,21),(K+j*32,H+29,22),(K+j*36,H+66,1)])
    oval(foot,B,1620,D+14,119,85,154,silver)
    box(foot,B+s*12,1666,D+50,142,28,202,ink,0,"sole")
    for j in range(4):
        oval(foot,B+s*(8+j*5),1623+j*7,D+38+j*30,134-j*6,58-j*7,53,[tin,iron,silver,bone][j])
    for j in range(3):
        box(foot,B+s*17,1621+13*j,D+110+22*j,121,10,16,iron,0,"sabatons")
    for j in [-1,0,1]:
        box(foot,B+24*s+j*37,1654,D+156,29,26,51,bone,0,"talon")

# Mantle brooch and segmented vertebral ridge.
box(mantle,635,1030,-208,14,314,34,iron,0,"mantle_binding",10)
for i in range(10):
    box(mantle,635,887+i*32,-194-i*6,36-i*2,36-i*2,32,tin,45,"mantle_spine")
    box(mantle,635,887+i*32,-211-i*6,20-i,20-i,7,gold if i%3==0 else iron,45,"mantle_stud")
for s in (-1,1):
    line(mantle,-189,50,iron,(0,930,42),(89,978,34),(214,882,4))
    line(mantle,-219,12,silver,(0,930,10),(89,978,11),(214,882,1))
# Diagonal prop. Cross sections use a shallow central fuller and a bright cutting edge.
swivel=group("swivel","sword_hand",450,1260,211)
blade=group("starbrand",swivel,450,1260,211)
def local(u,v):
    return 450+.848*u-.53*v,1260+.53*u+.848*v
def slab(u,v,z,w,h,d,c):
    box(blade,*local(u,v),z,w,h,d,c,-32,"starbrand")
slab(-51,0,212,218,24,24,ink)
for j in range(13):
    slab(-154+j*16,0,212,15,34,31,iron if j%2 else tin)
slab(-160,0,212,18,49,44,gold)
slab(57,0,212,27,107,53,iron)
for s in (-1,1):
    path(blade,222,48,bone,[(*local(u,s*v),w) for u,v,w in [(62,0,40),(72,52,34),(43,85,22),(3,84,1)]])
    slab(61,s*46,246,28,28,28,gold)
sections=[(65,29),(124,65),(209,62),(252,48),(438,43),(623,29),(727,11),(764,0)]
for (u,h),(U,H) in zip(sections,sections[1:]):
    n=max(1,math.ceil(abs(h-H)/3))
    for j in range(n):
        t=(j+.5)/n
        mid=u+(U-u)*t
        w=(U-u)/n+.4
        half=h+(H-h)*t
        slab(mid,0,213,w,half*2,25,silver)
        slab(mid,-half*.21,214,w,half*1.48,28,bone)
        slab(mid,half*.82,214,w,half*.34,30,milk)
        slab(mid,-half*.78,215,w,half*.12,30,tin)
for (u,h),(U,H) in zip(sections,sections[1:]):
    for k,c in [(0.84,milk),(-.63,silver)]:
        stroke(blade,*local(u,h*k),*local(U,H*k),232,min(9,H*.4+1),6,c)
for a in [0,90]:
    box(blade,*local(206,0),230,35,6,11,iron,a-32,"star")
box(blade,*local(206,0),236,14,14,5,gold,13,"star")
for j in range(6):
    slab(100+j*12,-12+math.sin(j)*6,231,11,7,14,tin)

def loop(v):
    return [(i*20,[round(t*k,3) for t in v]) for i,k in enumerate([0,1,0,-1,0])]
r.clip("idle",80,{("cuirass","rotation"):loop([1,0,0]),("helm","rotation"):loop([-1.3,2,0]),
                  ("mantle","rotation"):loop([-2,0,0]),("free_bracer","rotation"):loop([0,0,2]),
                  ("starbrand","rotation"):loop([0,0,1.5])},True)
from motion import animate
animate(r)
assert len(r.elements)<4097 and len({e["uuid"] for e in r.elements})==len(r.elements)
print(len(r.elements),len(r.groups),r.cursor_y+r.row_height)
out = Path(sys.argv[1])
r.write(out)
recipe = out/"entities"/r.name/"texture-recipe.json"
recipe.write_text(recipe.read_text().replace("tools/travellers.py","producers/blockbench/entities/ash_regent/author.py"))
