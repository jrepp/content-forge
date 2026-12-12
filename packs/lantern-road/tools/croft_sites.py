"""Generate deterministic, furnished Croft structure templates and 1.20.4 worldgen."""

import argparse
from dataclasses import dataclass, field
import gzip
import io
from pathlib import Path

import nbtlib
from nbtlib import Compound, Int, List, String

from croft import DOORS, FACING, NAMESPACE, blocks, write_json

State = tuple[str, tuple[tuple[str, str], ...]]
AIR: State = ("minecraft:air", ())


@dataclass
class Site:
    kit: dict
    cells: dict[tuple[int, int, int], State] = field(default_factory=dict)

    def vanilla(self, x, y, z, block, **properties):
        self.cells[x, y, z] = "minecraft:" + block, tuple(sorted(properties.items()))

    def put(self, x, y, z, block, facing="north"):
        if block not in self.kit or facing not in FACING:
            raise ValueError(f"Unknown Croft state {block}[facing={facing}]")
        properties = (("facing", facing), ("open", "false")) if block in DOORS else (("facing", facing),)
        self.cells[x, y, z] = NAMESPACE + ":" + block, properties

    def air(self, x, y, z):
        self.cells[x, y, z] = AIR

    def bed(self, x, y, z, color):
        self.vanilla(x, y, z, color + "_bed", part="foot", facing="south", occupied="false")
        self.vanilla(x, y, z + 1, color + "_bed", part="head", facing="south", occupied="false")

    def payload(self):
        dimensions = tuple(max(pos[i] for pos in self.cells) + 1 for i in range(3))
        palette = {}
        entries = []
        for pos, state in sorted(self.cells.items(), key=lambda cell: (cell[0][1], cell[0][2], cell[0][0])):
            if min(pos) < 0:
                raise ValueError(f"Negative coordinates in structure: {pos}")
            index = palette.setdefault(state, len(palette))
            entries.append(Compound(pos=List[Int](pos), state=Int(index)))
        nbt_palette = []
        for name, properties in palette:
            compound = Compound(Name=String(name))
            if properties:
                compound["Properties"] = Compound({key: String(value) for key, value in properties})
            nbt_palette.append(compound)
        payload = nbtlib.File({
            "DataVersion": Int(3700),
            "size": List[Int](dimensions),
            "palette": List[Compound](nbt_palette),
            "blocks": List[Compound](entries),
            "entities": List[Compound](),
        })
        raw = io.BytesIO()
        payload.write(raw)
        return gzip.compress(raw.getvalue(), mtime=0)


def shell(site, bounds, windows, entrances, wall_height, floor=2):
    """Build a stone sill with timber walls and preserve walk-in clearance."""
    left, right, front, back = bounds
    for x in range(left, right + 1):
        for z in range(front, back + 1):
            edge = x in (left, right) or z in (front, back)
            corner = x in (left, right) and z in (front, back)
            facing = "north" if z == front else "south" if z == back else "west" if x == left else "east"
            for y in range(floor):
                site.put(x, y, z, "fieldstone", facing)
            site.put(x, floor, z, "fieldstone" if edge else "sawn_floor", facing)
            for height in range(1, wall_height + 1):
                y = floor + height
                if (x, z) in entrances and height <= 3:
                    if height == 3:
                        site.put(x, y, z, "door_lintel", facing)
                    else:
                        site.air(x, y, z)
                elif (x, z) in windows and height == 2:
                    site.put(x, y, z, "round_window", facing)
                elif not edge:
                    site.air(x, y, z)
                else:
                    site.put(x, y, z, "oak_post" if corner else "lime_plaster", facing)


def gable(site, bounds, wall_height, eave_block, ridge_block, floor=2):
    left, right, front, back = bounds
    # The roof runs east/west. The java_block eave rises toward its south edge.
    for x in range(left - 1, right + 2):
        for z in range(front - 1, back + 2):
            step = min(z - front + 1, back + 1 - z)
            roof = floor + wall_height + 1 + step
            if left <= x <= right and front <= z <= back:
                for y in range(floor + wall_height + 1, roof):
                    if x in (left, right):
                        site.put(x, y, z, "lime_plaster", "west" if x == left else "east")
                    else:
                        site.air(x, y, z)
            center = z * 2 == front + back
            if center:
                site.put(x, roof - 1, z, "lime_plaster")
            site.put(x, roof, z, ridge_block if center else eave_block,
                     "north" if z * 2 <= front + back else "south")


def path(site, points, level=2):
    for i, (x, z) in enumerate(points):
        site.vanilla(x, level - 1, z, "dirt")
        site.vanilla(x, level, z, "gravel" if i % 3 == 0 else "coarse_dirt")
        for y in (level + 1, level + 2):
            site.air(x, y, z)


def chimney(site, x, z, hearth, cap):
    site.vanilla(x, hearth, z, "campfire", facing="north", lit="true", signal_fire="false", waterlogged="false")
    for y in range(hearth + 1, cap):
        site.put(x, y, z, "hearthstone")
    site.put(x, cap, z, "hearthstone", "south")


