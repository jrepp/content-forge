package forge.lanternroad;

import forge.kit.KitPlatform;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.block.ShapeContext;
import net.minecraft.registry.Registries;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.state.property.Properties;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.BlockRotation;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.biome.BiomeKeys;

public final class SiteTest implements FabricGameTest {
    private record Placement(String site, int doorX, BlockRotation rotation) {}

    @GameTest(templateName = EMPTY_STRUCTURE, batchId = "lantern_site_placement")
    public void placeCrofts(TestContext context) throws IOException {
        var world = context.getWorld();
        var structureSets = world.getRegistryManager().get(RegistryKeys.STRUCTURE_SET);
        var placements = List.of(new Placement("brackenbank_home", 8, BlockRotation.NONE),
                new Placement("copperkettle_inn", 10, BlockRotation.CLOCKWISE_90),
                new Placement("aldersluice_mill", 8, BlockRotation.CLOCKWISE_180));
        var lowerDoor = Registries.BLOCK.get(LanternRoad.id("round_door_lower"));
        var upperDoor = Registries.BLOCK.get(LanternRoad.id("round_door_upper"));

        for (int index = 0; index < placements.size(); index++) {
            var placement = placements.get(index);
            var id = LanternRoad.id(placement.site());
            var site = KitPlatform.sites().get(id);
            context.assertTrue(site != null && structureSets.containsId(id), "Missing shared site or structure set " + id);
            BlockPos origin = context.getAbsolutePos(new BlockPos(1, 5 + 20 * index, 1));
            var plan = site.resolve(world);
            context.assertTrue(plan.structure().equals(id) && plan.choose(421L).equals(id), "Wrong template for " + id);
            var biome = world.getBiome(origin);
            boolean expected = biome.matchesKey(BiomeKeys.PLAINS) || switch (placement.site()) {
                case "brackenbank_home" -> biome.matchesKey(BiomeKeys.MEADOW) || biome.matchesKey(BiomeKeys.FLOWER_FOREST);
                case "copperkettle_inn" -> biome.matchesKey(BiomeKeys.SUNFLOWER_PLAINS);
                case "aldersluice_mill" -> biome.matchesKey(BiomeKeys.MEADOW) || biome.matchesKey(BiomeKeys.RIVER);
                default -> throw new IllegalArgumentException(placement.site());
            };
            context.assertTrue(site.eligible(world, origin) == expected, "Wrong biome eligibility for " + id);
            context.assertTrue(site.place(world, origin, placement.rotation(), 421L), "Failed to place " + id);
            var door = origin.add(new BlockPos(placement.doorX(), 3, 5).rotate(placement.rotation()));
            context.assertTrue(world.getBlockState(door).isOf(lowerDoor), "Missing lower round door in " + id);
            context.assertTrue(world.getBlockState(door.up()).isOf(upperDoor), "Missing upper round door in " + id);
            var facing = placement.rotation().rotate(Direction.NORTH);
            context.assertTrue(world.getBlockState(door).get(Properties.HORIZONTAL_FACING) == facing,
                    "Incorrectly rotated round door in " + id);

            var closedShape = world.getBlockState(door).getCollisionShape(world, door, ShapeContext.absent());
            toggleDoor(world.getBlockState(door).getBlock(), context, door, facing);
            context.assertTrue(world.getBlockState(door).get(Properties.OPEN) && world.getBlockState(door.up()).get(Properties.OPEN),
                    "Lower leaf did not open both halves at " + id);
            var openShape = world.getBlockState(door).getCollisionShape(world, door, ShapeContext.absent());
            context.assertTrue(!closedShape.getBoundingBox().equals(openShape.getBoundingBox()), "Round door collision did not open");
            toggleDoor(world.getBlockState(door.up()).getBlock(), context, door.up(), facing);
            context.assertFalse(world.getBlockState(door).get(Properties.OPEN) || world.getBlockState(door.up()).get(Properties.OPEN),
                    "Upper leaf did not close both halves at " + id);
        }
        for (var id : CroftBlocks.BLOCKS.keySet()) {
            context.assertTrue(world.getRecipeManager().get(LanternRoad.id(id)).isPresent(), "Missing recipe for " + id);
        }
        context.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE, batchId = "lantern_shared_hooks")
    public void sharedHooks(TestContext context) throws IOException {
        var actors = KitPlatform.actors().stream().map(Registries.ENTITY_TYPE::getId).collect(Collectors.toSet());
        for (var role : Company.Role.values()) {
            context.assertTrue(actors.contains(LanternRoad.id(role.id)), "Missing behavior hook for " + role.id);
            context.assertTrue(Registries.ITEM.containsId(LanternRoad.id(role.id + "_spawn_egg")), "Missing spawn egg for " + role.id);
        }
        var population = KitPlatform.populations().get(LanternRoad.id("company"));
        context.assertTrue(population != null, "Missing population hook");
        var world = context.getWorld();
        var feet = context.getAbsolutePos(new BlockPos(1, 5, 1));
        for (var pos : BlockPos.iterate(feet.add(-3, -1, -3), feet.add(3, -1, 3))) {
            world.setBlockState(pos, Blocks.STONE.getDefaultState());
        }
        context.assertTrue(population.spawn(world, feet), "Population hook could not spawn a party");
        context.assertFalse(population.spawn(world, feet), "Population hook duplicated a party");

        if (FabricLoader.getInstance().isModLoaded("seven_kettles")) {
            var witchSites = Set.of("witch_hut", "tallow_aunt_hut", "briar_midwife_hut", "glass_widow_hut",
                    "bellweather_hut", "housewalker_hut", "mother_midnight_hut", "blood_court");
            for (String name : witchSites) {
                var id = new Identifier("seven_kettles", name);
                var site = KitPlatform.sites().get(id);
                context.assertTrue(site != null && site.resolve(world).structure().equals(id), "Missing shared witch site " + id);
            }
            var witchActors = Set.of("reedwife", "tallow_aunt", "briar_midwife", "glass_widow", "bellweather",
                    "housewalker", "mother_midnight");
            for (String name : witchActors) {
                context.assertTrue(actors.contains(new Identifier("seven_kettles", name)), "Missing shared witch actor " + name);
            }
        }
        context.complete();
    }

    private static void toggleDoor(Block block, TestContext context, BlockPos pos, Direction facing) {
        var world = context.getWorld();
        var player = context.createMockSurvivalPlayer();
        block.onUse(world.getBlockState(pos), world, pos, player, Hand.MAIN_HAND,
                new BlockHitResult(Vec3d.ofCenter(pos), facing, pos, false));
    }
}
