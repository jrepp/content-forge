# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private Artemis recovery adapters. Never publish data from the working directory."""
from collections import Counter
from datetime import datetime, timezone
import json
import shutil
import uuid

import nbtlib as n

# Only terrain in the stopped save is authoritative. Leave new chunks empty.
EXTRA = {
    'DIM7': 'twilight_forest', 'DIM144': 'dim_144', 'DIM-11325': 'dim_negative_11325',
    'underworld': 'underworld', 'advRocketry/DIM99': 'space_99', 'advRocketry/DIM100': 'space_100',
}


def pack_root(stage):
    pack = stage/'datapacks/artemis_recovery'
    pack.mkdir(parents=True, exist_ok=True)
    (pack/'pack.mcmeta').write_text(json.dumps({'pack': {
        'pack_format': 26, 'description': 'Artemis recovered terrain and quest history'}}))
    return pack/'data/artemis'


def dimensions(source, stage):
    known = {'', 'DIM-1', 'DIM1', *EXTRA}
    trees = {path.parent.relative_to(source).as_posix() for path in source.rglob('region')
             if path.is_dir() and any(path.glob('*.mca'))}
    if trees - (known | {'.'}):
        raise ValueError('Unmapped region tree')
    for dim in ('', 'DIM-1', 'DIM1'):
        yield dim, stage/dim
    for dim, name in EXTRA.items():
        if dim not in trees:
            continue
        out = pack_root(stage)/'dimension'
        out.mkdir(parents=True, exist_ok=True)
        (out/(name+'.json')).write_text(json.dumps({
            'type': 'minecraft:overworld',
            'generator': {'type': 'minecraft:flat', 'settings': {
                'biome': 'minecraft:the_void', 'lakes': False, 'features': False,
                'structure_overrides': [], 'layers': [{'height': 1, 'block': 'minecraft:air'}]}}
        }))
        yield dim, stage/'dimensions/artemis'/name


def filter_spawns(tile, counts):
    """Disable unsupported encounters. Do not silently substitute a vanilla creature."""
    def supported(entity):
        return str(entity.get('id', '')).startswith('minecraft:')

    if 'SpawnData' in tile and not supported(tile['SpawnData']):
        del tile['SpawnData']
        counts['archivedSpawnerTypes'] += 1
    if 'SpawnPotentials' in tile:
        tile['SpawnPotentials'] = n.List[n.Compound]([
            entry for entry in tile['SpawnPotentials'] if supported(entry.get('Entity', {}))
        ])
    if not tile.get('SpawnPotentials') and 'SpawnData' not in tile:
        tile.pop('SpawnPotentials', None)
        tile['SpawnCount'] = n.Short(0)


def archive_tiles(level, records, counts):
    # Called with a deep copy before filtering. Separate per-region files keep inventories, AE2 disks,
    # upgrades and network configuration addressable by the original coordinates.
    for tile in level.get('TileEntities', []):
        records.append(tile)
        counts['archivedBlockEntities'] += 1
        counts['archivedInventoryStacks'] += len(tile.get('Items', []))


def drive_slots(tile, counts):
    counts['archivedDrives'] += 1
    slots = n.List[n.Compound]()
    for disk_name, disk in tile.get('inv', {}).items():
        if not disk.get('id'):
            continue
        counts['archivedDisks'] += 1
        tag = disk.get('tag', {})
        if 'it' not in tag:
            continue
        # AE2 leaves stale trailing slots after withdrawals. Read only the active prefix.
        size = int(tag['it'])
        if not 0 <= size <= 65536:
            raise ValueError('Invalid disk size')
        amounts = [int(tag['@'+str(i)]) for i in range(size)]
        if sum(amounts) != int(tag.get('ic', 0)) or any(v < 0 for v in amounts):
            raise ValueError('Disk balance mismatch')
        for i, amount in enumerate(amounts):
            entry = tag['#'+str(i)]
            if int(entry.get('Cnt', amount)) != amount:
                raise ValueError('Disk stack count mismatch')
            fluid = 'FluidName' in entry
            key = entry['FluidName' if fluid else 'id']
            counts['diskFluidUnits' if fluid else 'diskItems'] += amount
            slots.append(n.Compound({
                'Disk': n.String(disk_name), 'Slot': n.Int(i), 'Name': n.String(str(key)),
                'Damage': n.Int(int(entry.get('Damage', 0))), 'Amount': n.Long(amount),
                'Fluid': n.Byte(fluid), 'Tagged': n.Byte('tag' in entry or 'ForgeCaps' in entry),
            }))
    return slots


