#!/usr/bin/env python3
"""Negative controls for the live scene collision acceptance assertions."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('probe', Path(__file__).with_name('probe-behavior.py'))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


def sample():
    return {'variant': 'reedwife', 'entity': 42, 'width': .75, 'height': 2.25, 'depth': .75,
            'floorMovement': -.02, 'wallMovement': 1.2, 'freeMovement': 1,
            'rayEntity': 42, 'rayDistance': 2.325, 'pushable': True, 'solidBodyShapes': 0,
            'actualBodyMovement': -1.75, 'requestedBodyMovement': -1.75}


class SceneCollisionAcceptance(unittest.TestCase):
    def test_good_scene(self):
        p.verify_collision(sample(), 'reedwife', (.75, 2.25), 42)

    def test_all_seven_registered_dimensions(self):
        for variant, (width, height) in zip(p.WITCHES, p.DIMENSIONS):
            row = sample(); row.update(variant=variant, width=width, height=height, depth=width)
            p.verify_collision(row, variant, (width, height), 42)

    def test_broken_scene_controls_are_rejected(self):
        for field, value in [('floorMovement', -1), ('wallMovement', 3), ('freeMovement', 0),
                             ('rayEntity', -1), ('rayDistance', 5), ('width', 0), ('height', 0),
                             ('pushable', False), ('solidBodyShapes', 1), ('actualBodyMovement', 0),
                             ('entity', 43), ('variant', 'mother_midnight')]:
            with self.subTest(field=field):
                row = copy.deepcopy(sample()); row[field] = value
                with self.assertRaises(ValueError):
                    p.verify_collision(row, 'reedwife', (.75, 2.25), 42)


if __name__ == '__main__':
    unittest.main()
