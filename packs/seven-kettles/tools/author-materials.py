#!/usr/bin/env python3
# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Compile retained UV material rules into GeckoLib selection masks.

Does not repaint or modify Blockbench models or their diffuse atlases.
Mask RGB and alpha must both be zero outside selected texels: GeckoLib tests both.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import zlib

PACK = Path(__file__).resolve().parent.parent


def png(width, height, pixels):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = b''.join(b'\0' + pixels[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def selected(rule, region, face, x, y, width, height):
    if rule.get('cubes') and region['cube'] not in rule['cubes']:
        return False
    if rule.get('motifs') and region.get('motif') not in rule['motifs']:
        return False
    pattern = rule['pattern']
    if pattern == 'tip':
        return face == 'up' or face != 'down' and y < 2
    if pattern == 'liquid':
        return face not in ('up', 'down') and 1 <= x < width - 1 and height // 2 <= y < height - 1
    if pattern == 'runes':
        return (x in (1, width - 2) and y % 4 < 2) or (y == height // 2 and x % 3 == 0)
    if pattern == 'stars':
        return (x * 11 + y * 7) % 31 == 0
    if pattern == 'edge':
        return face not in ('up', 'down') and x == 1 and 0 < y < height - 1
    raise ValueError(f'Unknown material pattern: {pattern}')


def compile_mask(recipe, rules):
    width, height = recipe['size']
    assert 0 < width <= 1024 and 0 < height <= 1024
    pixels = bytearray(width * height * 4)
    selected_regions = set()
    for region in recipe['regions']:
        for face, (u, v, w, h) in region['faces'].items():
            assert all(isinstance(n, int) for n in (u, v, w, h))
            assert 0 <= u < width and 0 <= v < height and u + w <= width and v + h <= height
            for y in range(h):
                for x in range(w):
                    if any(selected(rule, region, face, x, y, w, h) for rule in rules):
                        offset = ((v + y) * width + u + x) * 4
                        pixels[offset:offset + 4] = b'\xff\xff\xff\xff'
                        selected_regions.add(region['cube'])
    count = sum(pixels[i] != 0 for i in range(3, len(pixels), 4))
    assert count > 0, 'Material rules must select visible texels'
    return pixels, count, sorted(selected_regions)


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='New staging directory')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    config_path = PACK / 'source/materials.json'
    config = json.loads(config_path.read_text())
    records = {}
    for name, material in config['entities'].items():
        recipe_path = PACK / 'source/entities' / name / 'texture-recipe.json'
        recipe = json.loads(recipe_path.read_text())
        pixels, count, regions = compile_mask(recipe, material['emission'])
        encoded = png(*recipe['size'], pixels)
        relative = f'entities/{name}/textures/{name}_glowmask.png'
        target = args.output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(encoded)
        records[name] = {'mask': relative, 'sha256': hashlib.sha256(encoded).hexdigest(),
                         'textureRecipeSha256': hashlib.sha256(recipe_path.read_bytes()).hexdigest(),
                         'dimensions': recipe['size'], 'selectedTexels': count,
                         'atlasCoveragePercent': round(count / (recipe['size'][0] * recipe['size'][1]) * 100, 3),
                         'selectedCubes': regions, 'additionalTextureBytesRgba8': len(pixels),
                         'expectedAdditionalGeometryPasses': 1,
                         'validation': 'authored mask; consumer verification recorded separately'}
    write(args.output / 'material-build.json', {'schema': 1, 'pack': 'seven_kettles',
          'rulesSha256': hashlib.sha256(config_path.read_bytes()).hexdigest(), 'entities': records})


if __name__ == '__main__':
    main()
