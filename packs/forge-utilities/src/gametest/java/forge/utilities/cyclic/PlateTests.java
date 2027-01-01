// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.Consumer;
import com.google.gson.Gson;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.phys.Vec3;

public final class PlateTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    private static BlockState belt(String id, Direction facing) { return CyclicMachines.block(id).defaultBlockState().setValue(Plates.Belt.FACING, facing); }
    private static BlockState belt(String id, Direction facing, boolean flipped) { return belt(id, facing).setValue(Plates.Belt.FLIPPED, flipped); }
    private static void touch(GameTestHelper test, BlockPos at, Entity entity) {
        BlockPos pos = test.absolutePos(at);
        BlockState state = test.getLevel().getBlockState(pos);
        state.getBlock().entityInside(state, test.getLevel(), pos, entity);
    }
    private static void near(GameTestHelper test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-3, message + ": " + actual);
    }
    /** Places a belt the way a player does, next to what is already there. */
    private static BlockState lay(GameTestHelper test, BlockPos at) {
        test.setBlock(at, belt("plate_push", Direction.NORTH));
        BlockPos pos = test.absolutePos(at);
        BlockState state = test.getLevel().getBlockState(pos);
        state.getBlock().setPlacedBy(test.getLevel(), pos, state, null, ItemStack.EMPTY);
        return test.getBlockState(at);
    }
    private static void expect(GameTestHelper test, BlockState actual, BlockState wanted) { test.assertTrue(actual == wanted, "Got " + actual + ", wanted " + wanted); }

    private static void with(GameTestHelper test, Consumer<ServerPlayer> body) {
        ServerPlayer player = test.makeMockServerPlayerInLevel();
        try {
            player.setGameMode(GameType.SURVIVAL);
            player.moveTo(test.absolutePos(AT), 0, 0);
            player.xo = player.getX();
            player.zo = player.getZ();
            body.accept(player);
        } finally {
            test.getLevel().getServer().getPlayerList().remove(player);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void slimePlatesLaunchByStrengthAndSpareSneakers(GameTestHelper test) {
        with(test, player -> {
            var pig = test.spawn(EntityType.PIG, AT);
            String[] ids = {"plate_launch_small", "plate_launch_med", "plate_launch_large", "plate_launch_extra"};
            double[] power = {0.8, 1.3, 1.8, 5.1};
            for (int i = 0; i < ids.length; i++) {
                test.setBlock(AT, CyclicMachines.block(ids[i]));
                pig.setDeltaMovement(0.1, -1, 0);
                touch(test, AT, pig);
                near(test, pig.getDeltaMovement().y, power[i], ids[i]);
                near(test, pig.getDeltaMovement().x, 0.1, "Sideways speed must stay");
            }
            player.setShiftKeyDown(true);
            touch(test, AT, player);
            near(test, player.getDeltaMovement().y, 0, "A sneaking player");
            player.setShiftKeyDown(false);
            player.xo = player.getX() - 0.2;
            touch(test, AT, player);
            near(test, player.getDeltaMovement().y, 5.1, "A player");
            near(test, player.getDeltaMovement().x, 0.2, "A running player must keep their speed");
            test.assertTrue(player.hurtMarked, "The client must hear of it");
            pig.discard();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void launchedPlayersBounceInsteadOfTakingFallDamage(GameTestHelper test) {
        test.setBlock(AT, CyclicMachines.block("plate_launch_med"));
        with(test, player -> {
            // A player who has just joined cannot be hurt for three seconds.
            for (int i = 0; i < 61; i++) player.tick();
            player.invulnerableTime = 0;
            player.fallDistance = 10;
            player.causeFallDamage(10, 1, test.getLevel().damageSources().fall());
            float hurt = player.getHealth();
            test.assertTrue(hurt < player.getMaxHealth(), "A plain fall must hurt");
            touch(test, AT, player);
            player.invulnerableTime = 0;
            player.fallDistance = 10;
            player.setDeltaMovement(0, -1, 0);
            player.causeFallDamage(10, 1, test.getLevel().damageSources().fall());
            test.assertTrue(player.getHealth() == hurt, "A launched player must not be hurt");
            test.assertTrue(player.getDeltaMovement().y > 1, "They must bounce");
            player.setShiftKeyDown(true);
            player.invulnerableTime = 0;
            player.causeFallDamage(10, 1, test.getLevel().damageSources().fall());
            test.assertTrue(player.getHealth() < hurt, "Sneaking must give the bounce up");
        });
    }

    private record Placement(int[] pos, String id, Map<String, String> properties) {}
    private record Motion(double[] start, int[] finish) {}
    private record Corner(Placement[] placements, Motion motion) {}

    private static <T extends Comparable<T>> BlockState with(BlockState state, Property<T> property, String value) {
        return state.setValue(property, property.getValue(value).orElseThrow());
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void beltsCarryItemsRoundACornerAndUpARamp(GameTestHelper test) throws java.io.IOException {
        Corner corner;
        try (var stream = Objects.requireNonNull(PlateTests.class.getResourceAsStream("/corners/conveyor.json"))) {
            corner = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Corner.class);
        }
        // The template floor is one block above the studio origin.
        for (var row : corner.placements) {
            var block = BuiltInRegistries.BLOCK.getOptional(new ResourceLocation(row.id)).orElseThrow();
            var state = block.defaultBlockState();
            if (row.properties != null) for (var entry : row.properties.entrySet()) {
                var prop = Objects.requireNonNull(block.getStateDefinition().getProperty(entry.getKey()));
                state = with(state, prop, entry.getValue());
            }
            test.setBlock(new BlockPos(row.pos[0], row.pos[1] + 1, row.pos[2]), state);
        }
        var start = corner.motion.start;
        var finish = corner.motion.finish;
        var item = test.spawnItem(Items.STICK, (float) start[0], (float) start[1] + 1, (float) start[2]);
        item.setDeltaMovement(Vec3.ZERO);
        test.succeedWhen(() -> {
            Vec3 at = test.relativeVec(item.position());
            test.assertTrue(at.x >= finish[0] && at.x < finish[0] + 1 && at.y > finish[1] + 0.9
                && at.z > finish[2] + 0.5 && at.z < finish[2] + 3, "The item must reach the upper belt, but is at " + at);
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void flippedRampCarriesThingsDown(GameTestHelper test) {
        test.setBlock(AT, belt("plate_push_med_angle", Direction.EAST, true));
        var pig = test.spawn(EntityType.PIG, AT);
        touch(test, AT, pig);
        test.assertTrue(pig.getDeltaMovement().x < -0.1 && pig.getDeltaMovement().y < -0.1, "It must move west and down");
        pig.discard();
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void newBeltsJoinTheirNeighbors(GameTestHelper test) {
        BlockPos north = AT.north(), south = AT.south(), west = AT.west(), east = AT.east();
        expect(test, lay(test, AT), belt("plate_push", Direction.NORTH));
        for (Direction from : Direction.Plane.HORIZONTAL) for (boolean left : new boolean[] {false, true}) {
            Direction heading = from.getOpposite(), to = left ? heading.getCounterClockWise() : heading.getClockWise();
            for (BlockPos pos : new BlockPos[] {north, south, west, east}) test.setBlock(pos, Blocks.AIR);
            test.setBlock(AT.relative(from), belt("plate_push", heading));
            test.setBlock(AT.relative(to), belt("plate_push", to));
            BlockState corner = lay(test, AT);
            expect(test, corner, belt("plate_push_corner", heading, left));
            test.assertTrue(((Plates.Belt) corner.getBlock()).flow(corner) == to, "The corner must lead to the next belt");
            test.setBlock(AT.relative(to), Blocks.AIR);
            expect(test, lay(test, AT), belt("plate_push", heading));
            test.setBlock(AT.relative(from), Blocks.AIR);
            test.setBlock(AT.relative(to).above(), belt("plate_push_fast", to));
            expect(test, lay(test, AT), belt("plate_push_med_angle", to, false));
            test.setBlock(AT.relative(to).above(), belt("plate_push_fast", to.getOpposite()));
            expect(test, lay(test, AT), belt("plate_push_med_angle", to, true));
            test.setBlock(AT.relative(to).above(), Blocks.AIR);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void beltSpeedOfAPlayerStaysBounded(GameTestHelper test) {
        test.setBlock(AT.below(), Blocks.STONE);
        test.setBlock(AT, belt("plate_push", Direction.EAST));
        with(test, player -> {
            Vec3 at = player.position();
            double last = 0;
            // The server works out the player's tick, then puts them back where their client said they are.
            for (int i = 0; i < 40; i++) {
                last = player.getDeltaMovement().x;
                touchNow(test, player);
                player.doTick();
                player.setPos(at);
            }
            test.assertTrue(last > 0.05 && last < 0.6, "The belt must carry at a steady speed, not " + last);
        });
    }
    private static void touchNow(GameTestHelper test, ServerPlayer player) {
        var state = (BlockState) test.getBlockState(AT);
        ((Plates.Belt) state.getBlock()).carry(state, test.getLevel(), test.absolutePos(AT), player);
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void vectorPlateThrowsAlongItsSettings(GameTestHelper test) {
        test.setBlock(AT, CyclicMachines.block("plate_vector"));
        var plate = (VectorPlate) test.getBlockEntity(AT);
        var saved = plate.saveWithoutMetadata();
        saved.putInt("vectorAngle", 30);
        saved.putInt("vectorYaw", 270);
        saved.putInt("vectorPower", 200);
        plate.load(saved);
        var pig = test.spawn(EntityType.PIG, AT);
        touch(test, AT, pig);
        near(test, pig.getDeltaMovement().x, 2 * Math.cos(Math.toRadians(30)), "Yaw 270 is east");
        near(test, pig.getDeltaMovement().y, 1, "Half the strength goes up");
        near(test, pig.getDeltaMovement().z, 0, "Nothing goes sideways");
        pig.setDeltaMovement(Vec3.ZERO);
        saved.putInt("redst", 1);
        saved.remove("Redstone");
        plate.load(saved);
        touch(test, AT, pig);
        near(test, pig.getDeltaMovement().y, 0, "It must wait for redstone");
        test.setBlock(AT.north(), Blocks.REDSTONE_BLOCK);
        touch(test, AT, pig);
        near(test, pig.getDeltaMovement().y, 1, "A signal must arm it");
        pig.discard();
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void vectorPlateSettingsTravelWithItsItem(GameTestHelper test) {
        Block block = CyclicMachines.block("plate_vector");
        test.setBlock(AT, block);
        var plate = (VectorPlate) test.getBlockEntity(AT);
        with(test, player -> {
            var panel = new Panel(1, player.getInventory(), plate);
            panel.clicked(3, 0, net.minecraft.world.inventory.ClickType.PICKUP, player);
            panel.clicked(8, 0, net.minecraft.world.inventory.ClickType.PICKUP, player);
            var drops = Block.getDrops(test.getBlockState(AT), test.getLevel(), plate.getBlockPos(), plate);
            test.assertTrue(drops.size() == 1 && drops.get(0).getTag().getInt("vectorAngle") == 50
                && drops.get(0).getTag().getInt("vectorPower") == 70, "The item must keep the settings: " + drops.get(0).getTag());
            test.setBlock(AT.above(), block);
            player.setItemInHand(InteractionHand.MAIN_HAND, drops.get(0));
            BlockPos other = test.absolutePos(AT.above());
            test.getLevel().getBlockState(other).attack(test.getLevel(), other, player);
            test.assertTrue(test.getBlockEntity(AT.above()).saveWithoutMetadata().getInt("vectorAngle") == 50, "A hit must copy the settings");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void everyPlateDropsItselfAndHasARecipe(GameTestHelper test) {
        for (String id : java.util.List.of("plate_launch_small", "plate_launch_med", "plate_launch_large", "plate_launch_extra",
        "plate_push", "plate_push_corner", "plate_push_med_angle", "plate_push_fast", "plate_push_fast_corner", "plate_push_fast_angle",
        "plate_push_slow", "plate_push_slow_corner", "plate_push_slow_angle", "plate_push_slowest", "plate_push_slowest_corner",
        "plate_push_slowest_angle", "plate_vector")) {
            Block block = CyclicMachines.block(id);
            test.setBlock(AT, block);
            var drops = Block.getDrops(test.getBlockState(AT), test.getLevel(), test.absolutePos(AT), test.getLevel().getBlockEntity(test.absolutePos(AT)));
            test.assertTrue(drops.size() == 1 && drops.get(0).is(block.asItem()), id + " must drop itself");
            test.assertTrue(test.getLevel().getRecipeManager().byKey(new net.minecraft.resources.ResourceLocation("forge_utilities", id)).isPresent(), id + " needs a recipe");
        }
        test.succeed();
    }
}