def import_drives(destinations, counts):
    for _, destination in destinations:
        drives = n.List[n.Compound]()
        for file in sorted((destination/'recovery').glob('r.*.*.nbt')):
            for tile in n.load(file)['BlockEntities']:
                if tile.get('id') != 'appliedenergistics2:drive':
                    continue
                slots = drive_slots(tile, counts)
                drives.append(n.Compound({**{k: tile[k] for k in 'xyz'}, 'Slots': slots}))
        if drives:
            (destination/'data').mkdir(exist_ok=True)
            n.File({'data': n.Compound({'Drives': drives}), 'DataVersion': n.Int(3700)}).save(
                destination/'data/artemis_drives.dat', gzipped=True)


def save_records(output, records):
    if not records:
        return
    directory = output.parent.parent/'recovery'
    directory.mkdir(exist_ok=True)
    n.File({'BlockEntities': records}).save(directory/(output.stem+'.nbt'), gzipped=True)


def quest_history(source, stage, players, counts):
    directory = source/'betterquesting'
    progress = {key: {} for key in players}
    if not directory.is_dir():
        return progress
    db = json.loads((directory/'QuestDatabase.json').read_text())
    saved = json.loads((directory/'QuestProgress.json').read_text())
    target = pack_root(stage)/'advancements/quests'
    target.mkdir(parents=True)
    quests = {}
    trigger = {'criteria': {'recorded': {'trigger': 'minecraft:impossible'}}}

    def record(owner, name, timestamp):
        if owner not in progress or name in progress[owner]:
            raise ValueError('Unmatched or duplicate quest completion')
        date = datetime.fromtimestamp(timestamp/1000, timezone.utc).strftime('%Y-%m-%d %H:%M:%S %z')
        progress[owner][name] = {'criteria': {'recorded': date}, 'done': True}

    def advancement(key, title, parent=None):
        display = {'icon': {'item': 'minecraft:book'}, 'title': {'text': title},
                   'description': {'text': 'Recovered quest history'}, 'show_toast': False,
                   'announce_to_chat': False}
        entry = dict(trigger, display=display)
        if parent:
            entry['parent'] = 'artemis:quests/'+parent
        else:
            display['background'] = 'minecraft:textures/block/stone.png'
        (target/(key+'.json')).write_text(json.dumps(entry))

    advancement('root', 'Artemis quest history')
    lines = {}
    for line in db.get('questLines:9', {}).values():
        key = 'line_'+str(int(line['lineID:3']))
        advancement(key, line['properties:10']['betterquesting:10']['name:8'], 'root')
        for quest in line['quests:9'].values():
            lines.setdefault(quest['id:3'], key)
    for quest in db['questDatabase:9'].values():
        qid = int(quest['questID:3'])
        if qid in quests:
            raise ValueError('Duplicate quest definition')
        key = 'q_'+str(qid)
        quests[qid] = key
        advancement(key, quest['properties:10']['betterquesting:10']['name:8'], lines.get(qid, 'root'))
    counts['questDefinitions'] = len(quests)
    claims = []
    for quest in saved['questProgress:9'].values():
        qid = int(quest['questID:3'])
        key = quests[qid]
        for done in quest['completed:9'].values():
            user = str(uuid.UUID(done['uuid:8']))
            stamp = int(done['timestamp:4'])
            record(user, 'artemis:quests/'+key, stamp)
            for parent in {'root', lines.get(qid, 'root')}:
                path = 'artemis:quests/'+parent
                if path not in progress[user]:
                    record(user, path, stamp)
            claimed = bool(done['claimed:1'])
            counts['claimedQuests' if claimed else 'unclaimedQuests'] += 1
            claims.append(dict(player=user, quest=qid, claimed=claimed, timestamp=stamp))
    (stage/'recovery/claims.json').write_text(json.dumps(claims))
    return progress


