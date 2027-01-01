# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Bake the Forestry and Extra Trees leaf sprite layers for the recovered palette."""
from contextlib import ExitStack
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

from PIL import Image, ImageChops


# TreeDefinition ordinal, normal (unpollinated) leaf color, and EnumLeafType.
FORESTRY = (
    ('Oak',0x48b518,'deciduous'), ('DarkOak',0x48b518,'deciduous'),
    ('Birch',0x80a755,'deciduous'), ('Lime',0x5ea107,'deciduous'),
    ('Walnut',0x798c55,'deciduous'), ('Chestnut',0x5ea107,'deciduous'),
    ('Cherry',0xe691da,'deciduous'), ('Lemon',0x88af54,'deciduous'),
    ('Plum',0x589246,'deciduous'), ('Maple',0xd4f425,'maple'),
    ('Spruce',0x619961,'conifers'), ('Larch',0x698f90,'conifers'),
    ('Pine',0xfeff8f,'conifers'), ('Sequoia',0x418e71,'conifers'),
    ('Gigant',0x738434,'conifers'), ('Jungle',0x48b518,'jungle'),
    ('Teak',0xfeff8f,'jungle'), ('Ipe',0xfdd207,'jungle'),
    ('Kapok',0x89987b,'jungle'), ('Ebony',0xa2d24a,'jungle'),
    ('Zebrawood',0xa2d24a,'jungle'), ('Mahogony',0x8ab154,'jungle'),
    ('AcaciaVanilla',0x616101,'deciduous'), ('Acacia',0x748c1c,'deciduous'),
    ('Padauk',0xd0df8c,'deciduous'), ('Balsa',0x59ac00,'deciduous'),
    ('Cocobolo',0x6aa17a,'deciduous'), ('Wenge',0xada157,'deciduous'),
    ('Baobab',0xfeff8f,'deciduous'), ('Mahoe',0xa0ba1b,'deciduous'),
    ('Willow',0xa3b8a5,'willow'), ('Sipiri',0x678911,'deciduous'),
    ('Papaya',0x6d9f58,'palm'), ('Date',0xcbcd79,'palm'), ('Poplar',0xa3b8a5,'deciduous'),
)
# PropertyTreeTypeFruit filters TreeDefinition by hasFruitLeaves before paging.
FRUIT = (
    (0,'pomes',0xff2e2e), (4,'nuts',0xfba248), (5,'nuts',0x7f333d),
    (6,'berries',0xff2e2e), (7,'citrus',0xeeee00), (8,'plums',0x663446),
)
# ETTreeDefinition and PropertyETTypeFruit have separate ordinal spaces too.
# Only verified Extra Trees variants are mapped. All these use FruitSprite.TINY.
EXTRA = {
    10: ('WildCherry',0x6d8f1e,'deciduous',10,0xff0000),
    76: ('Blackcurrant',0xa6da5c,'deciduous',40,0x4b4e53),
    77: ('Redcurrant',0x74ac00,'deciduous',41,0xe61e0e),
    79: ('Raspberry',0x83b96e,'deciduous',43,0xdd6971),
    80: ('Blueberry',0x72c750,'deciduous',44,0x6093be),
    81: ('Cranberry',0x96d179,'deciduous',45,0xde1a30),
    82: ('Juniper',0x90b149,'conifers',46,0x606372),
    84: ('GoldenRaspberry',0x83b96e,'deciduous',48,0xf3b03b),
}
EXTRA_FRUIT = {row[3]:row for row in EXTRA.values()}


def resolve(namespace, name, meta):
    if namespace == 'forestry' and name == 'leaves':
        # ModelLeaves.createEmptyKey uses Oak when the tile genome is unavailable.
        return (*FORESTRY[0], None)
    match = re.fullmatch(r'leaves\.(default(?:\.fruit)?|decorative)\.(\d+)',name)
    if not match:
        return None
    if not 0 <= meta <= 15:
        raise ValueError('Invalid leaf metadata')
    mode, page = match.groups()
    fruit = mode == 'default.fruit'
    size = 16 if mode == 'decorative' else 4
    offset = int(page)*size
    if namespace == 'forestry':
        # getTreeType takes the metadata modulo the actual property count, even
        # on the short last page where masking just the low two bits is wrong.
        count = len(FRUIT if fruit else FORESTRY)
        if offset >= count:
            return None
        index = offset + meta % min(size,count-offset)
        if fruit:
            species,overlay,color = FRUIT[index]
            return (*FORESTRY[species], ('forestry:blocks/leaves/fruits.'+overlay,color))
        return (*FORESTRY[index], None)
    if namespace == 'extratrees' and mode != 'decorative':
        row = (EXTRA_FRUIT if fruit else EXTRA).get(offset+meta%size)
        if row:
            return (*row[:3], ('extratrees:blocks/fruit/tiny',row[4]) if fruit else None)
    return None


def forestry_spec():
    manifest = json.loads(Path(__file__).with_name('e2-adapters.json').read_text())
    return next(spec for spec in manifest['adapters'] if spec['namespace']=='forestry')


def layer(archive, ref, color):
    ns,stem = ref.split(':')
    info = archive.getinfo('assets/'+ns+'/textures/'+stem+'.png')
    if info.file_size > 1024*1024:
        raise ValueError('Oversized leaf texture')
    with Image.open(io.BytesIO(archive.read(info))) as image:
        if image.format != 'PNG' or image.width != image.height or image.width > 512:
            raise ValueError('Invalid leaf texture')
        rgba = (color >> 16, color >> 8 & 255, color & 255, 255)
        return ImageChops.multiply(image.convert('RGBA'), Image.new('RGBA',image.size,rgba))


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    with ExitStack() as stack:
        jar = stack.enter_context(zipfile.ZipFile(path))
        leaves = jar
        dependency = spec
        if ns == 'extratrees':
            dependency = forestry_spec()
            other = Path(path).with_name(dependency['archive'])
            if other.is_symlink():
                raise ValueError('Invalid Forestry leaf source')
            if not other.is_file():
                return
            if hashlib.sha256(other.read_bytes()).hexdigest() != dependency['sha256']:
                raise ValueError('Forestry leaf source version mismatch')
            leaves = stack.enter_context(zipfile.ZipFile(other))
        for full,row in rows.items():
            legacy = row.get('legacy','')
            if not legacy.startswith(ns+':') or row.get('original'):
                continue
            name = legacy.split(':')[1]
            variant = resolve(ns,name,row['variant'])
            if variant is None:
                continue
            species,tint,style,fruit = variant
            base = 'forestry:blocks/leaves/'+style+'.fancy'
            image = layer(leaves,base,tint)
            original = dict(archiveSha256=spec['sha256'],textures=[base],leafArchiveSha256=dependency['sha256'])
            if name == 'leaves':
                original.update(fallback='missing_tree_genome')
            else:
                original.update(species=species)
            if fruit:
                image = Image.alpha_composite(image,layer(jar,*fruit))
                original['textures'].append(fruit[0])
            buffer = io.BytesIO()
            image.save(buffer,format='PNG')
            data = buffer.getvalue()
            key = 'source_'+hashlib.sha256(data).hexdigest()
            (assets/'textures/block'/(key+'.png')).write_bytes(data)
            target = full.split(':')[1]
            model = dict(parent='minecraft:block/cube_all',textures=dict(all='forge_unification:block/'+key))
            write(assets/'models/block'/(target+'.json'),model)
            block = dict(model='forge_unification:block/'+target)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':block}))
            row.update(forest_leaves=True,original=original,family='canopy')
            traits[full]['surface'] = 'canopy'
