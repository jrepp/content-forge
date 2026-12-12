#!/usr/bin/env python3
"""Negative controls for independent behavior trace validation (no JVM needed)."""
import copy
import importlib.util
from pathlib import Path
import unittest
import tempfile

spec = importlib.util.spec_from_file_location('validator', Path(__file__).with_name('validate-behavior.py'))
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


def cycle(variant='reedwife', counter=False):
    rows = []
    phase = 0
    def append(event, tick, combat):
        state = {'lifecycle': 'ACTIVE', 'combat': combat,
                 'ward': 'UNWARDED' if variant == 'reedwife' else 'OPEN' if combat == 'WARD_OPEN' else 'SHIELDED',
                 'phase': phase}
        row = {'schema': 1, 'encounter': variant, 'variant': variant, 'eventSequence': len(rows) + 1,
               'tick': tick, 'tellStart': 10, 'wardUntil': 195, 'event': event, 'state': state}
        if rows and rows[-1]['state'] != state:
            row['previousState'] = copy.deepcopy(rows[-1]['state'])
        rows.append(row)
    append('start', 0, 'READY')
    append('tell_started', 10, 'WINDUP')
    append('warning', 14, 'WARNING')
    append('reveal', 30, 'COUNTER_WINDOW')
    if counter:
        append('counter_success', 35, 'WARD_OPEN')
        append('ward_expired', 195, 'READY')
    else:
        append('release', 70, 'RECOVERY')
        append('recovered', 90, 'READY')
    return rows