def migrate_profiles(source, stage, clean_stack):
    counts = Counter()
    players = {}
    for path in sorted((source/'playerdata').glob('*.dat')):
        profile = n.load(path)
        identity = uuid.UUID(path.stem)
        bits = (int(profile['UUIDMost']) << 64) | (int(profile['UUIDLeast']) & ((1 << 64)-1))
        if (identity.version != 4 or identity.int != bits % (1 << 128)
                or int(profile['DataVersion']) != 1343 or int(profile['Dimension']) != 0):
            raise ValueError('Expected matching online 1.12.2 Overworld player')
        players[str(identity)] = profile
    private = stage/'recovery'
    private.mkdir(exist_ok=True)
    # Preserve all omitted tags, claims, party data and nested inventory payloads privately.
    for name in ('playerdata', 'betterquesting', 'advancements', 'stats', 'EnderStorage', 'minecolonies',
                 'opencomputers', 'computer', 'AE2'):
        if (source/name).is_dir():
            shutil.copytree(source/name, private/name)
    completions = quest_history(source, stage, players, counts)
    (stage/'playerdata').mkdir()
    (stage/'advancements').mkdir()
    for identity, profile in players.items():
        # Copy the safe player fields, excluding attributes, effects and Forge capabilities.
        fields = ('UUIDMost UUIDLeast DataVersion Pos Rotation Dimension Health Air foodLevel foodSaturationLevel '
                  'foodExhaustionLevel SelectedItemSlot SpawnX SpawnY SpawnZ SpawnForced XpP XpLevel XpTotal XpSeed '
                  'Score OnGround AbsorptionAmount').split()
        player = n.File({k: profile[k] for k in fields if k in profile})
        player['playerGameType'] = n.Int(0)
        player['Motion'] = n.List[n.Double]([0, 0, 0])
        for key in ('Inventory', 'EnderItems'):
            stacks = n.List[n.Compound]()
            for stack in profile.get(key, []):
                counts['playerStacks'] += 1
                if stack.get('id') == 'questbook:itemquestbook':
                    page = 'Recovered quests are in Advancements under Artemis quest history. Rewards are not issued again.'
                    stack['id'] = n.String('minecraft:written_book')
                    stack['Damage'] = n.Short(0)
                    stack['tag'] = n.Compound({'title': n.String('Artemis quest history'), 'author': n.String('Artemis'),
                                               'pages': n.List[n.String]([json.dumps({'text': page})])})
                    counts['questBooks'] += 1
                if clean_stack(stack, counts):
                    stacks.append(stack)
            player[key] = stacks
            counts['importedStacks'] += len(stacks)
        player.save(stage/'playerdata'/(identity+'.dat'), gzipped=True)
        (stage/'advancements'/(identity+'.json')).write_text(json.dumps(
            dict(completions[identity], DataVersion=3700)))
        counts['players'] += 1
    if counts['playerStacks'] != counts['importedStacks'] + counts['quarantinedStacks']:
        raise ValueError('Inventory accounting failure')
    return dict(counts)


def migrate_claims(source, stage):
    """Resolve current membership from FTB player records. Invitations and alliances don't grant ownership."""
    ftb = source/'data/ftb_lib'
    if not ftb.is_dir():
        return {}
    teams = {str(n.load(f)['ID']): [] for f in (ftb/'teams').glob('*.dat')}
    for f in (ftb/'players').glob('*.dat'):
        profile = n.load(f)
        owner = str(uuid.UUID(str(profile['UUID'])))
        team = str(profile.get('TeamID', ''))
        if team in teams:
            if not (source/'playerdata'/(owner+'.dat')).is_file():
                raise ValueError('Missing team member profile')
            teams[team].append(owner)
    claims = {}
    orphaned = set()
    records = 0
    for f in (ftb/'teams/claimedchunks').glob('*.dat'):
        for dim, chunks in n.load(f)['ClaimedChunks'].items():
            if dim != '0' and chunks:
                raise ValueError('Unexpected claim dimension')
            for chunk in chunks:
                records += 1
                pos = (int(chunk['x']), int(chunk['z']))
                if f.stem not in teams:
                    orphaned.add(pos)
                elif claims.setdefault(pos, f.stem) != f.stem:
                    raise ValueError('Conflicting active claims')
    if orphaned - claims.keys():
        raise ValueError('Orphaned claims have no current owner')
    recovery = stage/'recovery'
    recovery.mkdir(exist_ok=True)
    shutil.copytree(ftb, recovery/'ftb_lib')
    result = {'teams': len(teams), 'records': records, 'memberships': sum(map(len, teams.values())),
              'uniqueClaims': len(claims)}
    data = [dict(x=x, z=z, members=teams[team]) for (x, z), team in sorted(claims.items())]
    (recovery/'claims-overworld.json').write_text(json.dumps(data))
    return result


