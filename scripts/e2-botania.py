# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private Botania r1.10-364.4 blockstate, flower and idle-device translation."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image

COLORS = ('white','orange','magenta','light_blue','yellow','lime','pink','gray',
          'silver','cyan','purple','blue','brown','green','red','black')
PAVEMENT = ('white','black','blue','red','yellow','green')
SPECIAL = ('specialflower','endoflame','puredaisy')
IDLE = {'altar':'variant=default', 'pool':'variant=default',
        'runealtar':'normal', 'spreader':'variant=mana'}


def saved_flower(tag):
    """Only export the visual index. Unknown flowers retain Botania's base sprite."""
    name = str(tag.get('subTileName',''))
    if tag.get('id')=='botania:specialflower' and name in SPECIAL[1:]:
        return SPECIAL.index(name)


def hourglass(atlas):
    # Empty, upright ModelHourglass. The original 64x32 atlas is padded to 64x64.
    def section(width, height, low, u, v):
        start = (16-width)/2
        end = start+width
        faces = {}
        def face(side, x, y, w, h):
            faces[side] = dict(texture='#atlas',uv=[i/4 for i in (x,y,x+w,y+h)])
        face('up',u+width,v,width,width)
        face('down',u+2*width,v+width,width,-width)
        for i,side in enumerate(('east','north','west','south')):
            face(side,u+i*width,v+width,width,height)
        return {'from':[start,low,start],'to':[end,low+height,end],'faces':faces}
    return dict(textures=dict(particle=atlas,atlas=atlas), elements=[
        section(6,1,13.5,20,0), section(5,5,8.5,0,0), section(3,1,7.5,0,20),
        section(5,5,2.5,0,10), section(6,1,1.5,20,7)])


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        def read(file):
            if not re.fullmatch(r'[a-z0-9_/]+\.(png|json)',file):
                raise ValueError('Invalid Botania resource')
            info = archive.getinfo('assets/botania/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversize Botania resource')
            used.add(file)
            return archive.read(info)

        def data(stem):
            return json.loads(read(stem+'.json'))

        def texture(ref):
            if ref in ('minecraft:blocks/pumpkin_top','minecraft:blocks/pumpkin_side'):
                return ref.replace('blocks/','block/')
            if not ref.startswith('botania:'):
                raise ValueError('Unsupported Botania texture '+ref)
            raw = read('textures/'+ref.split(':')[1]+'.png')
            if ref=='botania:model/hourglass':
                image = Image.open(io.BytesIO(raw)).convert('RGBA')
                square = Image.new('RGBA',(64,64))
                square.paste(image,(0,0))
                buf = io.BytesIO()
                square.save(buf,format='PNG')
                raw = buf.getvalue()
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(raw)
            return 'forge_unification:block/'+name

        def cross(variant):
            return dict(parent='minecraft:block/cross',textures=dict(cross=texture(variant['textures']['cross'])))

        def convert(variant):
            model = data('models/block/'+variant['model'].removeprefix('botania:'))
            parent = model.get('parent','')
            if parent.startswith('botania:block/shapes/'):
                shape = data('models/'+parent.removeprefix('botania:'))
                model['elements'] = shape['elements']
                model['textures'] = {**shape.get('textures',{}),**model['textures']}
            slots = {**model.get('textures',{}),**variant.get('textures',{})}
            textures = {k:texture(slots[v[1:]] if v.startswith('#') else v) for k,v in slots.items()}
            if not model.get('elements'):
                if parent not in ('minecraft:block/cross','minecraft:block/orientable','minecraft:block/cube_all'):
                    raise ValueError('Unsupported Botania parent '+parent)
                # The target orientable parent resolves its underside through #bottom.
                if parent == 'minecraft:block/orientable':
                    textures.setdefault('bottom', textures['top'])
                return dict(parent=parent,textures=textures)
            for element in model['elements']:
                for face in element['faces'].values():
                    # Older runic altar and apothecary models omit the slot prefix.
                    slot = face['texture'].removeprefix('#')
                    if slot not in textures:
                        raise ValueError('Unknown Botania slot '+slot)
                    face['texture'] = '#'+slot
            return dict(elements=model['elements'],textures=textures)

        for key,entry in rows.items():
            source = entry.get('legacy','')
            if entry.get('original') or not source.startswith('botania:'):
                continue
            block = source.split(':')[1]
            meta = entry['variant']
            name = key.split(':')[1]
            used = set()
            state = dict(model='forge_unification:block/'+name)
            states = {'':state}
            if block in ('doubleflower1','doubleflower2') and meta in range(16):
                index = (8 if block=='doubleflower2' else 0)+(meta&7)
                half = 'upper' if meta&8 else 'lower'
                variant = 'df_variant='+COLORS[index]+',half='+half
                body = cross(data('blockstates/'+block)['variants'][variant][0])
            elif block=='specialflower' and meta==0:
                states = {}
                for i,stem in enumerate(SPECIAL):
                    variant = 'normal' if i else 'basemodel'
                    model = cross(data('blockstates/'+stem)['variants'][variant][0])
                    suffix = '_flower_'+str(i) if i else ''
                    states['flower='+str(i)] = dict(model=state['model']+suffix)
                    if i:
                        write(assets/'models/block'/(name+suffix+'.json'),model)
                    else:
                        body = model
                entry.update(botaniaFlower=True,family='plant')
                traits[key]['surface'] = 'botania_flower'
            elif block=='hourglass' and meta==0:
                body = hourglass(texture('botania:model/hourglass'))
            elif block=='opencrate' and meta==0:
                crate = data('blockstates/opencrate')
                body = convert({**crate['defaults'],**crate['variants']['variant']['open']})
            else:
                if block in ('flower','mushroom') and meta in range(16):
                    choice = 'color='+COLORS[meta]
                elif block=='felpumpkin' and meta in range(4):
                    choice = 'facing='+('south','west','north','east')[meta]
                elif block=='pavement' and meta in range(len(PAVEMENT)):
                    choice = 'color='+PAVEMENT[meta]
                elif block in IDLE and meta==0:
                    choice = IDLE[block]
                else:
                    continue
                variant = data('blockstates/'+block)['variants'][choice]
                body = convert(variant)
                if 'y' in variant:
                    state['y'] = variant['y']
                if block=='mushroom':
                    entry['light'] = traits[key]['light'] = 3
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants=states))
            entry.update(botania=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
