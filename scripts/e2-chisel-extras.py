# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Chisel's extra indexed families and private Unlimited Chisel Works materials."""
from contextlib import ExitStack
import hashlib
import io
import json
from pathlib import Path
import re
import runpy
import zipfile

from PIL import Image


INDEX = runpy.run_path(str(Path(__file__).with_name('e2-chisel.py')))
COMMON, PAGE, CARVED = (INDEX[k] for k in ('COMMON','PAGE','CARVED'))
GLASS = ('terrain-glassbubble chinese japanese terrain-glassdungeon terrain-glasslight '
         'terrain-glassnoborder terrain-glass-ornatesteel terrain-glass-screen terrain-glassshale '
         'terrain-glass-steelframe terrain-glassstone terrain-glassstreak terrain-glass-thickgrid '
         'terrain-glass-thingrid a1-glasswindow-ironfencemodern chrono chinese2 japanese2').split()
PLANKS = ('clean short fancy panel-nails double crate crate-fancy large vertical vertical-uneven '
          'parquet blinds crateex chaotic-hor chaotic').split()
BOOKS = 'rainbow necromancer-novice necromancer redtomes abandoned hoarder brim historician cans papers'.split()
# Feature registration order, independent of creative tab sort keys.
ORDER = {
    'glass': GLASS, 'glasspane': GLASS,
    'ironpane': 'borderless borderless-topper barbedwire cage thickgrid thingrid ornatesteel bars spikes classic classicnew fence modern'.split(),
    'energizedvoidstone': 'raw quarters smooth skulls rune metalborder eye bevel'.split(),
    'glowstone': COMMON[:21]+CARVED+'bismuth tiles-large-bismuth tiles-medium-bismuth neon neon-panel'.split(),
    'netherbrick': ['a1-netherbrick-'+s for s in ('brinstar classicspatter guts gutsdark gutssmall lavabrinstar '
        'lavabrown lavaobsidian lavastonedark meat meatred meatredsmall meatsmall red redsmall').split()],
    'netherrack': ['a1-netherrack-'+s for s in ('bloodgravel bloodrock bloodrockgrey brinstar brinstarshale '
        'classic classicspatter guts gutsdark meat meatred meatrock red wells').split()],
    'paper': 'box throughmiddle cross sixsections vertical horizontal floral plain door'.split(),
    'dirt': ('bricks netherbricks bricks3 cobble reinforcedcobbledirt reinforceddirt happy bricks2 '
             'bricks+dirt2 hor vert layers vertical chunky horizontal plate').split(),
    'quartz': COMMON+'bricks-solid bricks-small circular tiles-medium pillar prism bricks-chaotic cuts'.split(),
    'bricks': PAGE+'bricks-solid circular tiles-medium pillar twisted prism'.split(),
    'futura': 'screenmetallic screencyan controller wavy controllerpurple uberwavy'.split(),
    'lavastone': COMMON+CARVED+['bricks-chaotic','cuts'],
    'blockcobalt': 'caution crate thermal machine badgreggy bolted scaffold'.split(),
    'prismarine': PAGE+CARVED[:-1],
    **{'planks-'+k:PLANKS for k in ('oak','spruce','dark-oak','birch')},
    **{'bookshelf_'+k:BOOKS for k in ('oak','darkoak')},
}
GROUP = {'energizedvoidstone':'voidstone/animated','blockcobalt':'metals/cobalt','stonebrick':'stone'}
VANILLA = {'blocks/planks_oak':'oak_planks','blocks/planks_big_oak':'dark_oak_planks','blocks/lava_still':'lava_still'}


def resolve(name, meta):
    match = re.fullmatch(r'([a-z_-]+)([12]?)',name)
    if not match or not 0 <= meta <= 15:
        return None
    family = match[1]
    order = ORDER.get(family)
    offset = int(match[2] or 0)*16
    if not order or offset >= len(order):
        return None
    selector = order[min(offset+meta,len(order)-1)]
    return (family,selector) if selector else None