class BehaviorValidation(unittest.TestCase):
    def rejects(self, rows, message):
        with self.assertRaisesRegex(ValueError, message):
            v.validate(rows)

    def test_all_seven_attack_cycles(self):
        rows = sum((cycle(name) for name in v.VARIANTS), [])
        self.assertTrue(v.validate(rows, all_variants=True)['valid'])

    def test_all_six_counter_paths(self):
        rows = sum((cycle(name, counter=True) for name in v.VARIANTS[1:]), [])
        self.assertTrue(v.validate(rows, counters=True)['valid'])

    def test_gap_duplicate_and_tick_reversal(self):
        for field, value, message in [('eventSequence', 7, 'sequence'), ('tick', 1, 'backwards')]:
            rows = cycle(); rows[-1][field] = value
            self.rejects(rows, message)

    def test_missing_release(self):
        rows = cycle(); del rows[-2]; rows[-1]['eventSequence'] -= 1
        rows[-1]['previousState'] = copy.deepcopy(rows[-2]['state'])
        self.rejects(rows, 'Illegal transition')

    def test_early_release(self):
        rows = cycle(); rows[-2]['tick'] = 69
        self.rejects(rows, 'too early')

    def test_late_counter(self):
        rows = cycle('bellweather', counter=True); rows[-2]['tick'] = 70
        self.rejects(rows, 'outside counter window')

    def test_unwarded_school_cannot_accept_counter(self):
        self.rejects(cycle('reedwife', counter=True), 'cannot accept a counter')

    def test_counter_must_open_full_ward_duration(self):
        rows = cycle('bellweather', counter=True); rows[-2]['wardUntil'] = 196
        self.rejects(rows, 'incorrect ward duration')

    def test_release_after_counter(self):
        rows = cycle('bellweather', counter=True)[:-1]
        state = dict(rows[-1]['state'], combat='RECOVERY', ward='SHIELDED')
        rows.append(dict(rows[-1], eventSequence=6, tick=70, event='release', state=state,
                         previousState=copy.deepcopy(rows[-1]['state'])))
        self.rejects(rows, 'Illegal transition')

    def test_frozen_parent_cannot_attack(self):
        rows = cycle()[:1]; rows[0]['state'].update(lifecycle='FROZEN', combat='FROZEN')
        rows.append(dict(rows[0], eventSequence=2, tick=10, event='projectile_launch'))
        self.rejects(rows, 'inactive lifecycle')

    def test_terminal_parent_cannot_restart(self):
        rows = cycle(); before = copy.deepcopy(rows[-1]['state'])
        state = dict(before, lifecycle='TERMINAL', combat='TERMINAL')
        rows.append(dict(rows[-1], eventSequence=7, tick=91, event='death', state=state, previousState=before))
        rows.append(dict(rows[-1], eventSequence=8, tick=92, event='projectile_hit', previousState=state))
        self.rejects(rows, 'after terminal state')

    def test_missing_previous_state(self):
        rows = cycle(); del rows[1]['previousState']
        self.rejects(rows, 'previousState')

    def test_ward_disagrees_with_child(self):
        rows = cycle('bellweather'); rows[1]['state']['ward'] = 'OPEN'
        self.rejects(rows, 'Ward disagrees')

    def test_phase_only_boss_and_explicit_event(self):
        rows = cycle(); rows[-1]['state']['phase'] = 1
        self.rejects(rows, 'Only Mother')
        rows = cycle('mother_midnight'); rows[-1]['state']['phase'] = 1
        self.rejects(rows, 'Phase changed without')

    def test_incomplete_coverage_fails(self):
        with self.assertRaisesRegex(ValueError, 'Incomplete attack'):
            v.validate(cycle(), all_variants=True)
        with self.assertRaisesRegex(ValueError, 'Missing counter'):
            v.validate(cycle(), counters=True)
        with self.assertRaisesRegex(ValueError, 'third boss phase'):
            v.validate(cycle(), boss_phases=True)

    def test_boss_advances_only_after_successful_counters(self):
        rows = cycle('mother_midnight', counter=True)[:-1]
        for phase in (1, 2):
            before = copy.deepcopy(rows[-1]['state'])
            state = dict(before, combat='TRANSITION', ward='SHIELDED', phase=phase)
            rows.append(dict(rows[-1], eventSequence=len(rows) + 1, tick=rows[-1]['tick'] + 1,
                             event='phase_advanced', state=state, previousState=before))
            for event, combat, elapsed in [('tell_started', 'WINDUP', 0), ('warning', 'WARNING', 4),
                                            ('reveal', 'COUNTER_WINDOW', 20), ('counter_success', 'WARD_OPEN', 25)]:
                before = copy.deepcopy(rows[-1]['state'])
                state = dict(before, combat=combat, ward='OPEN' if combat == 'WARD_OPEN' else 'SHIELDED')
                rows.append(dict(rows[-1], eventSequence=len(rows) + 1, tick=phase * 100 + elapsed,
                                 tellStart=phase * 100, wardUntil=phase * 100 + 185 if event == 'counter_success' else 0, event=event, state=state, previousState=before))
        self.assertTrue(v.validate(rows, boss_phases=True)['valid'])

    def test_ward_expiry_uses_original_deadline(self):
        rows = cycle('bellweather', counter=True)
        rows[-1]['wardUntil'] = 0
        self.assertTrue(v.validate(rows)['valid'])
        rows[-1]['tick'] = 194
        self.rejects(rows, 'Ward expired too early')

    def test_cast_clock_cannot_change_midway(self):
        rows = cycle(); rows[-2]['tellStart'] = 0
        self.rejects(rows, 'tellStart changed')

    def test_log_loader_rejects_unsupported_schema(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.log'
            path.write_text('ordinary server output\nSK_EVENT {"schema":2,"eventSequence":1}\n')
            with self.assertRaisesRegex(ValueError, 'Unsupported event schema'):
                v.load_events(path)

    def test_school_outcomes_are_explicit_and_variant_scoped(self):
        rows = []
        for variant in v.VARIANTS:
            trace = cycle(variant)
            effect = {'kind': sorted(v.SCHOOL_EFFECTS[variant])[0], 'target': 42, 'outcome': 'preview', 'amount': 0}
            if variant == 'mother_midnight':
                effect['kind'] = 'cosmic_wax'
            trace.append(dict(trace[-1], eventSequence=7, tick=91, event='effect', effect=effect,
                              previousState=trace[-1]['state']))
            rows.extend(trace)
        report = v.validate(rows, school_effects=True)
        self.assertEqual(report['effectOutcomes']['bellweather'], {'blood_siphon:preview': 1})
        with self.assertRaisesRegex(ValueError, 'Missing applied school effect'):
            v.validate(rows, applied_effects=True)
        for row in rows:
            if row.get('effect'):
                row['effect']['outcome'] = 'applied'
        self.assertTrue(v.validate(rows, applied_effects=True)['valid'])
        rows[-1]['effect']['kind'] = 'nature_root'
        self.rejects(rows, 'wrong school')

    def test_effect_phase_and_missing_outcome(self):
        rows = cycle('mother_midnight')
        rows.append(dict(rows[-1], eventSequence=7, tick=91, event='effect',
                         previousState=rows[-1]['state']))
        self.rejects(rows, 'Missing structured effect')
        rows[-1]['effect'] = {'kind': 'cosmic_bell', 'target': 42, 'outcome': 'applied', 'amount': 8}
        self.rejects(rows, 'boss phase')

    def test_resolved_motion_requires_finite_vectors_and_active_parent(self):
        rows = cycle()
        rows.append(dict(rows[-1], eventSequence=7, tick=91, event='movement',
                         previousState=rows[-1]['state'], position={'x': 1, 'y': 2, 'z': 3},
                         movement={'target': 42, 'requested': {'x': .2, 'y': 0, 'z': 0},
                                   'actual': {'x': .1, 'y': 0, 'z': 0}}))
        self.assertEqual(v.validate(rows)['resolvedMovementSamples']['reedwife'], 1)
        rows[-1]['movement']['actual']['x'] = float('nan')
        self.rejects(rows, 'Invalid movement vector')

    def test_motion_coverage_does_not_accept_static_positions(self):
        rows = cycle()
        for row in rows:
            row['position'] = {'x': 1, 'y': 2, 'z': 3}
        with self.assertRaisesRegex(ValueError, 'Missing resolved movement'):
            v.validate(rows, motion=True)


if __name__ == '__main__':
    unittest.main()