def greenery(site, points):
    for i, (x, z) in enumerate(points):
        site.vanilla(x, 1, z, "dirt")
        site.vanilla(x, 2, z, "grass_block", snowy="false")
        site.vanilla(x, 3, z, ("poppy", "oxeye_daisy", "short_grass")[i % 3])


def brackenbank_home(kit):
    site = Site(kit)
    bounds = (3, 13, 5, 13)
    shell(site, bounds, {(6, 5), (11, 5), (3, 8), (13, 9)}, {(8, 5)}, wall_height=3)
    # An earthen shell returns to the ground behind the rooms.
    for x in range(2, 15):
        for z in range(6, 17):
            distance = min(x - 2, 14 - x)
            if x in (2, 14) or z > 13:
                top = 3 + min(distance, max(0, 17 - z)) if z > 13 else 3
                for y in range(1, top):
                    site.vanilla(x, y, z, "dirt")
                site.put(x, top, z, "turf_cap", FACING[(x + z) % 4])
    # The hill roof has a low ridge over a high interior rather than a tall gable.
    for x in range(2, 15):
        for z in range(4, 15):
            y = 6 + min(2, (z - 4) // 2, (14 - z) // 2)
            for below in range(6, y):
                if below == y - 1 and z in (6, 8, 10, 12):
                    site.vanilla(x, below, z, "dirt")
                elif x < 4 or x > 12 or z > 12:
                    site.put(x, below, z, "lime_plaster", "north" if z < 10 else "south")
                else:
                    site.air(x, below, z)
            slope = z in (4, 6, 12, 14)
            site.put(x, y, z, "turf_eave" if slope else "turf_cap", "south" if z > 9 else "north")
    for x, z in [(5, 12), (6, 12)]:
        site.put(x, 3, z, "larder_shelf")
    for x, z, face in [(4, 9, "east"), (5, 9, "east"), (10, 7, "south")]:
        site.put(x, 3, z, "settle", face)
    for x, z in [(7, 9), (8, 9)]:
        site.put(x, 3, z, "trestle_table", "north")
    site.bed(11, 3, 11, "green")
    site.bed(10, 3, 11, "yellow")
    site.put(8, 3, 12, "brass_lantern")
    site.put(12, 3, 7, "brass_lantern")
    site.put(8, 3, 5, "round_door_lower")
    site.put(8, 4, 5, "round_door_upper")
    site.vanilla(10, 3, 8, "flower_pot")
    chimney(site, 12, 11, 3, 10)
    path(site, [(7, 0), (7, 1), (8, 1), (8, 2), (8, 3), (8, 4)])
    for x in (6, 10):
        site.put(x, 2, 4, "fieldstone")
        site.put(x, 3, 4, "brass_lantern")
    greenery(site, [(4, 4), (5, 3), (6, 2), (9, 3), (11, 4), (12, 3), (13, 4)])
    return site


def copperkettle_inn(kit):
    site = Site(kit)
    bounds = (3, 19, 5, 13)
    shell(site, bounds, {(5, 5), (7, 5), (14, 5), (17, 5), (3, 8), (19, 9), (11, 13)},
          {(10, 5), (11, 5)}, wall_height=4)
    gable(site, bounds, 4, "clay_eave", "ridge_tile")
    for x in range(7, 15):
        site.put(x, 2, 4, "sawn_floor")
        site.put(x, 6, 4, "clay_eave")
    for x in (7, 14):
        for y in (3, 4, 5):
            site.put(x, y, 4, "oak_post")
    for z in (7, 10):
        for x in (5, 6, 14, 15):
            site.put(x, 3, z + 1, "trestle_table")
            site.put(x, 3, z, "settle", "south")
            site.put(x, 3, z + 2, "settle")
    for x in range(8, 13):
        site.put(x, 3, 12, "larder_shelf")
    for x, z in [(4, 6), (17, 7), (12, 7), (9, 10), (16, 12)]:
        site.put(x, 3, z, "brass_lantern")
    for x in (16, 17):
        site.vanilla(x, 3, 12, "barrel", facing="north", open="false")
    site.put(10, 3, 5, "round_door_lower")
    site.put(10, 4, 5, "round_door_upper")
    chimney(site, 17, 10, 3, 13)
    path(site, [(10, z) for z in range(4)] + [(11, z) for z in range(4)])
    greenery(site, [(4, 4), (5, 3), (6, 3), (8, 2), (13, 2), (15, 4), (17, 4), (18, 3)])
    return site


def aldersluice_mill(kit):
    site = Site(kit)
    bounds = (3, 13, 5, 13)
    shell(site, bounds, {(5, 5), (11, 5), (3, 9), (9, 13)}, {(8, 5)}, wall_height=4)
    gable(site, bounds, 4, "clay_eave", "ridge_tile")
    # The stream and tailrace are lined so water stays within the template.
    for x in range(14, 21):
        for z in range(16):
            site.put(x, 0, z, "fieldstone")
            for y in (1, 2):
                if (x in (14, 20) or z in (0, 15)):
                    site.put(x, y, z, "fieldstone", "east" if x == 14 else "west")
                else:
                    site.vanilla(x, y, z, "water", level="0")
            for y in range(3, 7):
                site.air(x, y, z)
    # The wheel's axle points across the race, with paddles in the yz plane.
    face, mirror = "east", "west"
    for y, z, part, direction in [
        (4, 9, "wheel_hub", face),
        (4, 8, "wheel_side_rim", face), (4, 10, "wheel_side_rim", mirror),
        (5, 9, "wheel_paddle", face), (3, 9, "wheel_lower_rim", face),
        (5, 8, "wheel_upper_corner", face), (5, 10, "wheel_upper_corner", mirror),
        (3, 8, "wheel_lower_corner", face), (3, 10, "wheel_lower_corner", mirror),
    ]:
        site.put(16, y - 1, z, part, direction)
    for x in range(13, 16):
        site.put(x, 3, 9, "wheel_hub", face)
    site.put(17, 3, 9, "wheel_hub", face)
    site.put(18, 2, 9, "oak_post")
    site.put(18, 3, 9, "wheel_hub", face)
    for x in range(14, 21):
        site.put(x, 3, 4, "sawn_floor", "east")
    for x, z in [(4, 7), (4, 11), (5, 11), (9, 12), (12, 11)]:
        site.put(x, 3, z, "flour_sacks")
    site.put(10, 3, 7, "trestle_table", "east")
    site.put(11, 3, 10, "trestle_table", "east")
    site.put(12, 3, 8, "larder_shelf", "west")
    site.put(6, 3, 12, "brass_lantern")
    site.put(10, 3, 6, "brass_lantern")
    site.put(13, 3, 4, "brass_lantern")
    site.vanilla(8, 3, 12, "barrel", facing="north", open="false")
    site.put(8, 3, 5, "round_door_lower")
    site.put(8, 4, 5, "round_door_upper")
    for x, z in ((3, 2), (7, 3)):
        site.put(x, 1, z, "fieldstone")
        site.vanilla(x, 2, z, "water", level="0")
        for dx, dz in ((-1, 0), (0, -1), (1, 0), (0, 1)):
            if not (4 <= x + dx <= 6 and 2 <= z + dz <= 3):
                site.put(x + dx, 2, z + dz, "fieldstone")
    for x in (4, 5, 6):
        for z in (2, 3):
            site.vanilla(x, 2, z, "farmland", moisture="7")
            site.vanilla(x, 3, z, "wheat", age=str(5 + (x + z) % 3))
    path(site, [(8, z) for z in range(5)] + [(x, 4) for x in range(9, 14)])
    greenery(site, [(3, 4), (9, 2), (10, 1), (11, 3), (12, 3)])
    return site


LOCATIONS = {
    "brackenbank_home": (brackenbank_home, ("plains", "meadow", "flower_forest"), 24, 9, 652411),
    "copperkettle_inn": (copperkettle_inn, ("plains", "sunflower_plains"), 32, 12, 652412),
    "aldersluice_mill": (aldersluice_mill, ("plains", "meadow", "river"), 34, 13, 652413),
}


def generate(data, kit):
    structures = data / "structures"
    structures.mkdir(parents=True, exist_ok=True)
    for name, (make, biomes, spacing, separation, salt) in LOCATIONS.items():
        (structures / f"{name}.nbt").write_bytes(make(kit).payload())
        resource = f"{NAMESPACE}:{name}"
        worldgen = data / "worldgen"
        write_json(worldgen / "template_pool" / f"{name}.json", {
            "name": resource, "fallback": "minecraft:empty", "elements": [{
                "weight": 1, "element": {
                    "element_type": "minecraft:single_pool_element", "location": resource,
                    "processors": "minecraft:empty", "projection": "rigid",
                }
            }],
        })
        # The root piece requires positive depth in Minecraft 1.20.4.
        write_json(worldgen / "structure" / f"{name}.json", {
            "type": "minecraft:jigsaw", "biomes": ["minecraft:" + biome for biome in biomes],
            "step": "surface_structures", "spawn_overrides": {},
            "terrain_adaptation": "beard_thin", "start_pool": resource, "size": 1,
            "start_height": {"absolute": -3}, "project_start_to_heightmap": "WORLD_SURFACE_WG",
            "max_distance_from_center": 32, "use_expansion_hack": False,
        })
        write_json(worldgen / "structure_set" / f"{name}.json", {
            "structures": [{"structure": resource, "weight": 1}],
            "placement": {
                "type": "minecraft:random_spread", "spacing": spacing,
                "separation": separation, "salt": salt,
            },
        })


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    generate(parser.parse_args().output, blocks())
