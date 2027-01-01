package forge.lanternroad;

import forge.kit.KitPlatform;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.level.biome.Biomes;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.CollisionContext;

public final class SiteTest implements FabricGameTest {
    private record Placement(String site, int doorX, Rotation rotation) {}

    @GameTest(template = EMPTY_STRUCTURE, batch = "lantern_site_placement")
    public void placeCrofts(GameTestHelper context) throws IOException {
        var world = context.getLevel();
        var structureSets = world.registryAccess().registryOrThrow(Registries.STRUCTURE_SET);
        var placements = List.of(new Placement("brackenbank_home", 8, Rotation.NONE),
                new Placement("copperkettle_inn", 10, Rotation.CLOCKWISE_90),
                new Placement("aldersluice_mill", 8, Rotation.CLOCKWISE_180));
        var lowerDoor = BuiltInRegistries.BLOCK.get(LanternRoad.id("round_door_lower"));
        var upperDoor = BuiltInRegistries.BLOCK.get(LanternRoad.id("round_door_upper"));

        for (int index = 0; index < placements.size(); index++) {
            var placement = placements.get(index);
            var id = LanternRoad.id(placement.site());
            var site = KitPlatform.sites().get(id);
            context.assertTrue(site != null && structureSets.containsKey(id), "Missing shared site or structure set " + id);
            BlockPos origin = context.absolutePos(new BlockPos(1, 5 + 20 * index, 1));
            var plan = site.resolve(world);
            context.assertTrue(plan.structure().equals(id) && plan.choose(421L).equals(id), "Wrong template for " + id);
            var biome = world.getBiome(origin);
            boolean expected = biome.is(Biomes.PLAINS) || switch (placement.site()) {
                case "brackenbank_home" -> biome.is(Biomes.MEADOW) || biome.is(Biomes.FLOWER_FOREST);
                case "copperkettle_inn" -> biome.is(Biomes.SUNFLOWER_PLAINS);
                case "aldersluice_mill" -> biome.is(Biomes.MEADOW) || biome.is(Biomes.RIVER);
                default -> throw new IllegalArgumentException(placement.site());
            };
            context.assertTrue(site.eligible(world, origin) == expected, "Wrong biome eligibility for " + id);
            context.assertTrue(site.place(world, origin, placement.rotation(), 421L), "Failed to place " + id);
            var door = origin.offset(new BlockPos(placement.doorX(), 3, 5).rotate(placement.rotation()));
            context.assertTrue(world.getBlockState(door).is(lowerDoor), "Missing lower round door in " + id);
            context.assertTrue(world.getBlockState(door.above()).is(upperDoor), "Missing upper round door in " + id);
            var facing = placement.rotation().rotate(Direction.NORTH);
            context.assertTrue(world.getBlockState(door).getValue(BlockStateProperties.HORIZONTAL_FACING) == facing,
                    "Incorrectly rotated round door in " + id);

            var closedShape = world.getBlockState(door).getCollisionShape(world, door, CollisionContext.empty());
            toggleDoor(world.getBlockState(door).getBlock(), context, door, facing);
            context.assertTrue(world.getBlockState(door).getValue(BlockStateProperties.OPEN) && world.getBlockState(door.above()).getValue(BlockStateProperties.OPEN),
                    "Lower leaf did not open both halves at " + id);
            var openShape = world.getBlockState(door).getCollisionShape(world, door, CollisionContext.empty());
            context.assertTrue(!closedShape.bounds().equals(openShape.bounds()), "Round door collision did not open");
            toggleDoor(world.getBlockState(door.above()).getBlock(), context, door.above(), facing);
            context.assertFalse(world.getBlockState(door).getValue(BlockStateProperties.OPEN) || world.getBlockState(door.above()).getValue(BlockStateProperties.OPEN),
                    "Upper leaf did not close both halves at " + id);
        }
        for (var id : CroftBlocks.BLOCKS.keySet()) {
            context.assertTrue(world.getRecipeManager().byKey(LanternRoad.id(id)).isPresent(), "Missing recipe for " + id);
        }
        context.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE, batch = "lantern_shared_hooks")
    public void sharedHooks(GameTestHelper context) throws IOException {
        var actors = KitPlatform.actors().stream().map(BuiltInRegistries.ENTITY_TYPE::getKey).collect(Collectors.toSet());
        for (var role : Company.Role.values()) {
            context.assertTrue(actors.contains(LanternRoad.id(role.id)), "Missing behavior hook for " + role.id);
            context.assertTrue(BuiltInRegistries.ITEM.containsKey(LanternRoad.id(role.id + "_spawn_egg")), "Missing spawn egg for " + role.id);
        }
        var population = KitPlatform.populations().get(LanternRoad.id("company"));
        context.assertTrue(population != null, "Missing population hook");
        var world = context.getLevel();
        var feet = context.absolutePos(new BlockPos(1, 5, 1));
        for (var pos : BlockPos.betweenClosed(feet.offset(-3, -1, -3), feet.offset(3, -1, 3))) {
            world.setBlockAndUpdate(pos, Blocks.STONE.defaultBlockState());
        }
        context.assertTrue(population.spawn(world, feet), "Population hook could not spawn a party");
        context.assertFalse(population.spawn(world, feet), "Population hook duplicated a party");

        if (FabricLoader.getInstance().isModLoaded("seven_kettles")) {
            var witchSites = Set.of("witch_hut", "tallow_aunt_hut", "briar_midwife_hut", "glass_widow_hut",
                    "bellweather_hut", "housewalker_hut", "mother_midnight_hut", "blood_court");
            for (String name : witchSites) {
                var id = new ResourceLocation("seven_kettles", name);
                var site = KitPlatform.sites().get(id);
                context.assertTrue(site != null && site.resolve(world).structure().equals(id), "Missing shared witch site " + id);
            }
            var witchActors = Set.of("reedwife", "tallow_aunt", "briar_midwife", "glass_widow", "bellweather",
                    "housewalker", "mother_midnight");
            for (String name : witchActors) {
                context.assertTrue(actors.contains(new ResourceLocation("seven_kettles", name)), "Missing shared witch actor " + name);
            }
        }
        context.succeed();
    }

    private static void toggleDoor(Block block, GameTestHelper context, BlockPos pos, Direction facing) {
        var world = context.getLevel();
        var player = context.makeMockSurvivalPlayer();
        block.use(world.getBlockState(pos), world, pos, player, InteractionHand.MAIN_HAND,
                new BlockHitResult(Vec3.atCenterOf(pos), facing, pos, false));
    }
}
