# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private AE2 rv6 cable bus visuals. The center part is slot 6, independent of mounted devices."""
import hashlib
import zipfile

# PartType damage bases plus AEColor (blue 11, transparent 16). Only observed combinations.
WIRES = {16:'glass', 36:'covered', 56:'smart', 76:'dense_smart', 516:'dense_covered',
         11:'blue_glass', 31:'blue_covered'}
SIDES = ('down', 'up', 'north', 'south', 'west', 'east')


def wire(tile):
    part = tile.get('def:6', {})
    if part.get('id') != 'appliedenergistics2:part' or int(part.get('Damage', -1)) not in WIRES:
        raise ValueError('Unsupported AE2 cable center part')
    return WIRES[int(part['Damage'])]


def elements(kind, mask):
    # Keep the core visible on open ends. Arms reach the shared block plane.
    width = 5 if kind.startswith('dense_') else 2 if kind == 'glass' else 3
    def box(lo, hi, mat, excluded=()):
        return {'from':lo, 'to':hi, 'faces':{
            side:dict(texture='#'+mat) for side in SIDES if side not in excluded}}
    parts = [box([8-width]*3, [8+width]*3, 'core')]
    for side, axis in enumerate((1,1,2,2,0,0)):
        if mask & (1 << side):
            lo, hi = [8-width]*3, [8+width]*3
            lo[axis], hi[axis] = (8+width,16) if side%2 else (0,8-width)
            parts.append(box(lo, hi, 'arm', [SIDES[side ^ 1]]))
    return parts


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        def texture(style, color):
            raw = archive.read(f'assets/appliedenergistics2/textures/parts/cable/{style}/{color}.png')
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(raw)
            return 'forge_unification:block/'+name

        for key, entry in rows.items():
            if entry.get('legacy') != 'appliedenergistics2:cable_bus':
                continue
            name = key.split(':')[1]
            variants = {}
            for style in WIRES.values():
                color = 'blue' if style.startswith('blue_') else 'transparent'
                kind = style.removeprefix('blue_')
                # Smart and covered cables share a core. Dense cables have a separate profile.
                core = 'dense_smart' if kind.startswith('dense_') else 'covered' if kind == 'smart' else kind
                center = texture('core/'+core, color)
                textures = dict(core=center, arm=texture(kind,color), particle=center)
                for mask in range(64):
                    suffix = '' if not mask and style=='glass' else f'_{style}_{mask}'
                    model = name+suffix
                    write(assets/'models/block'/(model+'.json'),
                          dict(elements=elements(kind,mask), textures=textures))
                    variants[f'wire={style},links={mask}'] = dict(model='forge_unification:block/'+model)
            write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
            traits[key]['surface'] = 'ae2_cable'
            entry.update(ae2=True, original=dict(archiveSha256=spec['sha256']))
