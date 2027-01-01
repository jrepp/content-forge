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
    'indexed': ('e2-chisel.py', 'chisel'),
    'door': ('e2-doors.py', 'door'),
    'cable': ('e2-ae2.py', 'ae2'),
    'openblocks': ('e2-openblocks.py', 'openblocks'),
    'bibliocraft': ('e2-bibliocraft.py', 'bibliocraft'),
    'kitchen': ('e2-kitchen.py', 'kitchen'),
    'twilight': ('e2-twilight.py', 'twilight'),
    'bop': ('e2-bop.py', 'bop'),
    'mekanism': ('e2-mekanism.py', 'mekanism'),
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
        script, marker = HANDLERS[kind]
        handler = runpy.run_path(str(Path(__file__).with_name(script)))['adapt']
        if kind == 'indexed':
            handler(path, rows, assets, write, spec)
        else:
            handler(path, rows, traits, assets, write, spec)
        report['unhandledIds'] = 0
        for key, entry in rows.items():
            if not entry.get(marker):
                report['unhandledIds'] += 1
                continue
            source = entry.get('legacy') or next(iter(entry['placements'])).split('@')[0]
            entry['port'] = dict(schema=1, kind=kind, source=source)
            family = report['families'].setdefault(source, dict(ids=0, placements=0, aliases=0))
            family['ids'] += 1
            family['placements'] += sum(entry['placements'].values())
            if entry.get('door') == 'alias':
                entry['port']['canonical'] = traits[key]['canonical']
                family['aliases'] += 1
    return dict(schema=1, adapters=reports)
