# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Compile pinned private sources into material, runtime and coverage records."""
import hashlib
import json
from pathlib import Path
import re
import runpy


# Only these local modules may handle pinned archives. Each marker identifies
# a successfully ported row, independently of other model families.
HANDLERS = {
    'tile_mesh': ('e2-tile-mesh.py', 'tile_mesh'),
    'machine_art': ('e2-machine-art.py', 'machine_art'),
    'furniture_art': ('e2-furniture-art.py', 'furniture_art'),
    'powered_art': ('e2-powered-art.py', 'powered_art'),
    'utility': ('e2-utility-surfaces.py', 'utility'),
    'workshop': ('e2-workshop.py', 'workshop'),
    'ducts': ('e2-ducts.py', 'ducts'),
    'settlement': ('e2-settlement.py', 'settlement'),
    'construction': ('e2-construction.py', 'construction'),
    'chisel_extras': ('e2-chisel-extras.py', 'chisel_extras'),
    'hives': ('e2-hives.py', 'hives'),
    'wild': ('e2-wild.py', 'wild'),
    'indexed': ('e2-chisel.py', 'chisel'),
    'door': ('e2-doors.py', 'door'),
    'cable': ('e2-ae2.py', 'ae2'),
    'ae2_surface': ('e2-ae2-surfaces.py', 'ae2_surface'),
    'openblocks': ('e2-openblocks.py', 'openblocks'),
    'bibliocraft': ('e2-bibliocraft.py', 'bibliocraft'),
    'kitchen': ('e2-kitchen.py', 'kitchen'),
    'twilight': ('e2-twilight.py', 'twilight'),
    'bop': ('e2-bop.py', 'bop'),
    'mekanism': ('e2-mekanism.py', 'mekanism'),
    'quark': ('e2-quark.py', 'quark'),
    'thermal': ('e2-thermal.py', 'thermal'),
    'wizardry': ('e2-wizardry.py', 'wizardry'),
    'natura': ('e2-natura.py', 'natura'),
    'tinker': ('e2-tinker.py', 'tinker'),
    'botania': ('e2-botania.py', 'botania'),
    'forest_leaves': ('e2-forest-leaves.py', 'forest_leaves'),
    'surface': ('e2-source-surfaces.py', 'surfacePort'),
}


def definitions():
    config = json.loads(Path(__file__).with_suffix('.json').read_text())
    seen = set()
    if config['schema'] != 1:
        raise ValueError('Unsupported adapter schema')
    for spec in config['adapters']:
        ns = spec['namespace']
        if (ns in seen or not re.fullmatch('[a-z0-9_]+', ns)
                or not re.fullmatch(r'[a-zA-Z0-9_.\[\]-]+\.jar', spec['archive'])
                or not re.fullmatch('[a-f0-9]{64}', spec['sha256'])
                or spec['kind'] not in HANDLERS):
            raise ValueError('Invalid or conflicting adapter '+ns)
        extra = spec.get('additional', [])
        if not isinstance(extra, list) or any(k not in HANDLERS for k in extra) or len(set(extra+[spec['kind']])) != len(extra)+1:
            raise ValueError('Invalid secondary adapter '+ns)
        seen.add(ns)
    return config['adapters']


def adapt(home, palette, traits, assets, write):
    reports = []
    for spec in definitions():
        ns, kind = spec['namespace'], spec['kind']
        path = home.parent/'jars'/spec['archive']
        report = dict(namespace=ns, kind=kind, archive=spec['archive'], gaps=spec['gaps'],
                      status='missing archive', families={})
        reports.append(report)
        if path.is_symlink():
            raise ValueError('Invalid archive '+ns)
        if not path.is_file():
            continue
        if hashlib.sha256(path.read_bytes()).hexdigest() != spec['sha256']:
            raise ValueError('Source version mismatch '+ns)
        report.update(status='matched archive', sha256=spec['sha256'])
        rows = {k:v for k,v in palette.items()
                if (v.get('legacy') or next(iter(v['placements']))).startswith(ns+':')}
        markers = {}
        for handler_kind in [kind, *spec.get('additional', [])]:
            script, marker = HANDLERS[handler_kind]
            candidates = {key: entry for key, entry in rows.items() if key not in markers}
            if not candidates:
                break
            handler = runpy.run_path(str(Path(__file__).with_name(script)))['adapt']
            if handler_kind == 'indexed':
                handler(path, candidates, assets, write, spec)
            else:
                handler(path, candidates, traits, assets, write, spec)
            for key, entry in candidates.items():
                if entry.get(marker):
                    markers[key] = handler_kind
        report['unhandledIds'] = 0
        report['priorOriginalIds'] = 0
        for key, entry in rows.items():
            if key not in markers:
                if entry.get('original', {}).get('archiveSha256') == spec['sha256']:
                    report['priorOriginalIds'] += 1
                else:
                    report['unhandledIds'] += 1
                continue
            source = entry.get('legacy') or next(iter(entry['placements'])).split('@')[0]
            entry['port'] = dict(schema=1, kind=markers[key], source=source)
            family = report['families'].setdefault(source, dict(ids=0, placements=0, aliases=0))
            family['ids'] += 1
            family['placements'] += sum(entry['placements'].values())
            if entry.get('door') == 'alias':
                entry['port']['canonical'] = traits[key]['canonical']
                family['aliases'] += 1
    return dict(schema=1, adapters=reports)


