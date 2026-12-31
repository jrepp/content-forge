# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private door surfaces. Use the two stored halves as one native door at chunk load."""
import hashlib
import io
import zipfile
from PIL import Image

PAIRED = {'shoji_door':'shoji_door', 'iron_sliding_door':'sliding_door_iron',
          'wood_sliding_door':'sliding_door_wood', 'curtain_blue':'curtains/curtain_blue'}
SINGLE = {'factory_door':'door_factory','verticalhatch':'vertical_hatch','saloon':'saloon_door',
          'forcefielddoor':'forcefield/forcefield00','hitechdoor':'hitechdoor'}


def panel(texture, plane):
    lo, hi = {'bottom':([0,0,0],[16,3,16]),'top':([0,13,0],[16,16,16]),
              'vertical':([0,0,13],[16,16,16]),'door':([0,0,0],[3,16,16]),
              'left':([0,0,0],[3,16,3]),'right':([0,0,13],[3,16,16])}[plane]
    faces = {}
    for face in ('east','south','west','north','up','down'):
        axes = (2,1) if face in ('east','west') else (0,2) if face in ('up','down') else (0,1)
        faces[face] = dict(texture='#all',uv=[0,0,*(hi[i]-lo[i] for i in axes)])
    return dict(textures=dict(all=texture,particle=texture),
                elements=[{'from':lo,'to':hi,'faces':faces}])


def adapt(home, palette, traits, assets, write):
    for ns, pattern in [('forestry','forestry_*.jar'),('malisisdoors','malisisdoors-*.jar')]:
        paths = list((home.parent/'jars').glob(pattern))
        if not paths:
            continue
        path, = paths
        if path.is_symlink() or not path.is_file():
            raise ValueError('Invalid door archive')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        with zipfile.ZipFile(path) as archive:
            def texture(stem):
                info = archive.getinfo(f'assets/{ns}/textures/blocks/{stem}.png')
                if info.file_size > 1024*1024:
                    raise ValueError('Oversized door texture')
                data = archive.read(info)
                with Image.open(io.BytesIO(data)) as image:
                    if image.format != 'PNG' or image.width != image.height or image.width > 512:
                        raise ValueError('Invalid door texture '+stem)
                    image.verify()
                name = 'source_'+hashlib.sha256(data).hexdigest()
                (assets/'textures/block'/(name+'.png')).write_bytes(data)
                return 'forge_unification:block/'+name

            for key, entry in palette.items():
                legacy = entry.get('legacy','')
                if not legacy.startswith(ns+':'):
                    continue
                block = legacy.split(':')[1]
                hatch = block in ('trapdoor_birch','trapdoor_acacia','sliding_trapdoor')
                anchor = block in ('hitechdoor','forcefielddoor') or block.startswith('big_door_')
                if ns == 'forestry' and block.startswith('doors.'):
                    stem = 'doors/'+block.split('.')[1]
                elif ns == 'malisisdoors' and (hatch or anchor or block in PAIRED or block in SINGLE):
                    stem = PAIRED.get(block,SINGLE.get(block,block))
                else:
                    continue
                meta = entry['variant']
                if hatch or anchor or block in SINGLE:
                    lower = upper = texture(stem)
                else:
                    lower, upper = texture(stem+'_lower'), texture(stem+'_upper')
                kind = 'hatch' if hatch else 'upper_marker' if meta & 8 else 'door'
                if kind == 'door' and (block in PAIRED or block in ('forcefielddoor','hitechdoor')):
                    kind = 'sliding'
                entry.update(door=kind,family='joinery',shape='cube',light=0,
                             original=dict(archiveSha256=digest,texture=stem))
                traits[key].update(surface='hatch' if hatch else 'door',door=legacy,meta=meta,
                                   anchor=anchor,shape='cube',light=0)
                name = key.split(':')[1]
                ref = 'forge_unification:block/'+name
                variants = {}
                def model(suffix, material, plane):
                    write(assets/'models/block'/(name+suffix+'.json'),panel(material,plane))
                if hatch:
                    for suffix, plane in [('', 'bottom'),('_top','top'),('_vertical','vertical')]:
                        model(suffix,lower,plane)
                    for turn, facing in enumerate(('north','east','south','west')):
                        variants[f'facing={facing},open=true'] = dict(model=ref+'_vertical',y=90*turn)
                        for half in ('top','bottom'):
                            variants[f'facing={facing},open=false,half={half}'] = dict(
                                model=ref+('_top' if half=='top' else ''),y=90*turn)
                elif kind == 'upper_marker':
                    model('',upper,'door')
                    variants[''] = dict(model=ref)
                else:
                    model('',lower,'door')
                    model('_upper',upper,'door')
                    for half, suffix in [('lower',''),('upper','_upper')]:
                        if kind == 'sliding':
                            for hinge in ('left','right'):
                                model(suffix+'_'+hinge,lower if half=='lower' else upper,hinge)
                        for turn, facing in enumerate(('east','south','west','north')):
                            base = f'facing={facing},half={half},open='
                            variants[base+'false'] = dict(model=ref+suffix,y=90*turn)
                            for hinge, offset in [('left',1),('right',-1)]:
                                slide = kind == 'sliding'
                                variants[base+'true,hinge='+hinge] = dict(
                                    model=ref+suffix+('_'+hinge if slide else ''),
                                    y=90*(turn if slide else (turn+offset)%4))
                write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