def read(jar, path):
    info = jar.getinfo(path)
    if info.file_size > 2 << 20:
        raise ValueError('Oversized Chisel resource')
    return jar.read(info)


def model(jar, family, selector):
    group = GROUP.get(family,family)
    pane = family in ('glasspane','ironpane')
    if pane:
        group += '/'+selector
    source = 'assets/chisel/blockstates/'+group+'.json'
    doc = json.loads(read(jar,source))
    defaults = doc['defaults']
    # Fixed-state recovered panes have no horizontal neighbor properties.
    variant = doc['variants']['east=false,north=false,south=false,west=false'] if pane else doc['variants'][selector][0]
    parent = variant.get('model',defaults.get('model'))
    slots = {**defaults.get('textures',{}),**variant.get('textures',{})}
    result = {}
    if parent == 'chisel:cube_ctm':
        parent = 'cube_all'
        slots = {'all':slots['all']}
    if parent.startswith('chisel:'):
        body = json.loads(read(jar,'assets/chisel/models/block/'+parent[7:]+'.json'))
        result['elements'] = body['elements']
        if 'ambientocclusion' in body:
            result['ambientocclusion'] = body['ambientocclusion']
        slots = {**body.get('textures',{}),**slots}
        used = {face['texture'][1:] for el in body['elements'] for face in el['faces'].values()}
        used.add('particle')
        for ref in tuple(used):
            if slots.get(ref,'').startswith('#'):
                used.add(slots[ref][1:])
        slots = {k:v for k,v in slots.items() if k in used}
    else:
        result['parent'] = 'minecraft:block/'+parent
    result['textures'] = {k:slots[v[1:]] if v.startswith('#') else v for k,v in slots.items()}
    return source,result


def store(assets, write, data, animation=None):
    with Image.open(io.BytesIO(data)) as im:
        if im.format!='PNG' or im.width>512 or im.height>4096 or im.height%im.width:
            raise ValueError('Invalid Chisel texture')
        if im.width != im.height and animation is None:
            raise ValueError('Missing Chisel animation')
        im.verify()
    key = 'source_'+hashlib.sha256(data).hexdigest()
    file = assets/'textures/block'/(key+'.png')
    file.write_bytes(data)
    if animation is not None:
        write(file.with_suffix('.png.mcmeta'),dict(animation=animation))
    return 'forge_unification:block/'+key


def adapt(path, rows, traits, assets, write, spec):
    if spec['namespace'] == 'unlimitedchiselworks':
        return adapt_ucw(path, rows, assets, write, spec)
    with zipfile.ZipFile(path) as jar:
        def texture(ref):
            if ref in VANILLA:
                return 'minecraft:block/'+VANILLA[ref]
            src = 'assets/chisel/textures/'+ref.removeprefix('chisel:')+'.png'
            data = read(jar,src)
            meta = json.loads(read(jar,src+'.mcmeta')) if src+'.mcmeta' in jar.NameToInfo else {}
            return store(assets,write,data,meta.get('animation'))

        for key,row in rows.items():
            if row.get('original'):
                continue
            identity = resolve(row.get('legacy','').removeprefix('chisel:'),row['variant'])
            if not identity:
                continue
            family,selector = identity
            source,body = model(jar,family,selector)
            refs = sorted(set(body['textures'].values()))
            body['textures'] = {k:texture(v) for k,v in body['textures'].items()}
            if family == 'glowstone':
                row['light'] = traits[key]['light'] = 15
            if family == 'ironpane' and row.get('screen'):
                # Preserve the recovered block's live four-way connection masks.
                stem = key.split(':')[1]
                for mask in range(16):
                    suffix = '_links_'+str(mask) if mask else ''
                    file = assets/'models/block'/(stem+suffix+'.json')
                    linked = json.loads(file.read_text())
                    linked['textures'] = dict(all=body['textures']['bars'], iron=body['textures']['edge'],
                                              particle=body['textures']['particle'])
                    write(file, linked)
                row.update(chisel=selector,chisel_extras=True,original=dict(
                    archiveSha256=spec['sha256'],blockstate=source,selector=selector,textures=refs))
                continue
            if family in ('paper','ironpane','glasspane'):
                traits[key]['surface'] = 'glass'
            row.update(chisel=selector,chisel_extras=True,original=dict(archiveSha256=spec['sha256'],blockstate=source,selector=selector,textures=refs))
            write(assets/'models/block'/(key.split(':')[1]+'.json'),body)