def check_coverage(source, world, report):
    """Compare every original occupied region slot and original UUID to the rehearsal."""
    import struct
    trees = {'': '', 'DIM-1': 'DIM-1', 'DIM1': 'DIM1'}
    trees.update({k: 'dimensions/artemis/'+v for k, v in EXTRA.items() if (source/k/'region').is_dir()})
    counts = Counter()
    for name, destination in trees.items():
        for file in (source/name/'region').glob('r.*.*.mca'):
            with file.open('rb') as old, (world/destination/'region'/file.name).open('rb') as new:
                before = struct.unpack('>1024I', old.read(4096))
                after = struct.unpack('>1024I', new.read(4096))
            if any(a and not b for a, b in zip(before, after)):
                raise ValueError('Missing occupied region slot')
            counts['regions'] += 1
            counts['chunks'] += sum(bool(a) for a in before)
            if name in EXTRA:
                counts['customChunks'] += sum(bool(a) for a in before)
    if counts['customChunks']:
        upgraded = json.loads((world/'custom-upgrade.json').read_text())
        if upgraded['chunks'] != counts['customChunks']:
            raise ValueError('Incomplete custom dimension upgrade')
    if len(trees) != report['regionTrees'] or any(report[k] != counts[k] for k in ('regions','chunks')):
        raise ValueError('Source coverage changed')
    private = world/'recovery'
    for file in (source/'playerdata').glob('*.dat'):
        if (private/'playerdata'/file.name).read_bytes() != file.read_bytes():
            raise ValueError('Player recovery record mismatch')
        original = n.load(file)
        player = n.load(world/'playerdata'/file.name)
        if any(original.get(k) != player.get(k) for k in ('UUIDMost','UUIDLeast','XpLevel','XpTotal')):
            raise ValueError('Staged identity or experience mismatch')
        for key in ('Inventory', 'EnderItems'):
            slots = {int(i['Slot']) for i in original.get(key, [])}
            for stack in player.get(key, []):
                slots.remove(int(stack['Slot']))
                counts['importedStacks'] += 1
            counts['quarantinedStacks'] += len(slots)
        counts['players'] += 1
    if (private/'claims.json').is_file():
        profiles = {}
        for entry in json.loads((private/'claims.json').read_text()):
            user = str(uuid.UUID(entry['player']))
            if user not in profiles:
                profiles[user] = json.loads((world/'advancements'/(user+'.json')).read_text())
            if not profiles[user]['artemis:quests/q_'+str(int(entry['quest']))]['done']:
                raise ValueError('Missing quest completion')
            counts['claimedQuests' if entry['claimed'] else 'unclaimedQuests'] += 1
    for key in ('players','importedStacks','quarantinedStacks','claimedQuests','unclaimedQuests'):
        if report['profiles'].get(key, 0) != counts[key]:
            raise ValueError('Staged profile totals differ')
    return dict(counts, regionTrees=len(trees))


