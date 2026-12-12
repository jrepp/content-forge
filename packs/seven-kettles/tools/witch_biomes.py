"""Generation settings for the three Seven Kettles Overworld biomes."""
BIOME_NAMES = {
    'desecrated_swamp': 'Desecrated Swamp',
    'lonely_mountain': 'Lonely Mountain',
    'goat_farm': 'Goat Farm',
}

# Shared Overworld deposits are in vanilla generation order. Order matters when
# Minecraft merges placed-feature lists across neighboring biomes.
ORE_FEATURES = '''
ore_dirt ore_gravel ore_granite_upper ore_granite_lower ore_diorite_upper
ore_diorite_lower ore_andesite_upper ore_andesite_lower ore_tuff ore_coal_upper
ore_coal_lower ore_iron_upper ore_iron_middle ore_iron_small ore_gold
ore_gold_lower ore_redstone ore_redstone_lower ore_diamond ore_diamond_medium
ore_diamond_large ore_diamond_buried ore_lapis ore_lapis_buried ore_copper
underwater_magma
'''.split()


def vanilla(names):
    return ['minecraft:' + name for name in names]


def spawn(name, weight, minimum, maximum):
    return dict(type='minecraft:' + name, weight=weight, minCount=minimum, maxCount=maximum)


def biome(temperature, downfall, colors, plants, creatures, *, swamp=False):
    sky, fog, water, water_fog, grass, leaves = colors
    effects = dict(sky_color=sky, fog_color=fog, water_color=water, water_fog_color=water_fog,
                   grass_color=grass, foliage_color=leaves,
                   mood_sound=dict(sound='minecraft:ambient.cave', tick_delay=6000,
                                   block_search_extent=8, offset=2.0))
    decorations = ['monster_room', 'monster_room_deep']
    deposits = ['disk_sand', 'disk_clay', 'disk_gravel', 'ore_emerald']
    if swamp:
        decorations = ['fossil_upper', 'fossil_lower'] + decorations
        deposits = ['disk_clay']
    features = [
        [],
        ['lake_lava_underground', 'lake_lava_surface'],
        ['amethyst_geode'],
        decorations,
        [],
        [],
        ORE_FEATURES + deposits,
        [],
        ['spring_water', 'spring_lava'],
        ['glow_lichen'] + plants,
        ['freeze_top_layer'],
    ]
    monsters = [
        spawn('spider', 100, 4, 4), spawn('zombie', 95, 4, 4),
        spawn('zombie_villager', 5, 1, 1), spawn('skeleton', 100, 4, 4),
        spawn('creeper', 100, 4, 4), spawn('slime', 100, 4, 4),
        spawn('enderman', 10, 1, 4), spawn('witch', 5, 1, 1),
    ]
    return dict(
        has_precipitation=True, temperature=temperature, downfall=downfall, effects=effects,
        carvers=dict(air=vanilla(['cave', 'cave_extra_underground', 'canyon'])),
        features=[vanilla(step) for step in features],
        spawners=dict(creature=creatures, ambient=[spawn('bat', 10, 8, 8)], monster=monsters),
        spawn_costs={},
    )


def generate_biomes(write):
    write('biome', 'desecrated_swamp', biome(
        .75, .95, (0x6d7598, 0x717483, 0x453d59, 0x252035, 0x524d42, 0x4d4943),
        ['trees_swamp', 'patch_dead_bush', 'patch_waterlily', 'brown_mushroom_swamp',
         'red_mushroom_swamp', 'patch_sugar_cane_swamp', 'seagrass_swamp'],
        [spawn('frog', 10, 2, 5)], swamp=True,
    ))
    write('biome', 'lonely_mountain', biome(
        .12, .35, (0x9faed1, 0xc4cdd6, 0x4b6582, 0x233149, 0x627070, 0x516562),
        [], [spawn('goat', 5, 1, 2)],
    ))
    write('biome', 'goat_farm', biome(
        .55, .65, (0x88b1e8, 0xc3cfdd, 0x5b8175, 0x334f49, 0x9aab5a, 0x84924f),
        ['patch_tall_grass_2', 'patch_grass_plain', 'flower_meadow'],
        [spawn('goat', 12, 2, 3), spawn('sheep', 6, 2, 4), spawn('rabbit', 2, 2, 3)],
    ))
