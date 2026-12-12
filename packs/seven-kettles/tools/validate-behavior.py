#!/usr/bin/env python3
"""Validate authoritative Seven Kettles hierarchical encounter event traces."""
import argparse
import hashlib
import json
import math
from pathlib import Path

VARIANTS = ('reedwife', 'tallow_aunt', 'briar_midwife', 'glass_widow',
            'bellweather', 'housewalker', 'mother_midnight')
EDGES = {
    'tell_started': ({'READY', 'TRANSITION'}, 'WINDUP'),
    'warning': ({'WINDUP'}, 'WARNING'),
    'reveal': ({'WARNING'}, 'COUNTER_WINDOW'),
    'release': ({'COUNTER_WINDOW'}, 'RECOVERY'),
    'counter_success': ({'COUNTER_WINDOW'}, 'WARD_OPEN'),
    'recovered': ({'RECOVERY'}, 'READY'),
    'ward_expired': ({'WARD_OPEN'}, 'READY'),
    'phase_advanced': ({'WARD_OPEN'}, 'TRANSITION'),
}
SCHOOL_EFFECTS = {
    'reedwife': {'alchemy_brew', 'alchemy_slowness', 'alchemy_poison', 'alchemy_weakness', 'alchemy_harming'},
    'tallow_aunt': {'candle_fire'}, 'briar_midwife': {'nature_root'},
    'glass_widow': {'lunar_illusion'}, 'bellweather': {'blood_siphon'},
    'housewalker': {'house_footfall'}, 'mother_midnight': {'cosmic_wax', 'cosmic_bell', 'cosmic_dawn'},
}
EFFECTS = {'effect', 'release', 'counter_success', 'projectile_launch', 'projectile_hit',
           'throw_release', 'projectile_release', 'throw', 'heal', 'siphon', 'root', 'footfall', 'phase_advanced'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_events(path):
    events = []
    for line_number, line in enumerate(path.read_text().splitlines(), 1):
        marked = 'SK_EVENT ' in line
        if marked:
            line = line.split('SK_EVENT ', 1)[1]
        elif not line.startswith('{'):
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f'Invalid event JSON at line {line_number}') from error
        require(isinstance(row, dict), f'Non-object event at line {line_number}')
        if marked or 'eventSequence' in row:
            require(row.get('schema') == 1, f'Unsupported event schema at line {line_number}')
            events.append(row)
    require(events, 'No structured behavior events found')
    return events


