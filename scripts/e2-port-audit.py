# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Join a local pack index, private save demand and a staged rehearsal without loading mod code."""
from collections import Counter, defaultdict
import argparse
import csv
from datetime import datetime, timezone
import tempfile
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import sys
from zipfile import ZipFile
import nbtlib as n

REPO = Path(__file__).resolve().parents[1]
SIGNALS = {
    'screens': b'client/gui/', 'renderers': b'client/renderer/', 'network': b'NetworkWrapper',
    'tile logic': b'/tileentity/TileEntity', 'items': b'items/IItemHandler',
    'fluids': b'fluids/', 'energy': b'energy/IEnergyStorage', 'capabilities': b'CapabilityManager',
    'worldgen': b'IWorldGenerator', 'recipes': b'/crafting/IRecipe', 'opengl': b'org/lwjgl/opengl/',
    'JEI': b'mezz/jei/api/', 'ASM': b'IClassTransformer', 'mixins': b'spongepowered/asm/mixin/',
}
CASES = {
    'jei': 'Verify inventory entry, recipe and uses lookup, search by source mod, paging and transfer. Check plugin-only recipes separately.',
    'journeymap': 'Port exploration tracking, zoom, coordinate transforms, waypoints and dimension changes. Check map persistence separately from world saves.',
    'betterquesting': 'Compare prerequisites, party sharing, recognition, consumption and idempotent reward delivery across a restart.',
    'questbook': 'Open the correct chapter from a recovered book. Confirm progress and reward state for the active player.',
    'malisisdoors': 'Test both halves, hinge, redstone, sliding collision, paired doors, proximity and wide openings at chunk edges.',
    'forestry': 'Verify each wood and door, candle light propagation, bee genetics, apiary inventory and processing ticks.',
    'chisel': 'Compare page, metadata, held stack, placed face, CTM neighbors, chisel cycling and drops for each selector.',
    'cyclicmagic': 'Run a crop through harvester, storage and auto crafter. Verify energy cost, filters, fans and restart persistence.',
    'mekanism': 'Check tank side settings, panels, charged gear, hover depletion, processing and gas networks through a reload.',
    'appliedenergistics2': 'Test multipart cable color, channel limits, powered terminal access, drives and crafting jobs after restart.',
    'bibliocraft': 'Rebuild orientation, books and display contents from tiles. Exercise insertion, extraction and rendered inventory.',
    'harvestcraft': 'Check crop age, right-click yield, garden drops, fruit regrowth and cooking recipe substitutions.',
    'animania': 'Check species, variants, entity movement, feeding, breeding, troughs and synchronized animal rendering.',
    'actuallyadditions': 'Verify rice seed, produce, planting, loot, machine UI and energy transfer.',
    'biomesoplenty': 'Compare species metadata, tinted foliage, decay, sapling growth and generation at legacy borders.',
    'rustic': 'Verify crop supports, hanging fixtures, barrels, brewing, fluid transfer and saved orientation.',
    'ctm': 'Check four-way joins, seams at chunk borders, patterned sheets, randomized tiles and layer ordering.',
    'crafttweaker': 'Resolve script ordering, removed recipes and ore dictionary substitutions. Compare resulting recipes with the client.',
    'architecturecraft': 'Check shape, material, orientation, collision and pick-block for each saved shape.',
}
EVENT = runpy.run_path(str(REPO/'scripts/e2-event-demand.py'))


def read(path):
    return json.loads(path.read_text())


def scan_classes(path):
    refs, events = Counter(), Counter()
    nested = []
    with ZipFile(path) as archive:
        for item in archive.infolist():
            if item.filename.lower().endswith('.jar'):
                nested.append(item.filename.rsplit('/',1)[-1])
            if not item.filename.endswith('.class'):
                continue
            if item.file_size > 16*1024*1024:
                raise ValueError('Oversized class')
            data = archive.read(item)
            refs.update(k for k,v in SIGNALS.items() if v in data)
            if EVENT['SUBSCRIBE'] in data:
                refs['subscribers'] += 1
                events.update({e.decode().rsplit('/',1)[-1] for e in EVENT['EVENT'].findall(data)})
    return dict(refs.most_common()),dict(events.most_common()),nested


def inventory(source, world):
    stats = defaultdict(Counter)
    for file in source.glob('playerdata/*.dat'):
        old, new = n.load(file), n.load(world/'playerdata'/file.name)
        for name in ('Inventory','EnderItems'):
            slots = {int(s['Slot']):s for s in new.get(name,[])}
            for stack in old.get(name,[]):
                key = str(stack['id'])
                counts = stats[key.partition(':')[0]]
                counts['saved'] += 1
                after = slots.get(int(stack['Slot']))
                if after is None:
                    counts['absent'] += 1
                elif str(after['id'])!=key:
                    counts['changed ID'] += 1
                    counts['to '+str(after['id'])] += 1
                elif int(after.get('Damage',0))!=int(stack.get('Damage',0)):
                    counts['changed metadata'] += 1
                else:
                    counts['same ID and metadata'] += 1
    return stats


