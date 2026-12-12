#!/usr/bin/env python3
"""Validate actual school effects on the owned dojo Survival participant.

Uses an isolated test account, changes its health/status/position and leaves it
Creative after testing. Briar/Bell receive a recorded 10% health deficit fixture
so successful healing can be observed. Does not award or forge progression.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import time
from rcon import run

spec = importlib.util.spec_from_file_location('behavior', Path(__file__).with_name('probe-behavior.py'))
behavior = importlib.util.module_from_spec(spec)
spec.loader.exec_module(behavior)
TOOLS = (None, 'snuffer', 'unpicker', 'trueglass', 'mute_bobbin', 'hobble', 'dawn_spindle')
HEALTH = (26, 40, 56, 76, 104, 144, 320)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--player', default='KettleTester')
    args = parser.parse_args()
    if not re.fullmatch('[a-zA-Z0-9_]{1,16}', args.player):
        parser.error('Invalid player')
    root, out = args.run.resolve(), args.output.resolve()
    out.mkdir()
    log = root / 'server/logs/latest.log'
    offset = log.stat().st_size
    request = root / 'client/dojocapture/request.txt'
    results = {}

    def command(*commands):
        return list(run(root, commands))

    def as_player(command):
        return f'execute as {args.player} run {command}'

    def status(tier):
        value = command(f'witchdojo status {tier}')[0]
        return behavior.fields(value)

    def events(encounter):
        return [row for row in behavior.read_events(log, offset) if row['encounter'] == encounter]

    def position(tier, phase=0):
        # The boss bell phase has a safe central lane; use its actual danger ring.
        x = tier * 28 + .5 + (3 if tier == 7 and phase == 1 else 0)
        z = 6.5 if tier in (1, 2, 4) else 2.5
        return f'tp {args.player} {x} 72.02 {z}'

    def heal_player():
        command(f'effect clear {args.player}', f'effect give {args.player} minecraft:instant_health 1 10 true')

    try:
        for tier, variant in enumerate(behavior.WITCHES, 1):
            command(*(f'witchdojo reset {number}' for number in range(1, 8)))
            command(f'gamemode creative {args.player}', as_player(f'witchdojo view {tier}'))
            if tier > 1:
                command(f'item replace entity {args.player} weapon.mainhand with seven_kettles:{TOOLS[tier-1]}')
            started = command(as_player(f'witchdojo start {tier}'))[0]
            state = behavior.fields(started)
            if 'encounter' not in state:
                raise ValueError(f'Could not start {variant}: {started}')
            encounter = state['encounter']
            fixture = None
            if tier in (3, 5):
                fixture = HEALTH[tier - 1] * .9
                command(f'data merge entity {encounter} {{Health:{fixture}f}}')
            command(position(tier), f'gamemode survival {args.player}')
            heal_player()
            phases = []
            for phase in range(3 if tier == 7 else 1):
                command(position(tier, phase))
                heal_player()
                deadline = time.monotonic() + 18
                while time.monotonic() < deadline:
                    rows = events(encounter)
                    applied = [row for row in rows if row['event'] == 'effect'
                               and row['state']['phase'] == phase and row.get('effect', {}).get('outcome') == 'applied']
                    if applied:
                        break
                    time.sleep(.08)
                else:
                    raise TimeoutError(f'{variant} phase {phase}: no applied school effect')
                observation = command(f'data get entity {args.player} Health', f'data get entity {args.player} active_effects', f'data get entity {args.player} Fire', f'data get entity {args.player} Motion')
                phases.append({'phase': phase, 'effects': applied, 'playerNbt': observation})
                print(variant, phase, [(r['effect']['kind'], r['effect']['amount']) for r in applied], flush=True)
                if tier == 7 and phase < 2:
                    # Counter the next tell through the reference client's actual block interaction packet.
                    heal_player()
                    deadline = time.monotonic() + 20
                    while time.monotonic() < deadline:
                        now = status(tier)
                        if now.get('state') == 'counter_window' and 24 <= int(now['tick']) - int(now['start']) < 45:
                            if request.exists():
                                raise ValueError('A reference request is already pending')
                            pending = request.with_suffix('.pending');pending.write_text(f'counter {tier}\n');pending.rename(request)
                            break
                        time.sleep(.06)
                    else:
                        raise TimeoutError('Boss did not reach next counter window')
                    deadline = time.monotonic() + 3
                    while status(tier).get('state') != 'ward_open':
                        if time.monotonic() > deadline:
                            raise TimeoutError('Boss counter packet was not accepted')
                        time.sleep(.05)
                    answer = command(f'damage {encounter} 500 minecraft:player_attack by {args.player}')[0]
                    if 'Applied' not in answer or status(tier).get('phase') != str(phase + 2):
                        raise ValueError(f'Boss phase did not advance through actual counter: {answer}')
            healing = [row for row in events(encounter) if row['event'] == 'heal']
            if fixture is not None and not any(row['effect']['amount'] > 0 for row in healing):
                raise ValueError(f'{variant}: actual healing was not observed')
            results[variant] = {'encounter': encounter, 'phases': phases, 'healthDeficitFixture': fixture,
                                'healing': healing}
            command(f'witchdojo reset {tier}', f'gamemode creative {args.player}')
    finally:
        command(f'gamemode creative {args.player}', f'effect clear {args.player}',
                f'effect give {args.player} minecraft:instant_health 1 10 true')
        rows = behavior.read_events(log, offset)
        (out/'effect-trace.jsonl').write_text(''.join(json.dumps(row)+'\n' for row in rows))
        jar = root/'server/mods/seven-kettles-dojo-0.1.0.jar'
        (out/'effects.json').write_text(json.dumps({'schema': 1, 'results': results,
             'jarSha256': hashlib.sha256(jar.read_bytes()).hexdigest(),
             'fixture': 'Survival KettleTester; Briar/Bell start 10% injured; no resistance or Creative immunity'}, indent=2)+'\n')


if __name__ == '__main__':
    main()
