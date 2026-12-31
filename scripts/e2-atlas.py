# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private offline overview of generated Overworld chunks. No save writes."""
import base64
import io
import json
import os
import runpy
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

anvil = runpy.run_path(str(Path(__file__).with_name('e2-save-demand.py')))
anvil['FIELDS'].update({b'HeightMap',b'Biomes',b'xPos',b'zPos'})


def region(path):
    _,rx,rz,_ = path.name.split('.')
    rx,rz = int(rx),int(rz)
    height = np.zeros((256,256),dtype=int)
    biome = np.zeros_like(height)
    valid = np.zeros_like(height,dtype=bool)
    count = 0
    with path.open('rb') as stream:
        for i,offset in enumerate(np.frombuffer(stream.read(4096),dtype='>u4')):
            if not offset:
                continue
            data = anvil['chunk'](stream,int(offset))
            x,z = i%32,i//32
            if data[b'xPos']!=rx*32+x or data[b'zPos']!=rz*32+z:
                raise ValueError('Chunk location mismatch')
            dst = np.s_[z*8:z*8+8,x*8:x*8+8]
            height[dst] = np.frombuffer(data[b'HeightMap'],dtype='>i4').reshape(16,16)[::2,::2]
            biome[dst] = np.frombuffer(data[b'Biomes'],dtype='u1').reshape(16,16)[::2,::2]
            valid[dst] = True
            count += 1
    if not count:
        return None
    # Biome palette with relief shading. Missing neighbors never cast a shadow.
    colors = np.full((256,3),[107,148,98])
    for keys,rgb in [([0,7,10,11,24],[54,111,149]),([2,16,17,26,35,36],[203,180,119]),
                     ([4,5,18,19,21,22,23,27,28,29,32,33,34],[57,113,85]),
                     ([6],[71,109,94]),([12,13,30,31],[204,224,225]),
                     ([3,20,25],[139,143,132]),([37,38,39],[178,110,74])]:
        colors[keys] = rgb
    relief = np.zeros_like(height)
    relief[1:] = np.where(valid[:-1],height[1:]-height[:-1],0)
    shade = np.clip(relief*4,-40,40)+np.clip((height-70)//2,-8,25)
    rgb = np.clip(colors[biome]+shade[:,:,None],0,255)
    pixels = np.dstack([rgb,valid*255]).astype(np.uint8)
    pixels[~valid] = 0
    out = io.BytesIO()
    Image.fromarray(pixels).save(out,format='PNG')
    return rx,rz,count,base64.b64encode(out.getvalue()).decode()


if __name__=='__main__':
    root = Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    if root.is_relative_to(Path(__file__).resolve().parents[1]) or root.stat().st_mode & 0o077:
        raise ValueError('Expected private external workspace')
    os.umask(0o077)
    paths = sorted((root/'source/world/region').glob('r.*.mca'))
    if not paths:
        raise ValueError('Missing Overworld')
    with ProcessPoolExecutor(6) as pool:
        tiles = [t for t in pool.map(region,paths) if t]
    (root/'atlas.json').write_text(json.dumps(tiles))
    print(len(tiles),sum(t[2] for t in tiles))