# The final suffix in a UCW block ID is the material metadata. The saved block
# metadata separately selects a Chisel cut on the through-block's own page.
MATERIALS = {
    'biomesoplenty_planks_0_14': ('biomesoplenty:planks_0','ebony_planks'),
    'biomesoplenty_planks_0_6': ('biomesoplenty:planks_0','mangrove_planks'),
    'rustic_planks_1': ('rustic:planks','planks_ironwood'),
    'thaumcraft_plank_greatwood_0': ('thaumcraft:plank_greatwood','plank_greatwood'),
    'quark_elder_prismarine_0': ('quark:elder_prismarine#variant=elder_prismarine','elder_prismarine'),
    'quark_world_stone_bricks_7': ('quark:world_stone_bricks#variant=stone_slate_bricks','stone_slate_bricks'),
    'astralsorcery_blockmarble_1': ('astralsorcery:blockmarble#marbletype=bricks','marble_bricks'),
}
BASIS = {'minecraft:planks#variant=oak':'oak_planks', 'minecraft:prismarine':'prismarine',
         'minecraft:stonebrick#variant=stonebrick':'stone_bricks'}
SLABS = {'blocks/stone_slab_side':'smooth_stone_slab_side','blocks/stone_slab_top':'smooth_stone'}


def lab(pixel):
    # UCW 0.3.5 uses normalized components directly with a D65 white point.
    r,g,b = (v/255 for v in pixel[:3])
    def curve(v):
        return v**(1/3) if v>0.008856 else (903.3*v+16)/116
    x = curve((.4124564*r+.3575761*g+.1804375*b)/.9504)
    y = curve(.2126729*r+.7151522*g+.072175*b)
    z = curve((.0193339*r+.119192*g+.9503041*b)/1.0888)
    return 116*y-16,500*(x-y),200*(y-z)


def rgb(light, a, b):
    def invert(v):
        return v**3 if v>.20689304 else (116*v-16)/903.3
    base = (light+16)/116
    x,y,z = .9504*invert(base+a/500),invert(base),1.0888*invert(base-b/200)
    channels = (3.2404542*x-1.5371385*y-.4985314*z, -.969266*x+1.8760108*y+.041556*z,
                .0556434*x-.2040259*y+1.0572252*z)
    return tuple(min(255,max(0,int(c*255+.5))) for c in channels)


def recolor(pattern, material, overlay, basis, mode):
    def span(values):
        levels = [c[0] for c in values]
        return min(levels),max(levels)-min(levels)
    lo,width = span(material)
    ref,contrast = span(basis)
    if mode == 'plank':
        groups = [[c for c in material if (c[0]-lo < width/2)==low] for low in (True,False)]
        palette = [[sum(c[j] for c in group)/max(1,len(group)) for j in (1,2)] for group in groups]
    elif mode != 'none':
        raise ValueError('Unverified UCW blend mode')
    result = []
    for i,pixel in enumerate(pattern.getdata()):
        t = (lab(pixel)[0]-ref)/contrast if contrast else 0.5
        brightness = min(100,max(0,lo+t*width))
        if mode == 'plank':
            mix = min(1,max(0,t))
            a,b = (v0*(1-mix)+v1*mix for v0,v1 in zip(*palette))
        else:
            y,x = divmod(i,pattern.width)
            _,a,b = overlay[(y%16)*16+x%16]
        result.append((*rgb(brightness,a,b),pixel[3]))
    output = Image.new('RGBA',pattern.size)
    output.putdata(result)
    buffer = io.BytesIO()
    output.save(buffer,format='PNG')
    return buffer.getvalue()


