// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.Consumer;
import com.google.gson.Gson;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import net.minecraft.registry.Registries;
import net.minecraft.util.Identifier;
import net.minecraft.state.property.Property;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityType;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.Hand;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.GameMode;

public final class PlateTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    private static BlockState belt(String id, Direction facing) { return CyclicMachines.block(id).getDefaultState().with(Plates.Belt.FACING, facing); }
    private static BlockState belt(String id, Direction facing, boolean flipped) { return belt(id, facing).with(Plates.Belt.FLIPPED, flipped); }
    private static void touch(TestContext test, BlockPos at, Entity entity) {
        BlockPos pos = test.getAbsolutePos(at);
        BlockState state = test.getWorld().getBlockState(pos);
        state.getBlock().onEntityCollision(state, test.getWorld(), pos, entity);
    }
    private static void near(TestContext test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-3, message + ": " + actual);
    }
    /** Places a belt the way a player does, next to what is already there. */
    private static BlockState lay(TestContext test, BlockPos at) {
        test.setBlockState(at, belt("plate_push", Direction.NORTH));
        BlockPos pos = test.getAbsolutePos(at);
        BlockState state = test.getWorld().getBlockState(pos);
        state.getBlock().onPlaced(test.getWorld(), pos, state, null, ItemStack.EMPTY);
        return test.getBlockState(at);
    }
    private static void expect(TestContext test, BlockState actual, BlockState wanted) { test.assertTrue(actual == wanted, "Got " + actual + ", wanted " + wanted); }

    private static void with(TestContext test, Consumer<ServerPlayerEntity> body) {
        ServerPlayerEntity player = test.createMockCreativeServerPlayerInWorld();
        try {
            player.changeGameMode(GameMode.SURVIVAL);
            player.refreshPositionAndAngles(test.getAbsolutePos(AT), 0, 0);
            player.prevX = player.getX();
            player.prevZ = player.getZ();
            body.accept(player);
        } finally {
            test.getWorld().getServer().getPlayerManager().remove(player);
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void slimePlatesLaunchByStrengthAndSpareSneakers(TestContext test) {
        with(test, player -> {
            var pig = test.spawnEntity(EntityType.PIG, AT);
            String[] ids = {"plate_launch_small", "plate_launch_med", "plate_launch_large", "plate_launch_extra"};
            double[] power = {0.8, 1.3, 1.8, 5.1};
            for (int i = 0; i < ids.length; i++) {
                test.setBlockState(AT, CyclicMachines.block(ids[i]));
                pig.setVelocity(0.1, -1, 0);
                touch(test, AT, pig);
                near(test, pig.getVelocity().y, power[i], ids[i]);
                near(test, pig.getVelocity().x, 0.1, "Sideways speed must stay");
            }
            player.setSneaking(true);
            touch(test, AT, player);
            near(test, player.getVelocity().y, 0, "A sneaking player");
            player.setSneaking(false);
            player.prevX = player.getX() - 0.2;
            touch(test, AT, player);
            near(test, player.getVelocity().y, 5.1, "A player");
            near(test, player.getVelocity().x, 0.2, "A running player must keep their speed");
            test.assertTrue(player.velocityModified, "The client must hear of it");
            pig.discard();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void launchedPlayersBounceInsteadOfTakingFallDamage(TestContext test) {
        test.setBlockState(AT, CyclicMachines.block("plate_launch_med"));
        with(test, player -> {
            // A player who has just joined cannot be hurt for three seconds.
            for (int i = 0; i < 61; i++) player.tick();
            player.timeUntilRegen = 0;
            player.fallDistance = 10;
            player.handleFallDamage(10, 1, test.getWorld().getDamageSources().fall());
            float hurt = player.getHealth();
            test.assertTrue(hurt < player.getMaxHealth(), "A plain fall must hurt");
            touch(test, AT, player);
            player.timeUntilRegen = 0;
            player.fallDistance = 10;
            player.setVelocity(0, -1, 0);
            player.handleFallDamage(10, 1, test.getWorld().getDamageSources().fall());
            test.assertTrue(player.getHealth() == hurt, "A launched player must not be hurt");
            test.assertTrue(player.getVelocity().y > 1, "They must bounce");
            player.setSneaking(true);
            player.timeUntilRegen = 0;
            player.handleFallDamage(10, 1, test.getWorld().getDamageSources().fall());
            test.assertTrue(player.getHealth() < hurt, "Sneaking must give the bounce up");
        });
    }

    private record Placement(int[] pos, String id, Map<String, String> properties) {}
    private record Motion(double[] start, int[] finish) {}
    private record Corner(Placement[] placements, Motion motion) {}

    private static <T extends Comparable<T>> BlockState with(BlockState state, Property<T> property, String value) {
        return state.with(property, property.parse(value).orElseThrow());
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void beltsCarryItemsRoundACornerAndUpARamp(TestContext test) throws java.io.IOException {
        Corner corner;
        try (var stream = Objects.requireNonNull(PlateTests.class.getResourceAsStream("/corners/conveyor.json"))) {
            corner = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Corner.class);
        }
        // The template floor is one block above the studio origin.
        for (var row : corner.placements) {
            var block = Registries.BLOCK.getOrEmpty(new Identifier(row.id)).orElseThrow();
            var state = block.getDefaultState();
            if (row.properties != null) for (var entry : row.properties.entrySet()) {
                var prop = Objects.requireNonNull(block.getStateManager().getProperty(entry.getKey()));
                state = with(state, prop, entry.getValue());
            }
            test.setBlockState(new BlockPos(row.pos[0], row.pos[1] + 1, row.pos[2]), state);
        }
        var start = corner.motion.start;
        var finish = corner.motion.finish;
        var item = test.spawnItem(Items.STICK, (float) start[0], (float) start[1] + 1, (float) start[2]);
        item.setVelocity(Vec3d.ZERO);
        test.addInstantFinalTask(() -> {
            Vec3d at = test.getRelative(item.getPos());
            test.assertTrue(at.x >= finish[0] && at.x < finish[0] + 1 && at.y > finish[1] + 0.9
                && at.z > finish[2] + 0.5 && at.z < finish[2] + 3, "The item must reach the upper belt, but is at " + at);
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void flippedRampCarriesThingsDown(TestContext test) {
        test.setBlockState(AT, belt("plate_push_med_angle", Direction.EAST, true));
        var pig = test.spawnEntity(EntityType.PIG, AT);
        touch(test, AT, pig);
        test.assertTrue(pig.getVelocity().x < -0.1 && pig.getVelocity().y < -0.1, "It must move west and down");
        pig.discard();
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void newBeltsJoinTheirNeighbors(TestContext test) {
        BlockPos north = AT.north(), south = AT.south(), west = AT.west(), east = AT.east();
        expect(test, lay(test, AT), belt("plate_push", Direction.NORTH));
        for (Direction from : Direction.Type.HORIZONTAL) for (boolean left : new boolean[] {false, true}) {
            Direction heading = from.getOpposite(), to = left ? heading.rotateYCounterclockwise() : heading.rotateYClockwise();
            for (BlockPos pos : new BlockPos[] {north, south, west, east}) test.setBlockState(pos, Blocks.AIR);
            test.setBlockState(AT.offset(from), belt("plate_push", heading));
            test.setBlockState(AT.offset(to), belt("plate_push", to));
            BlockState corner = lay(test, AT);
            expect(test, corner, belt("plate_push_corner", heading, left));
            test.assertTrue(((Plates.Belt) corner.getBlock()).flow(corner) == to, "The corner must lead to the next belt");
            test.setBlockState(AT.offset(to), Blocks.AIR);
            expect(test, lay(test, AT), belt("plate_push", heading));
            test.setBlockState(AT.offset(from), Blocks.AIR);
            test.setBlockState(AT.offset(to).up(), belt("plate_push_fast", to));
            expect(test, lay(test, AT), belt("plate_push_med_angle", to, false));
            test.setBlockState(AT.offset(to).up(), belt("plate_push_fast", to.getOpposite()));
            expect(test, lay(test, AT), belt("plate_push_med_angle", to, true));
            test.setBlockState(AT.offset(to).up(), Blocks.AIR);
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void beltSpeedOfAPlayerStaysBounded(TestContext test) {
        test.setBlockState(AT.down(), Blocks.STONE);
        test.setBlockState(AT, belt("plate_push", Direction.EAST));
        with(test, player -> {
            Vec3d at = player.getPos();
            double last = 0;
            // The server works out the player's tick, then puts them back where their client said they are.
            for (int i = 0; i < 40; i++) {
                last = player.getVelocity().x;
                touchNow(test, player);
                player.playerTick();
                player.setPosition(at);
            }
            test.assertTrue(last > 0.05 && last < 0.6, "The belt must carry at a steady speed, not " + last);
        });
    }
    private static void touchNow(TestContext test, ServerPlayerEntity player) {
        var state = (BlockState) test.getBlockState(AT);
        ((Plates.Belt) state.getBlock()).carry(state, test.getWorld(), test.getAbsolutePos(AT), player);
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void vectorPlateThrowsAlongItsSettings(TestContext test) {
        test.setBlockState(AT, CyclicMachines.block("plate_vector"));
        var plate = (VectorPlate) test.getBlockEntity(AT);
        var saved = plate.createNbt();
        saved.putInt("vectorAngle", 30);
        saved.putInt("vectorYaw", 270);
        saved.putInt("vectorPower", 200);
        plate.readNbt(saved);
        var pig = test.spawnEntity(EntityType.PIG, AT);
        touch(test, AT, pig);
        near(test, pig.getVelocity().x, 2 * Math.cos(Math.toRadians(30)), "Yaw 270 is east");
        near(test, pig.getVelocity().y, 1, "Half the strength goes up");
        near(test, pig.getVelocity().z, 0, "Nothing goes sideways");
        pig.setVelocity(Vec3d.ZERO);
        saved.putInt("redst", 1);
        saved.remove("Redstone");
        plate.readNbt(saved);
        touch(test, AT, pig);
        near(test, pig.getVelocity().y, 0, "It must wait for redstone");
        test.setBlockState(AT.north(), Blocks.REDSTONE_BLOCK);
        touch(test, AT, pig);
        near(test, pig.getVelocity().y, 1, "A signal must arm it");
        pig.discard();
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void vectorPlateSettingsTravelWithItsItem(TestContext test) {
        Block block = CyclicMachines.block("plate_vector");
        test.setBlockState(AT, block);
        var plate = (VectorPlate) test.getBlockEntity(AT);
        with(test, player -> {
            var panel = new Panel(1, player.getInventory(), plate);
            panel.onSlotClick(3, 0, net.minecraft.screen.slot.SlotActionType.PICKUP, player);
            panel.onSlotClick(8, 0, net.minecraft.screen.slot.SlotActionType.PICKUP, player);
            var drops = Block.getDroppedStacks(test.getBlockState(AT), test.getWorld(), plate.getPos(), plate);
            test.assertTrue(drops.size() == 1 && drops.get(0).getNbt().getInt("vectorAngle") == 50
                && drops.get(0).getNbt().getInt("vectorPower") == 70, "The item must keep the settings: " + drops.get(0).getNbt());
            test.setBlockState(AT.up(), block);
            player.setStackInHand(Hand.MAIN_HAND, drops.get(0));
            BlockPos other = test.getAbsolutePos(AT.up());
            test.getWorld().getBlockState(other).onBlockBreakStart(test.getWorld(), other, player);
            test.assertTrue(test.getBlockEntity(AT.up()).createNbt().getInt("vectorAngle") == 50, "A hit must copy the settings");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void everyPlateDropsItselfAndHasARecipe(TestContext test) {
        for (String id : java.util.List.of("plate_launch_small", "plate_launch_med", "plate_launch_large", "plate_launch_extra",
        "plate_push", "plate_push_corner", "plate_push_med_angle", "plate_push_fast", "plate_push_fast_corner", "plate_push_fast_angle",
        "plate_push_slow", "plate_push_slow_corner", "plate_push_slow_angle", "plate_push_slowest", "plate_push_slowest_corner",
        "plate_push_slowest_angle", "plate_vector")) {
            Block block = CyclicMachines.block(id);
            test.setBlockState(AT, block);
            var drops = Block.getDroppedStacks(test.getBlockState(AT), test.getWorld(), test.getAbsolutePos(AT), test.getWorld().getBlockEntity(test.getAbsolutePos(AT)));
            test.assertTrue(drops.size() == 1 && drops.get(0).isOf(block.asItem()), id + " must drop itself");
            test.assertTrue(test.getWorld().getRecipeManager().get(new net.minecraft.util.Identifier("forge_utilities", id)).isPresent(), id + " needs a recipe");
        }
        test.complete();
    }
}