def attribution(mods):
    owners = defaultdict(list)
    for i,m in enumerate(mods):
        for key in set([m['id'],*m['modIds'],*m['namespaces']])-{'minecraft','examplemod'}:
            owners[key].append((2 if key==m['id'] else int(key in m['modIds']),i))
    # Legacy tile IDs and the bundled Structurize library use distinct domains.
    for i,m in enumerate(mods):
        alias = {'extrautils2':'xu2','opencomputers':'oc','minecolonies':'structurize'}.get(m['id'])
        if alias and alias not in owners:
            owners[alias].append((0,i))
    result = defaultdict(list)
    for key,candidates in owners.items():
        top = max(score for score,_ in candidates)
        match = [i for score,i in candidates if score==top]
        if len(match)==1:
            result[match[0]].append(key)
    return result


def plan(mod, refs, cells, tiles):
    if mod['id'] in CASES:
        return CASES[mod['id']]
    steps = []
    if mod['coremodPlugin'] or 'ASM' in refs or 'mixins' in refs:
        steps.append('Replace transformed hooks with explicit runtime events')
    if mod['requiredBy']:
        steps.append('Check public contracts with '+', '.join(mod['requiredBy'][:3]))
    if tiles:
        steps.append('Round-trip tile data, tick and reload without inventory loss')
    if cells:
        steps.append('Compare metadata, model, collision, placement and drops')
    if 'screens' in refs or 'renderers' in refs:
        steps.append('Exercise native client UI, bindings and render lifecycle')
    if 'network' in refs:
        steps.append('Validate packet synchronization after reconnect')
    if mod['packIntegration'].get('craftTweakerScripts'):
        steps.append('Reconcile recipe overrides and test crafting')
    if 'worldgen' in refs:
        steps.append('Compare generated chunks and dimension boundaries')
    if 'subscribers' in refs:
        steps.append('Trace event order and cancellation')
    return '. '.join(steps or ['Establish feature ownership and exercise dependencies in an isolated client and server'])+'.'


def publish_summary(rows, quests=None):
    """Publish only aggregate measurements and the audit's own test instructions."""
    by_mod = {}
    if quests:
        report = read(quests)
        if report['errors']:
            raise ValueError('Resolve quest audit errors before publishing')
        by_mod = {row['mod']: row for row in report['mods']}
    evidence = {}
    for row in rows:
        gaps = [by_mod[k] for k in row['namespaces'] if k in by_mod]
        evidence[row['sha256']] = dict(
            priority=row['priority'], check=row['check'], cells=row['cells'], tiles=row['tiles'],
            panels=row['art'].get('panel', 0), previews=row['art'].get('preview', 0),
            archived=row['art'].get('archive', 0), stacks=row['inventory'].get('saved', 0),
            absent=row['inventory'].get('absent', 0),
            questGaps=sum(g['missing'] + g['unobtainable'] for g in gaps) if quests else None,
        )
    target = REPO/'.forge-workspace/e2-port-summary.json'
    with tempfile.NamedTemporaryFile('w', dir=target.parent, delete=False) as out:
        json.dump(dict(schema=1, generatedAt=datetime.now(timezone.utc).isoformat(), evidence=evidence), out)
    Path(out.name).replace(target)