def audit_profiles(source, world, root):
    """Join only by UUID. Extracted login evidence may contain unrelated or historical names."""
    import hashlib
    import re
    import tempfile

    evidence = {}

    def record(identity, name, kind):
        if not re.fullmatch(r'[A-Za-z0-9_]{1,16}', name):
            raise ValueError('Unexpected username')
        names = evidence.setdefault(str(uuid.UUID(identity)), {})
        names.setdefault(name, set()).add(kind)

    for filename in ('usernamecache.json', 'usercache.json'):
        path = source.parent/filename
        if path.exists():
            data = json.loads(path.read_text())
            pairs = data.items() if isinstance(data, dict) else ((a['uuid'], a['name']) for a in data)
            for identity, name in pairs:
                record(identity, name, filename)
    logs = root/'login-evidence.txt'
    if logs.exists():
        for line in logs.read_text().splitlines():
            match = re.fullmatch(r'UUID of player (\w+) is ([a-fA-F0-9-]{36})', line)
            if not match:
                raise ValueError('Expected extracted login evidence only')
            record(match[2], match[1], 'server log')

    def read(name):
        path = world/'recovery'/name
        return json.loads(path.read_text()) if path.exists() else []

    teams = {}
    for path in (source/'data/ftb_lib/players').glob('*.dat'):
        player = n.load(path)
        teams[str(uuid.UUID(str(player['UUID'])))] = str(player.get('TeamID', ''))
    quests, claims = read('claims.json'), read('claims-overworld.json')
    profiles = []
    counts = Counter()

    def describe(item):
        return dict(id=str(item['id']), count=int(item['Count']), damage=int(item.get('Damage', 0)),
                    tagged='tag' in item)

    for path in sorted((source/'playerdata').glob('*.dat')):
        key = str(uuid.UUID(path.stem))
        original = n.load(path)
        staged = n.load(world/'playerdata'/path.name)
        names = {k: sorted(v) for k, v in evidence.get(key, {}).items()}
        counts['named'] += bool(names)
        counts['logEvidence'] += any('server log' in kinds for kinds in names.values())
        counts['multipleNames'] += len(names) > 1
        slots = []
        for bag in ('Inventory', 'EnderItems'):
            items = {int(i['Slot']): i for i in staged.get(bag, [])}
            for item in original.get(bag, []):
                slot = int(item['Slot'])
                target = items.pop(slot, None)
                status = 'archived' if target is None else 'imported'
                counts[status] += 1
                slots.append(dict(container=bag, slot=slot, original=describe(item), status=status,
                                  staged=describe(target) if target is not None else None))
            if items:
                raise ValueError('Unexpected staged inventory slots')
        profiles.append(dict(uuid=key, names=names, sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                             dimension=int(original['Dimension']), position=list(map(float, original['Pos'])),
                             level=int(original['XpLevel']), totalXp=int(original['XpTotal']),
                             team=teams.get(key), chunks=sum(key in row['members'] for row in claims),
                             quests=[q for q in quests if q['player'] == key], slots=slots))
    if not profiles:
        raise ValueError('No profiles')
    counts['profiles'] = len(profiles)
    by_name = {}
    for profile in profiles:
        for name in profile['names']:
            by_name.setdefault(name.casefold(), set()).add(profile['uuid'])
    counts['sharedNames'] = sum(len(keys) > 1 for keys in by_name.values())
    directory = root/'profile-audit'
    directory.mkdir(exist_ok=True, mode=0o700)
    if directory.is_symlink():
        raise ValueError('Unsafe audit destination')

    def write(filename, data):
        with tempfile.NamedTemporaryFile(dir=directory, mode='w', delete=False) as out:
            out.write(data)
        (directory/out.name).replace(directory/filename)

    rows = ['# Private Artemis profile audit', '',
            'Names are observations by UUID. Imported slots may have changed items or metadata.', '',
            '| Names | UUID and record | Log | Level | Imported | Archived | Quests | Unclaimed | Chunks |',
            '|---|---|---|---:|---:|---:|---:|---:|---:|']
    for profile in profiles:
        key = profile['uuid']
        names = profile['names']
        shared = {name: sorted(by_name[name.casefold()] - {key}) for name in names
                  if len(by_name[name.casefold()]) > 1}
        profile['sharedNames'] = shared
        write(key+'.json', json.dumps(profile, indent=2)+'\n')
        labels = [name+' (shared)' if name in shared else name for name in names]
        logged = any('server log' in kinds for kinds in names.values())
        archived = sum(i['status'] == 'archived' for i in profile['slots'])
        done = profile['quests']
        rows.append(f"| {', '.join(labels) or 'Unknown'} | [{key}]({key}.json) | {'yes' if logged else 'no'} "
                    f"| {profile['level']} | {len(profile['slots'])-archived} | {archived} | {len(done)} "
                    f"| {sum(not q['claimed'] for q in done)} | {profile['chunks']} |")
    write('index.md', '\n'.join(rows)+'\n')
    return dict(counts)
