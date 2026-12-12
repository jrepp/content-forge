"""Carve north-facing reliefs in half-unit steps. Generate fresh project inputs."""
from PIL import Image, ImageDraw
from pathlib import Path
import random, base64, uuid, json, sys, math

out = Path(sys.argv[1])
out.mkdir()
names = """ashlar cyclopean herringbone sunken_coffer reed_shaft lotus_base horn_capital stepped_cornice
chain fret running_wave teeth wing_left wing_right arch_left arch_right
death_mask ossuary weeper moth serpent scarab raven urn
eclipse lodestar watcher keyhole hourglass portal beacon world_tree""".split()
# shadow, basalt, slate, edge, limestone, bone, bronze, gold, verdigris, spectral glass
colors = '202128 303038 414048 525057 68656a b9aa90 815e47 be965f 476965 8acdb7'.split()
rng=random.Random(771)
atlas=Image.new('RGB',(128,128))
for i,c in enumerate(colors):
    rgb=bytes.fromhex(c)
    field=[[rng.randrange(-2,3) for _ in range(8)] for _ in range(8)]
    for y in range(32):
        for x in range(32):
            v=field[y//4][x//4]+round(2*math.sin(x*.21+y*.23))
            atlas.putpixel((32*(i%4)+x,32*(i//4)+y),tuple(max(0,min(255,k+v)) for k in rgb))
atlas.save(out/'strata.png')
def draw(n):
    im=Image.new('L',(32,32),1)
    pen=ImageDraw.Draw(im)
    def box(c,*p): pen.rectangle(p,c)
    def line(c,w,*p): pen.line(p,c,w)
    def poly(c,*p): pen.polygon(p,c)
    def disc(c,x,y,r): pen.ellipse((x-r,y-r,x+r,y+r),c)
    def mirror(): im.paste(im.crop((0,0,16,32)).transpose(Image.Transpose.FLIP_LEFT_RIGHT),(16,0))
    def bevel(x,y,a,b):
        box(2,x,y,a,b);box(3,x+1,y+1,a-1,b-1);line(4,1,x+1,b-2,x+1,y+1,a-2,y+1)
    if n==0:
        for y in range(0,32,8):
            for x in range(-(y%16),32,16): bevel(x,y,x+15,y+7)
    elif n==1:
        for p in [(0,0,19,12),(20,0,31,19),(0,13,10,31),(11,13,19,19),(11,20,31,31)]: bevel(*p)
    elif n==2:
        for y in range(-8,40,8):
            for x in (0,16):
                for k,w in [(2,7),(3,5),(4,1)]: line(k,w,x,y,x+7,y+7,x+15,y)
    elif n==3:
        for j,c in enumerate([3,3,3,2,2,2,2,2,1]): box(c,j,j,31-j,31-j)
        poly(6,16,9,22,16,16,22,9,16);disc(7,16,16,2)
    elif n==4:
        for x in [1,6,11]:
            for j,c in enumerate([2,3,4,3]): box(c,x+j,0,x+j,31)
        mirror()
    elif n in (5,6,7):
        for y,c in enumerate([3,3,2,6,6,2,3,3,3,2]): box(c,0,y,31,y)
        if n==7:
            for x in range(0,32,8): bevel(x,11,x+6,22)
            for y,c in enumerate([2,6,3,4,3,2]): box(c,0,24+y,31,24+y)
        else:
            for x in [2,8,14]:
                poly(4,x-4,11,x+4,11,x,25+x//3);line(6,1,x,13,x,20)
            if n==6: line(7,2,15,30,2,16,2,11,8,11,8,16,6,16)
            mirror()
            if n==5: im=im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    else:
        for j,c in enumerate([2,3,3,2,2,1]):
            if n<14: box(c,0,j,31,31-j)
            elif n>=16: box(c,j,j,31-j,31-j)
        if n==8:
            for x in (0,16,32):
                for c,r in [(6,9),(7,7),(1,5)]: poly(c,x-r,16,x,16-r,x+r,16,x,16+r)
        elif n==9:
            for x in (0,16): line(7,2,x,23,x+13,23,x+13,9,x+4,9,x+4,17,x+8,17,x+8,13)
        elif n==10:
            for x in (-16,0,16,32):
                line(8,3,x,22,x+12,10,x+17,10,x+17,15,x+15,15)
                line(9,1,x,20,x+11,9,x+15,9)
        elif n==11:
            for x in range(0,32,8):
                poly(5,x,6,x+6,6,x+3,18);poly(4,x+4,25,x+10,25,x+7,14)
        elif n in (12,13):
            for j in range(4): poly([5,4,6,7][j],2+j*5,7+4*j,31,7+4*j,31,11+4*j,9+j*5,11+4*j)
            disc(6,31,16,8);disc(9,31,16,4)
        elif n in (14,15):
            for r,c in [(32,3),(30,4),(29,2),(27,6),(26,3),(18,4),(16,6),(15,1)]: disc(c,31,31,r)
            for j in (3,9,15,21):
                a=j*math.pi/48
                line(1,1,31,31,31-round(29*math.cos(a)),31-round(29*math.sin(a)))
        elif n in (16,17,18):
            if n==17:
                for x in (10,21):
                    for y in (10,21):
                        disc(4,x,y,4);box(5,x-2,y+2,x+2,y+4)
                        for k in (-2,1):box(0,x+k,y-1,x+k+1,y)
            else:
                poly(3,6,24,6,14,12,6,16,6,16,25)
                poly(5 if n==16 else 4,8,12,12,8,16,8,16,24,12,24,12,19,8,17)
                poly(0,9,13,14,14,13,17,10,17);box(9,11,15,12,15)
                line(0,1,15,17,14,19);box(1,13,21,13,24)
                if n==18: line(8,1,11,16,11,23);line(7,1,6,18,6,11,12,6,15,6)
                mirror()
        elif n in (19,21):
            poly(6,15,15,6,8,7,16,11,17,8,23,13,21,15,17)
            disc(7,10,13,2);disc(1,10,13,1)
            line(7,1,12,7,15,11);box(8,14,11,15,23)
            if n==21: disc(8,15,16,5);disc(9,15,8,2);line(7,1,9,24,9,19,13,18)
            mirror()
        elif n==20:
            line(8,4,8,23,21,23,23,20,21,17,10,17,8,14,11,10,19,10)
            poly(7,16,7,21,7,25,12,16,12);box(0,19,9,20,9)
        elif n==22:
            poly(4,6,12,13,7,18,7,21,14,25,23,16,20,9,25,12,17,12,11)
            poly(2,13,16,18,13,23,21,16,19);box(9,14,9,15,9)
        elif n==23:
            poly(6,10,7,15,7,15,24,11,24,13,21,8,15,8,13,12,11)
            box(7,9,14,15,15);box(8,12,9,15,10);mirror()
        elif n==24:
            disc(7,15,15,9);disc(0,17,14,8);disc(9,21,10,1)
        elif n==25:
            for a in range(8):
                t=a*math.pi/4
                line(7,2,16,16,16+round(9*math.cos(t)),16+round(9*math.sin(t)))
            disc(8,16,16,5);disc(9,16,16,2)
        elif n==26:
            poly(5,6,16,13,10,19,10,25,16,18,21,13,21)
            disc(8,16,15,5);disc(9,16,15,3);box(0,15,12,16,18)
        elif n==27:
            disc(6,16,13,7);disc(0,16,13,4);poly(0,16,12,11,24,21,24)
        elif n==28:
            line(7,2,8,8,23,8,10,23,22,23,9,8);line(9,1,14,12,18,12,16,14,16,20)
        elif n==29:
            for x,c in [(7,4),(9,2),(11,7),(12,0)]:
                line(c,2,x,25,x,x+4,16,x-1)
            mirror()
        elif n==30:
            poly(8,8,17,17,6,16,14,21,10,23,17,17,22,13,21)
            poly(9,12,18,16,14,18,19,15,21);box(7,8,22,23,24)
        else:
            for y in (7,12,17): line(8,2,6,y,10,y+4,15,y+4)
            line(7,2,9,25,15,20,15,8);mirror()
        if n in (13,15): im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    return im

for n,name in enumerate(names):
    uid=lambda: str(uuid.uuid5(uuid.NAMESPACE_URL,'veilstone/'+name+'/'+str(len(elements))))
    elements=[]
    def cube(x,y,w,h,z,end,c):
        u,v=c%4*4,c//4*4
        faces={}
        for d in 'north south east west up down'.split():
            a,b,l,t=x,y,w,h
            if d in ('east','west'): a,l=z,end-z
            if d in ('up','down'): b,t=z,end-z
            faces[d]=dict(uv=[u+a/8,v+b/8,u+(a+l)/8,v+(b+t)/8],texture=0)
        elements.append({'uuid':uid(),'name':f'stratum_{c}_{len(elements)}','from':[(32-x-w)/2,(32-y-h)/2,z/2],'to':[(32-x)/2,(32-y)/2,end/2],'faces':faces,'box_uv':False})
    cube(0,0,32,32,6,32,3)
    im=draw(n)
    for y in range(32):
        for x in range(32):
            c=im.getpixel((x,y))
            if c==255: continue
            w=h=1
            while x+w<32 and im.getpixel((x+w,y))==c: w+=1
            while y+h<32 and all(im.getpixel((j,y+h))==c for j in range(x,x+w)): h+=1
            im.paste(255,(x,y,x+w,y+h))
            cube(x,y,w,h,[5,4,3,2,1,0,2,1,2,0][c],6,c)
            elements[-1]['faces']['south']=dict(texture=None,uv=[0,0,1,1])
    elements[0]['faces']['north']=dict(texture=None,uv=[0,0,1,1])
    model=dict(meta=dict(format_version='5.0',model_format='java_block',box_uv=False),name=name,resolution=dict(width=16,height=16),elements=elements,outliner=[e['uuid'] for e in elements],textures=[dict(uuid=uid(),id='0',name='strata.png',namespace='veilstone',folder='block',width=128,height=128,uv_width=16,uv_height=16,source='data:image/png;base64,'+base64.b64encode((out/'strata.png').read_bytes()).decode())])
    (out/(name+'.bbmodel')).write_text(json.dumps(model))
(out/'names.json').write_text(json.dumps(names,indent=2))
