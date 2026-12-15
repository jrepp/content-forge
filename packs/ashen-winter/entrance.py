"""Perspective study from the entrance, using the final NBT and studio lighting."""
import nbtlib
from PIL import Image, ImageDraw
from generate import ROOT, COLORS

arena = nbtlib.load(ROOT/"generated/winter_arena.nbt")
palette = [str(row["Name"]) for row in arena["palette"]]
cells = {tuple(map(int, row["pos"])): palette[int(row["state"])] for row in arena["blocks"]}
lights = [p for p, name in cells.items() if name.endswith("soul_lantern")]
camera = (24.5, 5.1, 33.8)
out = Image.new("RGB",(1600,900),(9,16,32))
draw = ImageDraw.Draw(out)


def project(x,y,z):
    d = camera[2]-z
    return (round(800+790*(x-camera[0])/d), round(566-790*(y-camera[1])/d))


def distance(p):
    return sum((u+.5-c)**2 for u,c in zip(p,camera))


for p in sorted(cells,key=distance,reverse=True):
    x,y,z = p
    if z >= 32:
        continue
    material = cells[p]
    base = COLORS[material]
    light = sum(1.45/(3+(x-a)**2+(y-b)**2+(z-c)**2) for a,b,c in lights)
    ambient = (.68+.16*(y/18))*(.98+.04*((x*23+y*11+z*37)%5)/5)
    for axis in range(3):
        sign = 1 if camera[axis] > p[axis]+1 else -1
        neighbor=list(p)
        neighbor[axis]+=sign
        if tuple(neighbor) in cells or p[axis]<=camera[axis]<=p[axis]+1:
            continue
        shade = [.71,1 if sign>0 else .44,.88][axis]
        if material.endswith('soul_lantern'):
            fill = (160,255,255)
        else:
            fill = tuple(min(255,round(v * (ambient*shade*t + light*l) + light*f + 3))
                         for v,t,l,f in zip(base,(.88,1,1.15),(.14,.44,.58),(1,11,19)))
        corners=[]
        for a,b in ((0,0),(1,0),(1,1),(0,1)):
            q=list(p)
            q[axis]+=int(sign>0)
            q[(axis+1)%3]+=a
            q[(axis+2)%3]+=b
            corners.append(project(*q))
        draw.polygon(corners,fill,outline=tuple(int(v*.82) for v in fill))
out.save(ROOT/"generated/entrance.png")
