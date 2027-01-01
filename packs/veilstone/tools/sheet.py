"""Orthographic studio proof from exported north faces with depth shading."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont
import numpy as np

root=Path('src/main/resources')
assets=root/'assets/veilstone'
# The proof uses the original 32-step relief grid. Sample each runtime
# texel on that grid so half-unit faces still receive a complete patch.
atlas=Image.open(assets/'textures/block/strata.png').convert('RGB').resize((128,128), Image.Resampling.NEAREST)
canvas=Image.new('RGB',(1224,820),'#11121a')
pen=ImageDraw.Draw(canvas)
font='/System/Library/Fonts/Menlo.ttc'
def title(x,y,label,size,color):
    pen.text((x,y),label,font=ImageFont.truetype(font,size),fill=color)
title(32,21,'V E I L S T O N E',32,'#e3c59a')
title(740,35,'CRYPT   /   32 CARVED BRICKS    •    NORTH',17,'#7bb8af')
for i,n in enumerate(json.loads((root/'veilstone.json').read_text())):
    m=json.loads((assets/'models/block'/(n+'.json')).read_text())
    tile=Image.new('RGB',(32,32))
    z=np.zeros((32,32))
    for e in m['elements'][1:]:
        x,y=32-int(e['to'][0]*2),32-int(e['to'][1]*2)
        patch=atlas.crop(tuple(round(a*8) for a in e['faces']['north']['uv']))
        tile.paste(patch,(x,y))
        z[y:y+patch.height,x:x+patch.width]=e['from'][2]
    light=np.clip(1.08-z*.09+(np.roll(z,1,0)-z)*.21+(np.roll(z,1,1)-z)*.10,.48,1.36)
    tile=Image.fromarray(np.clip(np.array(tile)*light[:,:,None],0,255).astype('uint8'))
    x,y=32+i%8*147,90+i//8*179
    canvas.paste(tile.resize((128,128),Image.Resampling.NEAREST),(x,y))
    title(x,y+138,n.replace('_',' ').upper(),13,'#bdb7ac')
canvas.save('veilstone.png')
