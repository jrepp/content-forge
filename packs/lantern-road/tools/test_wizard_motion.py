# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Check critical walk and cast silhouettes in the retained wizard rig."""

from itertools import product
import json
from math import cos, radians, sin
from pathlib import Path
import unittest

from travellers import wizard

SOURCE = Path(__file__).resolve().parents[1] / "source/entities/wizard/model.bbmodel"


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def subtract(a, b):
    return tuple(x - y for x, y in zip(a, b))


def rotate(point, angles):
    # Blockbench's Bedrock project uses ZYX Euler transforms, applying X first.
    point = list(point)
    for axis, degrees in enumerate(angles):
        i, j = (axis + 1) % 3, (axis + 2) % 3
        theta = radians(degrees)
        point[i], point[j] = (point[i] * cos(theta) - point[j] * sin(theta),
                              point[i] * sin(theta) + point[j] * cos(theta))
    return tuple(point)


class Pose:
    def __init__(self, model, name, time):
        clip = next(c for c in model["animations"] if c["name"] == f"animation.wizard.{name}")
        self.time = time
        self.animators = clip["animators"]
        self.groups = {group["uuid"]: group for group in model["groups"]}
        self.cubes = {cube["name"]: cube for cube in model["elements"]}
        self.parents = {}
        self.visit(model["outliner"])

    def visit(self, nodes, parent=None):
        for node in nodes:
            if isinstance(node, str):
                self.parents[node] = parent
            else:
                self.parents[node["uuid"]] = parent
                self.visit(node["children"], node["uuid"])

    def sample(self, bone, channel):
        frames = [(frame["time"], tuple(float(frame["data_points"][0][axis]) for axis in "xyz"))
                  for frame in self.animators.get(bone, {}).get("keyframes", [])
                  if frame["channel"] == channel]
        if not frames:
            return (0, 0, 0)
        if self.time <= frames[0][0]:
            return frames[0][1]
        for (start, a), (end, b) in zip(frames, frames[1:]):
            if self.time <= end:
                fraction = (self.time - start) / (end - start)
                return tuple(x + (y - x) * fraction for x, y in zip(a, b))
        return frames[-1][1]

    def corners(self, name):
        cube = self.cubes[name]
        for point in product(*zip(cube["from"], cube["to"])):
            if "rotation" in cube:
                pivot = cube["origin"]
                point = add(pivot, rotate(subtract(point, pivot), cube["rotation"]))
            bone = self.parents[cube["uuid"]]
            while bone:
                group = self.groups[bone]
                pivot = group["origin"]
                angles = add(group["rotation"], self.sample(bone, "rotation"))
                point = add(add(pivot, self.sample(bone, "position")),
                            rotate(subtract(point, pivot), angles))
                bone = self.parents[bone]
            yield point


class WizardMotionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = json.loads(SOURCE.read_bytes())

    def test_retained_source_matches_motion_authoring(self):
        rig = wizard()
        self.assertEqual(json.loads(json.dumps(rig.animations)), self.model["animations"])
        self.assertEqual(json.loads(json.dumps(rig.elements)), self.model["elements"])
        self.assertEqual(json.loads(json.dumps([group for group, _ in rig.groups.values()])),
                         self.model["groups"])
        self.assertEqual([rig.groups["root"][1]], self.model["outliner"])

    def test_walk_passing_poses_show_both_boots_and_transfer_weight(self):
        for time, passing, planted, direction in ((.3, 1, 0, 1), (.9, 0, 1, -1)):
            with self.subTest(time=time):
                pose = Pose(self.model, "walk", time)
                passing_boot = list(pose.corners(f"walking_boot_{passing}"))
                planted_boot = list(pose.corners(f"walking_boot_{planted}"))
                hem = min(y for _, y, _ in pose.corners("robe_skirt"))
                for boot in (passing_boot, planted_boot):
                    self.assertGreater(hem - min(y for _, y, _ in boot), 1.3)
                self.assertGreater(min(y for _, y, _ in passing_boot)
                                   - min(y for _, y, _ in planted_boot), .8)
                root = next(uid for uid, group in pose.groups.items() if group["name"] == "root")
                self.assertGreater(direction * pose.sample(root, "position")[0], .6)

    def test_cast_staff_head_clears_hat_throughout_cast(self):
        for time in (tick / 40 for tick in range(107)):
            with self.subTest(time=time):
                pose = Pose(self.model, "cast", time)
                staff_head = ("orb", "staff_orb_setting_0", "staff_orb_setting_1")
                hat_edge = max(x for x, _, _ in pose.corners("hat_brim"))
                staff_edge = min(x for name in staff_head for x, _, _ in pose.corners(name))
                self.assertGreater(staff_edge - hat_edge, .5)


if __name__ == "__main__":
    unittest.main()
