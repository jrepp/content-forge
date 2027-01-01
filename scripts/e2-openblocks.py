# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""OpenBlocks 1.8.1 private model adapter. No mod classes are loaded."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image, ImageChops

# OpenMods ColorMeta.rgb in vanilla block metadata order. Tile colors instead
# use the inverse enum ordinal, including white at ordinal 15.
DYES = (15790320, 15435844, 12801229, 6719955, 14602026, 4312372, 14188952, 4408131,
        11250603, 2651799, 8073150, 2437522, 5320730, 3887386, 11743532, 1973019)
FOUR = ('xp_yp', 'zn_yp', 'xn_yp', 'zp_yp')
SIX = ('xp_yn', 'xp_yp', 'xp_zn', 'xn_zp', 'zn_xn', 'zp_xp')


def saved_volume(tile):
    tank = tile.get('tank', {})
    amount = int(tank.get('Amount', 0))
    if not tank or set(tank) == {'Empty'}:
        return 0
    if str(tank.get('FluidName')) != 'xpjuice' or not 0 <= amount <= 16000 or tank.get('Tag'):
        return None
    return amount


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        def resource(name):
            info = archive.getinfo('assets/openblocks/'+name)
            if info.file_size > 1 << 20:
                raise ValueError('Oversized OpenBlocks resource')
            return archive.read(info)

        def texture(name, dye=None):
            if not re.fullmatch('[a-z0-9_]+', name):
                raise ValueError('Invalid OpenBlocks texture')
            source = 'textures/blocks/'+name+'.png'
            data = resource(source)
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 1024 or image.height % image.width:
                    raise ValueError('Invalid OpenBlocks image')
                if dye is not None:
                    rgb = DYES[dye]
                    tint = (rgb >> 16, rgb >> 8 & 255, rgb & 255, 255)
                    baked = ImageChops.multiply(image.convert('RGBA'), Image.new('RGBA', image.size, tint))
                    output = io.BytesIO()
                    baked.save(output, 'PNG')
                    data = output.getvalue()
                else:
                    image.verify()
            stem = 'source_'+hashlib.sha256(data).hexdigest()
            target = assets/'textures/block'/(stem+'.png')
            target.write_bytes(data)
            if 'assets/openblocks/'+source+'.mcmeta' in archive.namelist():
                target.with_suffix('.png.mcmeta').write_bytes(resource(source+'.mcmeta'))
            return 'forge_unification:block/'+stem

        def part(name):
            body = json.loads(resource('models/block/'+name+'.json'))
            textures = {key:texture(value.removeprefix('openblocks:blocks/'))
                        for key,value in body.get('textures', {}).items()}
            if textures:
                textures.setdefault('particle', next(iter(textures.values())))
            return dict(textures=textures, elements=body['elements'])

        for key, entry in rows.items():
            source = entry['legacy'].removeprefix('openblocks:')
            meta = entry['variant']
            if source not in ('tank','elevator','elevator_rotating','target','xp_shower','sprinkler',
                              'auto_anvil','trophy','projector','block_placer','canvas'):
                continue
            blockstate = 'blockstates/'+source+'.json'
            state = json.loads(resource(blockstate))
            orientations = state.get('variants', {}).get('orientation', {})
            name = key.split(':')[1]
            model = 'forge_unification:block/'+name
            geometry = 'cube'
            surface = 'glass'
            light = 0
            properties = {}
            rotation = {}
            if source == 'tank':
                surface = 'open_tank'
                body = part('tank_frame')
                fluid = texture('xp_juice_still')
                variants = {'level=0':{'model':model}}
                for level in range(1,17):
                    volume = part('tank_fluid_'+str(level))
                    for element in volume['elements']:
                        for face in element['faces'].values():
                            face.pop('tintindex', None)
                    suffix = '_xp_'+str(level)
                    write(assets/'models/block'/(name+suffix+'.json'),
                          dict(textures=dict(body['textures'], fluid=fluid),
                               elements=body['elements']+volume['elements']))
                    variants['level='+str(level)] = dict(model=model+suffix)
            elif source in ('elevator','elevator_rotating'):
                rotating = source == 'elevator_rotating'
                surface = 'elevator'
                # Color is held on the rotating tile. Only the white default is
                # displayed until per-tile tinting is supported.
                color = 0 if rotating else meta
                side = texture('elevator', color)
                top = texture('elevator_rot', color) if rotating else side
                body = dict(parent='minecraft:block/cube_bottom_top', textures=dict(side=side, top=top, bottom=side))
                properties['dye'] = color
                if rotating:
                    rotation = orientations[FOUR[meta & 3]]
                    properties['turn'] = rotation['y']//90
            elif source == 'block_placer':
                body = dict(parent='minecraft:block/cube_bottom_top',
                            textures={k:texture(v.split('/')[-1]) for k,v in state['defaults']['textures'].items()})
                rotation = orientations[SIX[meta % 6]]
            elif source == 'canvas':
                body = dict(parent='minecraft:block/cube_all', textures={'all':texture('canvas')})
            elif source == 'projector':
                body = part('projector_spinner')
                body['textures'].update(top='minecraft:block/smooth_stone', side='minecraft:block/smooth_stone_slab_side')
                body['elements'].append({'from':[0,0,0], 'to':[16,8,16], 'faces':{
                    side:dict(texture='#top' if side in ('up','down') else '#side')
                    for side in ('up','down','north','south','east','west')}})
            else:
                if source == 'target':
                    body = part('target_active' if meta & 8 else 'target_inactive')
                elif source == 'sprinkler':
                    body = part('sprinkler_static')
                    spinner = part('sprinkler_moving')
                    for element in spinner['elements']:
                        for edge in ('from','to'):
                            element[edge][1] -= 5
                        for face in element['faces'].values():
                            face['texture'] = '#spinner'+face['texture'][1:]
                    body['elements'].extend(spinner['elements'])
                    body['textures'].update({'spinner'+k:v for k,v in spinner['textures'].items()})
                else:
                    body = part('trophy_base' if source == 'trophy' else source)
                if orientations:
                    orientation = FOUR[meta & 3] if len(orientations) == 4 else ('zn_yp','xp_yp')[meta & 1]
                    rotation = orientations[orientation]
            if source != 'tank':
                variants = {'':dict(model=model, **rotation)}
            write(assets/'models/block'/(name+'.json'), body)
            write(assets/'blockstates'/(name+'.json'), dict(variants=variants))
            entry.update(openblocks=source, shape=geometry, family=surface, light=light,
                         original=dict(archiveSha256=spec['sha256'], blockstate='assets/openblocks/'+blockstate))
            traits[key] = dict(surface=surface, shape=geometry, light=light, **properties)