def audit(root):
    source = root/'source/world'
    lab = root/'e2-1204-restored'
    world = lab/'server/e2-lab'
    mods = read(REPO/'.forge-workspace/enigmatica2-1.79-index.json')['mods']
    demand = read(root/'demand.json')
    report = read(lab/'conversion.json')
    if demand['invalid'] or demand['chunks']!=report['chunks']:
        raise ValueError('Save demand does not match the rehearsal')
    packs = {j['id']:j['version'] for j in read(lab/'artifacts.json')}
    stats = inventory(source,world)
    mapped = attribution(mods)
    appearances = defaultdict(Counter)
    samples = defaultdict(list)
    for b in read(lab/'material-pack/materials.json')['blocks'].values():
        kind = 'archive' if b.get('original') else 'panel' if b['family']=='panel' else 'preview'
        for state,count in b['placements'].items():
            ns = state.partition(':')[0]
            samples[ns].append([state,count,kind,b.get('chisel') or b.get('door') or b.get('family')])
            appearances[ns][kind] += 1
            appearances[ns][kind+' cells'] += count
    rows = []
    for i,m in enumerate(mods):
        path = REPO/'work/enigmatica2-1.79/mods'/m['jarFile']
        if path.parent!=REPO/'work/enigmatica2-1.79/mods' or hashlib.sha256(path.read_bytes()).hexdigest()!=m['sha256']:
            raise ValueError('Reindex changed artifact '+m['id'])
        refs,events,nested = scan_classes(path)
        ns = sorted(mapped[i])
        def total(key):
            return sum(demand[key].get(k,0) for k in ns)
        cells,tiles = total('blocks'),total('blockEntities')
        inv = sum((stats[k] for k in ns),Counter())
        art = sum((appearances[k] for k in ns),Counter())
        rep = m['replacement']
        obj = m['objects']
        deps = sorted({e['id'] for e in m['dependencies'] if e['kind']=='required'})
        scripts = m['packIntegration'].get('craftTweakerScripts',[])
        priority = 'P0' if m['id'] in CASES or inv['absent'] or tiles>=1000 else 'P1' if (
            cells or tiles or inv or scripts or m['requiredBy'] or m['coremodPlugin']) else 'P2'
        route = rep['slot'] or 'Unassigned'
        if m['id'] in ('journeymap','betterquesting','questbook','jei'):
            proposal = 'Client interface and synchronized player state'
        elif m['id'] in ('malisisdoors','chisel','ctm','architecturecraft','structurize'):
            proposal = 'Block states, collision and materials'
        elif route!='Unassigned':
            proposal = route.replace('_',' ').capitalize()
        elif m['coremodPlugin'] or 'ASM' in refs:
            proposal = 'Loader and explicit lifecycle hooks'
        elif tiles:
            proposal = 'Block entity persistence and ticking'
        elif cells:
            proposal = 'Block registry and world conversion'
        elif m['requiredBy'] or m['archRole']=='code-library-or-server-logic':
            proposal = 'Shared APIs and services'
        elif 'screens' in refs or 'renderers' in refs:
            proposal = 'Client interface and rendering'
        else:
            proposal = 'Inspect entry points and server events'
        row = dict(proposal=proposal,nested=nested,id=m['id'],name=m['name'],version=m['version'],jar=m['jarFile'],sha256=m['sha256'],
                   role=m['archRole'],priority=priority,route=rep['slot'] or 'Unassigned',targets=rep['packages'],
                   paired={k:v for k,v in packs.items() if k in rep['packages'] or k in ns},namespaces=ns,
                   classes=m['classCount'],blocks=obj['blockCount'],items=obj['itemCount'],entities=obj['entityCount'],
                   recipes=obj['recipeCount'],fluids=obj['fluidCount'],textures=m['assets']['textures'],
                   cells=cells,variants=total('variants'),tiles=tiles,inventory=dict(inv),art=dict(art),
                   requires=deps,dependents=m['requiredBy'],scripts=scripts,questRefs=m['packIntegration'].get('questItemRefs',0),
                   chapters=m['packIntegration'].get('questChapters',[]),signals=refs,events=events,
                   check=plan(m,refs,cells,tiles))
        row['samples']=sorted((v for k in ns for v in samples[k]),key=lambda v:-v[1])
        rows.append(row)
    assigned={k for keys in mapped.values() for k in keys}
    gaps={k:{ns:v for ns,v in demand[k].items() if ns not in assigned and ns!='minecraft'}
          for k in ('blocks','blockEntities')}
    rows.sort(key=lambda r:(r['priority'],-r['tiles'],-r['cells'],r['jar']))
    if sum(s['saved'] for s in stats.values())!=report['profiles']['playerStacks']:
        raise ValueError('Incomplete inventory accounting')
    result=dict(mods=rows,unassigned=gaps,profiles=report['profiles'],chunks=demand['chunks'],
                inventory={k:dict(v) for k,v in stats.items()},paired=packs)
    (root/'port-audit.json').write_text(json.dumps(result,sort_keys=True))
    with (root/'port-audit.csv').open('w',newline='') as out:
        writer=csv.DictWriter(out,fieldnames=[k for k in rows[0] if k!='samples'])
        writer.writeheader()
        for row in rows:
            writer.writerow({k:json.dumps(v) if isinstance(v,(dict,list)) else "'"+v if isinstance(v,str) and v.startswith(('=','+','-','@')) else v for k,v in row.items() if k!='samples'})
    print(len(rows),Counter(r['priority'] for r in rows),gaps)
    return rows


if __name__=='__main__':
    root=Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    if root.is_relative_to(REPO) or root.stat().st_mode & 0o077:
        sys.exit('Expected private external workspace')
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publish-summary', action='store_true', help='Expose aggregate results to the local E2 explorer')
    parser.add_argument('--quests', type=Path, help='Optional quest-check JSON report')
    args = parser.parse_args()
    rows = audit(root)
    if args.publish_summary:
        publish_summary(rows, args.quests)
