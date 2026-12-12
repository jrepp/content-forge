"""Survival hut plans. Each plan faces north with its approach at the front."""
import gzip
import io

import nbtlib as nb
from nbtlib import Byte, Compound, Double, Int, List, String


class Hut:
    def __init__(self, catalog, width, depth):
        self.catalog = catalog
        self.width = width
        self.depth = depth
        self.mid = width // 2
        self.cells = {}
        self.entities = []

    def put(self, x, y, z, block, facing='north', **properties):
        assert 0 <= x < self.width and 0 <= z < self.depth and 0 <= y < 32, (x, y, z, block)
        if ':' not in block:
            assert self.catalog[block]['kind'] == 'block', block
            block = 'seven_kettles:' + block
            properties['facing'] = facing
        self.cells[x, y, z] = (block, tuple(sorted(properties.items())))

    def box(self, x1, x2, y1, y2, z1, z2, block):
        for y in range(y1, y2 + 1):
            for x in range(x1, x2 + 1):
                for z in range(z1, z2 + 1):
                    self.put(x, y, z, block)

    def room(self, left, right, front, back, top, floor, wall, beam, door, glass='amber_lattice'):
        self.box(left, right, 4, 4, front, back, floor)
        for x in range(left, right + 1):
            for z in range(front, back + 1):
                side = x in (left, right)
                end = z in (front, back)
                facing = 'north' if z == front else 'south' if z == back else 'west' if x == left else 'east'
                if side and end:
                    self.box(x, x, 0, 3, z, z, 'mossy_footing')
                for y in range(5, top):
                    material = 'minecraft:air'
                    if side and end:
                        material = beam
                    elif side or end:
                        material = glass if y == 7 and (x + z) % 3 == 0 else wall
                    if z == front and x == door and y <= 7:
                        material = 'minecraft:air'
                    self.put(x, y, z, material, facing)

    def gable(self, left, right, front, back, eave, roof, wall, rise_step=1):
        for x in range(left, right + 1):
            rise = min(x - left, right - x) // rise_step
            for z in range(front, back + 1):
                if z in (front + 1, back - 1):
                    for y in range(eave, eave + rise):
                        self.put(x, y, z, wall)
                ridge = x == (left + right) // 2
                self.put(x, eave + rise, z, 'moon_ridge' if ridge else roof, 'east' if x <= (left + right) // 2 else 'west')

    def approach(self, width=1, front=3, material='marsh_deck'):
        for x in range(self.mid - width, self.mid + width + 1):
            self.put(x, 3, front - 2, material)
            self.put(x, 4, front - 1, material)
            self.put(x, 4, front, material)

    def goat(self, x, z):
        self.entities.append(Compound(
            pos=List[Double]([x + .5, 5, z + .5]), blockPos=List[Int]([x, 5, z]),
            nbt=Compound(id=String('minecraft:goat'), PersistenceRequired=Byte(1))))

    def nbt(self):
        states = []
        indices = {}
        blocks = []
        for pos, state in sorted(self.cells.items(), key=lambda cell: (cell[0][1], cell[0][0], cell[0][2])):
            if state not in indices:
                indices[state] = len(states)
                name, properties = state
                state_nbt = Compound(Name=String(name))
                if properties:
                    state_nbt['Properties'] = Compound({key: String(value) for key, value in properties})
                states.append(state_nbt)
            blocks.append(Compound(pos=List[Int](pos), state=Int(indices[state])))
        height = max(y for _, y, _ in self.cells) + 1
        out = io.BytesIO()
        nb.File(dict(
            DataVersion=Int(3700), size=List[Int]([self.width, height, self.depth]),
            blocks=List[Compound](blocks), palette=List[Compound](states),
            entities=List[Compound](self.entities),
        )).write(out)
        return gzip.compress(out.getvalue(), mtime=0)


def tallow_workshop(catalog, rng):
    hut = Hut(catalog, 15, 14)
    hut.room(4, 12, 3, 11, 9, 'marsh_deck', 'minecraft:bricks', 'soot_chimney', hut.mid)
    hut.gable(3, 13, 2, 12, 9, 'storm_shingles', 'minecraft:bricks', rise_step=2)
    hut.approach()
    hut.box(1, 3, 4, 4, 6, 10, 'mossy_footing')
    hut.box(1, 3, 8, 8, 6, 10, 'storm_shingles')
    for x in (1, 3):
        hut.box(x, x, 5, 7, 10, 10, 'lashed_stilt')
    for x, z, y in ((5, 10, 15), (7, 10, 17), (9, 10, 14)):
        hut.box(x, x, 5, y, z, z, 'soot_chimney')
    hut.put(2, 5, 8, 'ember_cauldron')
    hut.put(7, 5, 9, 'tallow_cluster')
    hut.put(11, 5, 7, 'apothecary_shelf', 'west')
    for x in (5, 9, 11):
        hut.put(x, 8, rng.choice((4, 6)), 'spirit_lantern')
    return hut


def briar_nursery(catalog, rng):
    hut = Hut(catalog, 17, 17)
    hut.room(3, 13, 3, 13, 9, 'marsh_deck', 'woven_rush', 'lashed_stilt', hut.mid, 'briar_trellis')
    hut.gable(2, 14, 2, 14, 9, 'rush_thatch', 'briar_trellis', rise_step=2)
    hut.approach(2)
    for x in (2, 14):
        for z in range(4, 13):
            hut.put(x, 4, z, 'mossy_footing')
            hut.put(x, 5, z, rng.choice(('minecraft:moss_block', 'minecraft:azalea', 'minecraft:flowering_azalea')))
        for z in (3, 7, 11):
            hut.box(x, x, 5, 8, z, z, 'briar_trellis')
    for x, z in ((5, 6), (11, 6), (5, 10), (11, 10)):
        hut.box(x - 1, x + 1, 4, 4, z - 1, z + 1, 'minecraft:moss_block')
        hut.put(x, 5, z, 'briar_cradle')
    hut.put(hut.mid, 5, 11, 'herbalists_table')
    hut.put(hut.mid, 8, 5, 'drying_herbs')
    hut.put(hut.mid, 8, 9, 'drying_herbs')
    return hut


def widow_reflection_huts(catalog, rng):
    hut = Hut(catalog, 21, 17)
    for left, right in ((2, 8), (12, 18)):
        center = (left + right) // 2
        hut.room(left, right, 6, 13, 10, 'minecraft:polished_deepslate', 'reed_plaster',
                 'minecraft:dark_oak_wood', center)
        hut.gable(left - 1, right + 1, 5, 14, 10, 'storm_shingles', 'woven_rush')
        hut.box(center - 1, center + 1, 4, 4, 3, 5, 'marsh_deck')
        hut.put(center, 5, 12, 'widows_mirror')
        hut.put(center, 8, 8, 'spirit_lantern')
        hut.put(center + rng.choice((-1, 1)), 5, 10, 'hanging_vials')
    hut.box(5, 15, 4, 4, 3, 4, 'marsh_deck')
    hut.approach(1)
    hut.box(9, 11, 3, 3, 5, 13, 'minecraft:polished_deepslate')
    hut.box(9, 11, 4, 4, 5, 13, 'moon_ridge')
    hut.box(10, 10, 4, 4, 6, 12, 'minecraft:water')
    hut.put(10, 5, 13, 'widows_mirror')
    return hut


def bellweather_farm(catalog, rng):
    hut = Hut(catalog, 27, 27)
    mid = hut.mid
    hut.room(9, 17, 3, 11, 10, 'blood_flagstone', 'blood_ashlar', 'blood_column', mid, 'blood_oculus')
    hut.gable(8, 18, 2, 12, 10, 'storm_shingles', 'blood_ashlar')
    hut.approach(material='blood_flagstone')
    hut.box(mid, mid, 16, 19, 6, 6, 'blood_column')
    hut.put(mid, 20, 6, 'vesper_bell')
    hut.put(mid, 5, 9, 'blood_font')
    hut.box(mid - 1, mid + 1, 4, 4, 12, 25, 'blood_flagstone')
    hut.box(mid - 1, mid + 1, 5, 7, 11, 11, 'minecraft:air')
    for left, right in ((3, 10), (16, 23)):
        hut.box(left, right, 3, 3, 13, 22, 'minecraft:dirt')
        hut.box(left, right, 4, 4, 13, 22, 'minecraft:grass_block')
        hut.box(left + 1, right - 1, 5, 6, 14, 21, 'minecraft:air')
        for x in range(left, right + 1):
            for z in range(13, 23):
                if x in (left, right) or z in (13, 22):
                    hut.put(x, 5, z, 'minecraft:dark_oak_fence',
                            north=str(z > 13 and x in (left, right)).lower(),
                            south=str(z < 22 and x in (left, right)).lower(),
                            east=str(x < right and z in (13, 22)).lower(),
                            west=str(x > left and z in (13, 22)).lower())
        hut.put((left + right) // 2, 5, 13, 'minecraft:dark_oak_fence_gate')
        hut.put(left + 1, 5, rng.choice((14, 21)), 'minecraft:hay_block')
        hut.goat(left + 3, 16)
        hut.goat(left + 4, 19)
    hut.box(mid - 2, mid + 2, 4, 4, 22, 25, 'blood_flagstone')
    for x in (mid - 2, mid + 2):
        hut.box(x, x, 5, 7, 24, 24, 'blood_column')
        hut.put(x, 8, 24, 'blood_capital')
    hut.put(mid, 4, 23, 'blood_seal')
    hut.put(mid, 5, 24, 'skull_altar')
    return hut


def housewalker_roost(catalog, rng):
    hut = Hut(catalog, 19, 21)
    mid = hut.mid
    hut.room(5, 13, 3, 14, 11, 'marsh_deck', 'minecraft:deepslate_bricks', 'lashed_stilt', mid)
    hut.gable(4, 14, 2, 15, 11, 'storm_shingles', 'minecraft:deepslate_bricks')
    hut.approach()
    for x, z, inward in ((5, 6, 1), (13, 11, -1)):
        hut.box(x - 2, x + 2, 0, 1, z - 2, z + 2, 'minecraft:cobbled_deepslate')
        for toe in range(x - 2, x + 3, 2):
            hut.put(toe, 0, z - 3, 'minecraft:cobbled_deepslate')
        hut.box(x - 1, x + 1, 2, 6, z - 1, z + 1, 'minecraft:polished_deepslate')
        hut.box(min(x, x + inward), max(x, x + inward), 7, 10, z, z, 'soot_chimney')
    hut.box(12, 13, 11, 19, 11, 12, 'soot_chimney')
    hut.put(12, 20, 11, 'storm_roost')
    hut.put(mid, 5, 11, 'ember_cauldron')
    hut.put(mid - 2, 5, 12, 'storm_roost')
    hut.put(mid + rng.choice((-1, 1)), 9, 4, 'bone_chimes')
    hut.box(6, 12, 4, 4, 15, 17, 'marsh_deck')
    for x in (6, 12):
        hut.box(x, x, 5, 5, 15, 17, 'rib_fence')
    hut.box(6, 12, 5, 5, 17, 17, 'rib_fence')
    hut.box(mid - 1, mid + 1, 5, 7, 14, 14, 'minecraft:air')
    return hut


def midnight_drowned_court(catalog, rng):
    hut = Hut(catalog, 25, 27)
    mid = hut.mid
    hut.approach(1)
    hut.box(mid - 1, mid + 1, 4, 4, 3, 12, 'marsh_deck')
    for x in range(3, 22):
        for z in range(7, 24):
            dx, dz = abs(x - mid), abs(z - 15)
            if dx + dz > 13:
                continue
            hut.put(x, 4, z, 'blood_flagstone' if dx + dz in (12, 13) else 'minecraft:polished_blackstone')
            if dx <= 5 and dz <= 5:
                hut.box(x, x, 5, 13, z, z, 'minecraft:air')
    for x in (5, 19):
        for z in (9, 20):
            hut.box(x, x, 0, 4, z, z, 'mossy_footing')
            hut.box(x, x, 5, 12, z, z, 'blood_column')
            hut.put(x, 13, z, 'blood_capital')
            hut.put(x, 9, z + 1, 'spirit_lantern')
    for x in range(4, 21):
        for z in range(8, 22):
            dx, dz = abs(x - mid), abs(z - 15)
            if 9 <= dx + dz <= 11:
                hut.put(x, 14 + (11 - dx - dz), z, 'storm_shingles')
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            if abs(dx) == 2 or abs(dz) == 2:
                hut.put(mid + dx, 5, 17 + dz, 'kettle_corner' if abs(dx) == abs(dz) else 'kettle_rim',
                        'east' if dx == 2 else 'west' if dx == -2 else 'north' if dz == -2 else 'south')
    hut.put(mid, 5, 17, 'midnight_brew')
    hut.put(mid, 5, 22, 'midnight_orrery')
    for x in (1, 23):
        for z in (7, 12, 17, 22):
            height = rng.randrange(3, 7)
            hut.box(x, x, 0, height, z, z, 'minecraft:stripped_dark_oak_wood')
            hut.put(x, height + 1, z, 'bone_chimes')
    return hut


PLANS = {
    'tallow_aunt': tallow_workshop,
    'briar_midwife': briar_nursery,
    'glass_widow': widow_reflection_huts,
    'bellweather': bellweather_farm,
    'housewalker': housewalker_roost,
    'mother_midnight': midnight_drowned_court,
}