def validate(events, *, all_variants=False, counters=False, boss_phases=False, terminal=False, school_effects=False, motion=False, applied_effects=False, ward_expiry=False):
    encounters = {}
    coverage = {variant: set() for variant in VARIANTS}
    outcomes = {variant: {} for variant in VARIANTS}
    moved = {variant: 0 for variant in VARIANTS}
    boss_events = {phase: set() for phase in range(3)}
    boss_applied = set()
    for row in events:
        key = row.get('encounter')
        require(isinstance(key, str) and key, 'Missing encounter identity')
        variant = row.get('variant')
        require(variant in VARIANTS, f'Unknown witch variant: {variant}')
        event = row.get('event')
        require(isinstance(event, str) and event, 'Missing event name')
        sequence, tick = row.get('eventSequence'), row.get('tick')
        require(type(sequence) is int and sequence > 0, 'Invalid event sequence')
        require(type(tick) is int and tick >= 0, 'Invalid world tick')
        state = row.get('state', {})
        life, combat, ward, phase = (state.get(k) for k in ('lifecycle', 'combat', 'ward', 'phase'))
        require(life in {'ACTIVE', 'FROZEN', 'TERMINAL'}, 'Invalid lifecycle state')
        require(combat in {'READY', 'WINDUP', 'WARNING', 'COUNTER_WINDOW', 'RECOVERY',
                           'WARD_OPEN', 'TRANSITION', 'FROZEN', 'TERMINAL'}, 'Invalid combat state')
        require(ward in {'UNWARDED', 'SHIELDED', 'OPEN'}, 'Invalid ward state')
        require(type(phase) is int and 0 <= phase <= 2, 'Invalid phase')
        require(variant == 'mother_midnight' or phase == 0, 'Only Mother Midnight has later phases')
        require((life == 'FROZEN') == (combat == 'FROZEN'), 'Frozen parent/child mismatch')
        require((life == 'TERMINAL') == (combat == 'TERMINAL'), 'Terminal parent/child mismatch')
        if life == 'ACTIVE':
            require(ward == ('UNWARDED' if variant == 'reedwife' else 'OPEN' if combat == 'WARD_OPEN' else 'SHIELDED'),
                    'Ward disagrees with active combat state')
        position = row.get('position')
        if motion or position is not None:
            require(isinstance(position, dict) and all(type(position.get(axis)) in (int, float) and math.isfinite(position[axis]) for axis in ('x', 'y', 'z')), 'Invalid event position')
        movement = row.get('movement')
        if event == 'movement':
            require(life == 'ACTIVE' and isinstance(movement, dict), 'Movement under inactive lifecycle or missing movement data')
            require(type(movement.get('target')) is int, 'Missing movement target')
            for vector in ('requested', 'actual'):
                require(isinstance(movement.get(vector), dict) and all(type(movement[vector].get(axis)) in (int, float) and math.isfinite(movement[vector][axis]) for axis in ('x', 'y', 'z')), 'Invalid movement vector')
            if any(abs(movement['actual'][axis]) > 1e-6 for axis in ('x', 'y', 'z')):
                moved[variant] += 1
        prior = encounters.get(key)
        if prior:
            require(prior['variant'] == variant, 'Variant changed within encounter')
            require(sequence == prior['sequence'] + 1, 'Event sequence gap, duplicate or reordering')
            require(tick >= prior['tick'], 'World ticks went backwards')
            before = prior['state']
            changed = before != state
            require(not changed or row.get('previousState') == before, 'Missing/mismatched previousState')
            if row.get('previousState') is not None:
                require(row['previousState'] == before, 'Incorrect previousState')
            if before['lifecycle'] == 'TERMINAL':
                require(not changed and event not in EFFECTS and event not in EDGES,
                        'Behavior executed after terminal state')
            if event in EDGES:
                allowed, after = EDGES[event]
                require(before['lifecycle'] == 'ACTIVE' and life == 'ACTIVE', 'Combat transition under inactive parent')
                require(before['combat'] in allowed and combat == after, f'Illegal transition for {event}')
            elif event in {'death', 'removed'}:
                require(life == 'TERMINAL', 'Terminal event did not terminate encounter')
            else:
                require(not changed, f'Unrecognized state transition: {event}')
            if event == 'phase_advanced':
                require(variant == 'mother_midnight' and phase == before['phase'] + 1,
                        'Invalid boss phase advancement')
            else:
                require(phase == before['phase'], 'Phase changed without phase_advanced')
        else:
            require(sequence == 1, 'Trace begins midway through encounter')
            require(event == 'start', 'Encounter must begin with start')
            require(combat in {'READY', 'FROZEN'} and phase == 0, 'Invalid initial state')
        if event in {'warning', 'reveal', 'release', 'counter_success', 'recovered'}:
            require(prior is not None and row.get('tellStart') == prior.get('tellStart'), 'tellStart changed during cast')
            begin = row.get('tellStart')
            require(type(begin) is int, 'Missing authoritative tellStart')
            elapsed = tick - begin
            minimum = {'warning': 4, 'reveal': 20, 'release': 60, 'recovered': 80}.get(event, 20)
            require(elapsed >= minimum, f'{event} emitted too early')
            if event == 'counter_success':
                require(elapsed < 60, 'Counter accepted outside counter window')
        if event == 'counter_success':
            require(variant != 'reedwife', 'Unwarded Reedwife cannot accept a counter')
            require(row.get('wardUntil') == tick + 160, 'Counter opened incorrect ward duration')
        if event == 'ward_expired':
            until = prior.get('wardUntil') if prior else None
            require(type(until) is int and until > 0 and tick >= until, 'Ward expired too early')
        if event in EFFECTS:
            require(life == 'ACTIVE', 'Side effect under inactive lifecycle')
        effect = row.get('effect')
        if effect is not None:
            require(isinstance(effect, dict) and effect.get('kind') in SCHOOL_EFFECTS[variant], 'Effect belongs to wrong school')
            require(type(effect.get('target')) is int, 'Missing effect target entity')
            require(effect.get('outcome') in {'launched', 'applied', 'resisted', 'immune', 'preview', 'miss'}, 'Invalid effect outcome')
            amount = effect.get('amount')
            require(type(amount) in (int, float) and math.isfinite(amount) and amount >= 0, 'Invalid effect amount')
            if variant == 'mother_midnight':
                require(effect['kind'] == ('cosmic_wax', 'cosmic_bell', 'cosmic_dawn')[phase], 'Effect disagrees with boss phase')
            label = effect['kind'] + ':' + effect['outcome']
            outcomes[variant][label] = outcomes[variant].get(label, 0) + 1
            if variant == 'mother_midnight' and effect['outcome'] == 'applied':
                boss_applied.add(phase)
        if event in {'effect', 'heal', 'projectile_launch'}:
            require(effect is not None, 'Missing structured effect outcome')
        coverage[variant].add(event)
        if variant == 'mother_midnight':
            boss_events[phase].add(event)
        encounters[key] = {'variant': variant, 'state': dict(state), 'sequence': sequence, 'tick': tick,
                           'wardUntil': row.get('wardUntil'), 'tellStart': row.get('tellStart')}
    if all_variants:
        for variant in VARIANTS:
            require({'start', 'tell_started', 'warning', 'reveal', 'release', 'recovered'} <= coverage[variant],
                    f'Incomplete attack cycle coverage: {variant}')
    if counters:
        for variant in VARIANTS[1:]:
            require('counter_success' in coverage[variant], f'Missing counter coverage: {variant}')
    if boss_phases:
        require(any(r['variant'] == 'mother_midnight' and r['state']['phase'] == 2 for r in encounters.values()),
                'Missing third boss phase')
        for phase in range(3):
            require({'tell_started', 'warning', 'reveal', 'counter_success'} <= boss_events[phase],
                    f'Missing complete boss counter path for phase {phase}')
    if ward_expiry:
        for variant in VARIANTS[1:]:
            require({'ward_expired', 'counter_miss'} <= coverage[variant], f'Missing live ward expiry/rejection: {variant}')
    if applied_effects:
        for variant in VARIANTS:
            require(any(key.endswith(':applied') for key in outcomes[variant]), f'Missing applied school effect: {variant}')
        if boss_phases:
            require(boss_applied == {0, 1, 2}, 'Missing applied effects across all boss phases')
    if motion:
        for variant in VARIANTS:
            require(moved[variant] > 0, f'Missing resolved movement: {variant}')
    if school_effects:
        for variant in VARIANTS:
            require(outcomes[variant], f'Missing school effect outcomes: {variant}')
    if terminal:
        for variant in VARIANTS:
            require(any(r['variant'] == variant and r['state']['lifecycle'] == 'TERMINAL' for r in encounters.values()),
                    f'Missing terminal coverage: {variant}')
    return {'schema': 1, 'valid': True, 'events': len(events), 'encounters': len(encounters),
            'coverage': {key: sorted(value) for key, value in coverage.items()}, 'effectOutcomes': outcomes, 'resolvedMovementSamples': moved,
            'bossPhaseEvents': {str(key): sorted(value) for key, value in boss_events.items()},
            'bossAppliedPhases': sorted(boss_applied),
            'required': {'allVariants': all_variants, 'counters': counters, 'bossPhases': boss_phases, 'terminal': terminal, 'schoolEffects': school_effects, 'motion': motion, 'appliedEffects': applied_effects, 'wardExpiry': ward_expiry}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trace', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--require-all-variants', action='store_true')
    parser.add_argument('--require-counters', action='store_true')
    parser.add_argument('--require-boss-phases', action='store_true')
    parser.add_argument('--require-terminal', action='store_true')
    parser.add_argument('--require-school-effects', action='store_true')
    parser.add_argument('--require-motion', action='store_true')
    parser.add_argument('--require-applied-effects', action='store_true')
    parser.add_argument('--require-ward-expiry', action='store_true')
    args = parser.parse_args()
    report = validate(load_events(args.trace), all_variants=args.require_all_variants,
                      counters=args.require_counters, boss_phases=args.require_boss_phases,
                      terminal=args.require_terminal, school_effects=args.require_school_effects, motion=args.require_motion, applied_effects=args.require_applied_effects, ward_expiry=args.require_ward_expiry)
    report['traceSha256'] = hashlib.sha256(args.trace.read_bytes()).hexdigest()
    report['evidence'] = 'authoritative server trace; does not establish client rendering or collision'
    if args.output:
        args.output.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
