# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve saved Chisel page and metadata separately from alphabetized Forge selectors."""
import hashlib
import io
import json
import re
import zipfile
from PIL import Image

# Registration order is version-specific. Empty slots pad the second page.
VERSION = '64c62f20a89939db2c03d47737c7bd371d8bd8c10ae42e2e8c63432ae89db2c7'
COMMON = ('cracked bricks-soft bricks-cracked bricks-triple bricks-encased braid array '
          'tiles-large tiles-small chaotic-medium chaotic-small dent french-1 french-2 jellybean '
          'layers mosaic ornate panel road slanted zag circularct weaver').split()
PAGE = COMMON + ['bricks-chaotic','cuts'] + [None]*6
CARVED = 'bricks-solid bricks-small circular tiles-medium pillar twisted prism'.split()
ORDER = {k:COMMON+CARVED+['bricks-chaotic','cuts'] for k in ('andesite','diorite','granite','cobblestonemossy')}
ORDER.update({k:PAGE+CARVED+['raw'] for k in ('basalt','limestone','marble')})
ORDER.update(cobblestone=PAGE+CARVED+['emboss','indent','marker'],
             hardenedclay=PAGE+CARVED,
             stonebrick=PAGE+'bricks-small tiles-medium pillar twisted prism largeornate poison sunken doubleslab doubleslab-seamless'.split(),
             marblepillar='pillar default simple convex rough greekdecor greekgreek greekplain plaindecor plaingreek plainplain widedecor widegreek wideplain carved ornamental'.split(),
             factory='dots rust2 rust platex wireframewhite wireframe hazard hazardorange circuit metalbox goldplate goldplating grinder plating rustplates column frameblue iceiceice tilemosaic vent wireframeblue'.split(),
             technical='scaffold cautiontape industrialrelic pipeslarge fanfast pipessmall fanstill vent ventglowing insulationv2 spinningstuffanim cables rustyboltedplates grate malfunctionfan graterusty scaffoldtransparent fanfasttransparent fanstilltransparent massivefan massivehexplating'.split(),
             technicalnew='weatheredgreenpanels weatheredorangepanels sturdy megacell exhaustplating makeshiftpanels engineering scaffoldlarge piping'.split())


def resolve(state):
    match = re.fullmatch(r'chisel:([a-z_]+)([12]?)@([0-9]|1[0-5])',state)
    if not match or match[1] not in ORDER:
        return None
    family = match[1]
    names = ORDER[family]
    first = int(match[2] or 0)*16
    if first >= len(names):
        return None
    # BlockCarvable clamps within its page. Never wrap into a different page.
    index = min(first+int(match[3]),len(names)-1)
    return (family,names[index]) if names[index] else None


def adapt(home, palette, assets, write):
    jar = home.parent/'jars/Chisel-MC1.12.2-1.0.2.45.jar'
    if not jar.is_file() or jar.is_symlink() or hashlib.sha256(jar.read_bytes()).hexdigest()!=VERSION:
        return
    with zipfile.ZipFile(jar) as z:
        def texture(token):
            if token in ('blocks/stone_slab_side','blocks/stone_slab_top'):
                return 'minecraft:block/'+('smooth_stone_slab_side' if token.endswith('side') else 'smooth_stone')
            name = 'assets/chisel/textures/'+token.removeprefix('chisel:').lower()+'.png'
            data = z.read(name)
            ref = 'source_'+hashlib.sha256(data).hexdigest()
            dst = assets/'textures/block'/(ref+'.png')
            dst.write_bytes(data)
            with Image.open(io.BytesIO(data)) as im:
                if im.height!=im.width:
                    meta=json.loads(z.read(name+'.mcmeta'))
                    write(dst.with_suffix('.png.mcmeta'),{'animation':meta['animation']})
            return 'forge_unification:block/'+ref

        for key, entry in palette.items():
            identity = resolve(next(iter(entry['placements'])))
            if not identity:
                continue
            family,selector = identity
            group = {'stonebrick':'stone','technicalnew':'technical/new'}.get(family,family)
            path = 'assets/chisel/blockstates/'+group+'.json'
            state = json.loads(z.read(path))['variants'][selector][0]
            tex = state['textures']
            if 'bot' in tex:
                model = json.loads(z.read('assets/chisel/models/block/mossy/mossy.json'))
                base = texture(tex['bot'])
                model['textures'] = dict(bot=base,particle=base,top=texture(model['textures']['top']))
            elif 'all' in tex:
                model = dict(parent='minecraft:block/cube_all',textures=dict(all=texture(tex['all'])))
            elif 'side' in tex and 'end' in tex:
                model = dict(parent='minecraft:block/cube_column',textures=dict(side=texture(tex['side']),end=texture(tex['end'])))
            else:
                raise ValueError((identity,tex))
            entry.update(chisel=selector,original=dict(blockstate=path,archiveSha256=VERSION,selector=selector))
            write(assets/'models/block'/(key.split(':')[1]+'.json'),model)