def adapt_ucw(path, rows, assets, write, spec):
    directory = Path(__file__).parent
    definitions = json.loads((directory/'e2-adapters.json').read_text())['adapters']
    items = json.loads((directory/'e2-player-items.json').read_text())
    pins = {p['namespace']:p for p in [*items,*definitions]}
    core = directory.parent/'out/assets/minecraft/textures/block'
    with ExitStack() as stack:
        archives = {}
        def dependency(ns):
            if ns not in archives:
                pin = pins[ns]
                file = Path(path).with_name(pin['archive'])
                if file.is_symlink():
                    raise ValueError('Invalid UCW source '+ns)
                if not file.is_file():
                    return None
                if hashlib.sha256(file.read_bytes()).hexdigest()!=pin['sha256']:
                    raise ValueError('UCW source version mismatch '+ns)
                archives[ns] = stack.enter_context(zipfile.ZipFile(file))
            return archives[ns]

        def image(data):
            with Image.open(io.BytesIO(data)) as im:
                if im.format!='PNG' or im.width>128 or im.height>2048 or im.height%im.width:
                    raise ValueError('Invalid UCW sprite')
                return im.convert('RGBA')

        def first(data):
            im = image(data)
            if im.width != 16:
                raise ValueError('Unexpected UCW reference size')
            return [lab(pixel) for pixel in im.crop((0,0,16,16)).getdata()]

        ucw = stack.enter_context(zipfile.ZipFile(path))
        chisel = dependency('chisel')
        if chisel is None:
            return
        for key,row in rows.items():
            match = re.fullmatch(r'unlimitedchiselworks:chisel_(planks_oak|stonebrick2|prismarine2?)_(.+)',row.get('legacy',''))
            if not match or match[2] not in MATERIALS or row.get('original'):
                continue
            through = match[1].replace('_','-')
            material,stem = MATERIALS[match[2]]
            ns = material.split(':')[0]
            rules = 'assets/unlimitedchiselworks/ucwdefs/chisel/'+ns+'.json'
            rule = next((r for r in json.loads(read(ucw,rules))['blocks']
                         if r['through'].get('block')=='chisel:'+through and
                         r['from'].get('state',r['from'].get('block'))==material),None)
            archive = dependency(ns)
            if not rule or archive is None:
                continue
            meta = row['variant']
            identity = INDEX['resolve']('chisel:'+through+'@'+str(meta)) if through=='stonebrick2' else resolve(through,meta)
            if not identity:
                continue
            source,body = model(chisel,*identity)
            root = 'assets/'+ns+'/textures/blocks/'
            colors = first(read(archive,root+stem+'.png'))
            overlay = colors
            if 'overlay' in rule:
                if rule['overlay']['state']!='astralsorcery:blockmarble#marbletype=raw':
                    raise ValueError('Unverified UCW overlay')
                overlay = first(read(archive,root+'marble_raw.png'))
            base = BASIS[rule['based_upon']['state']]
            basis = first((core/(base+'.png')).read_bytes())
            mode = rule.get('mode','none')
            refs = sorted(set(body['textures'].values()))
            for slot,ref in body['textures'].items():
                animation = None
                if ref in SLABS:
                    data = (core/(SLABS[ref]+'.png')).read_bytes()
                else:
                    file = 'assets/chisel/textures/'+ref.removeprefix('chisel:')+'.png'
                    data = read(chisel,file)
                    if file+'.mcmeta' in chisel.NameToInfo:
                        animation = json.loads(read(chisel,file+'.mcmeta')).get('animation')
                transformed = recolor(image(data),colors,overlay,basis,mode)
                body['textures'][slot] = store(assets,write,transformed,animation)
            write(assets/'models/block'/(key.split(':')[1]+'.json'),body)
            row.update(chisel=identity[1],chisel_extras=True,original=dict(archiveSha256=spec['sha256'],
                       blockstate=source,selector=identity[1],textures=refs,rules=rules,material=stem,mode=mode,
                       basis='minecraft:block/'+base,chiselArchiveSha256=pins['chisel']['sha256'],
                       materialArchiveSha256=pins[ns]['sha256']))