def stage(root, mods):
    """Populate a fresh private directory by digest, including nested Structurize."""
    specs = definitions()
    pins = {s['archive']:s['sha256'] for s in specs}
    by_ns = {s['namespace']:s['sha256'] for s in specs}
    # Legacy field and inventory readers still use these private aliases.
    pins.update({
        'ActuallyAdditions.jar': by_ns['actuallyadditions'],
        'bop.jar': by_ns['biomesoplenty'],
        'Cyclic.jar': 'd832d5be258c8da114e6b6dfbed5eda293a3448ad4dc50a7241ba966578e9b16',
        'Harvest-zg.jar': '9542e0863473b2cf61eff3fa7bdb9f096aaf7fc446c54750cbaa9db47a58f2fa',
        'animania.jar': '87e248a3cf00cde9ef0eec876eb1d3d5f576cd92b4c6a0eebc7b82b69f28d76a',
    })
    colonies = next(s['archive'] for s in specs if s['namespace']=='minecolonies')
    return stage_pins(root, mods, pins, colonies)


def stage_pins(root, mods, pins, colonies):
    import shutil
    import tempfile
    import zipfile
    dest = root/'jars'
    if dest.exists() or dest.is_symlink():
        raise ValueError('Use a fresh preview for archive staging')
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        target = Path(tmp)/'jars'
        target.mkdir(mode=0o700)
        for file in sorted(mods.glob('*.jar')):
            if file.is_symlink() or not file.is_file():
                continue
            with file.open('rb') as stream:
                digest = hashlib.file_digest(stream,'sha256').hexdigest()
                for name,want in pins.items():
                    if digest!=want or (target/name).exists():
                        continue
                    stream.seek(0)
                    with (target/name).open('xb') as output:
                        shutil.copyfileobj(stream,output)
        if not (target/'structurize.jar').exists():
            if (target/colonies).is_file():
                with zipfile.ZipFile(target/colonies) as archive:
                    for info in archive.infolist():
                        if not re.fullmatch(r'META-INF/libraries/structurize-[^/]+\.jar',info.filename):
                            continue
                        if info.file_size>128<<20:
                            raise ValueError('Oversize nested archive')
                        data = archive.read(info)
                        if hashlib.sha256(data).hexdigest()==pins['structurize.jar']:
                            (target/'structurize.jar').write_bytes(data)
                            break
        missing = sorted(name for name in pins if not (target/name).is_file())
        if missing:
            raise ValueError('Missing pinned builds: '+', '.join(missing))
        for name,digest in pins.items():
            with (target/name).open('rb') as stream:
                if hashlib.file_digest(stream,'sha256').hexdigest()!=digest:
                    raise ValueError('Archive changed during staging: '+name)
        target.rename(dest)
    return dict(files=len(pins),uniqueArchives=len(set(pins.values())))


if __name__=='__main__':
    import os
    import sys
    if len(sys.argv)!=3 or sys.argv[1]!='stage':
        sys.exit('Use stage MODS_DIRECTORY')
    root = Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    if root.is_relative_to(Path(__file__).resolve().parents[1]) or root.stat().st_mode & 0o077:
        sys.exit('Expected private external workspace')
    os.umask(0o077)
    print(json.dumps(stage(root, Path(sys.argv[2]).resolve(strict=True))))
