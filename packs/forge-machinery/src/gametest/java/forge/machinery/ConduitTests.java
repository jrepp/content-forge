// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.PipeBlock;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;

public final class ConduitTests implements FabricGameTest {
    private static final BlockPos CENTER = new BlockPos(3, 3, 3);
    private static final String POWER = "copper_flux_cable", LIQUID = "mechanical_pipe", GAS = "pressurized_tube";

    private static Block block(String id) {
        return BuiltInRegistries.BLOCK.getOptional(new ResourceLocation("forge_machinery", id)).orElseThrow();
    }

    private static void check(GameTestHelper test, Direction side, boolean expected) {
        var state = test.getBlockState(CENTER);
        test.assertTrue(state.getValue(PipeBlock.PROPERTY_BY_DIRECTION.get(side)) == expected,
            "Unexpected " + side + " arm on " + state);
    }

    private static JsonObject asset(String path) throws IOException {
        var stream = ConduitTests.class.getResourceAsStream("/assets/forge_machinery/" + path + ".json");
        if (stream == null) throw new IOException("Missing " + path);
        try (var reader = new InputStreamReader(stream, StandardCharsets.UTF_8)) {
            return JsonParser.parseReader(reader).getAsJsonObject();
        }
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void sixModelArmsMeetTheCore(GameTestHelper test) throws IOException {
        for (var name : new String[] {POWER, LIQUID, GAS}) {
            var parts = asset("blockstates/" + name).getAsJsonArray("multipart");
            var models = "forge_machinery:block/" + name;
            var root = parts.get(0).getAsJsonObject();
            test.assertTrue(!root.has("when") && root.getAsJsonObject("apply").get("model").getAsString().equals(models + "_core"),
                "Missing unconditional core for " + name);
            var directions = new HashSet<String>();
            for (int i = 1; i < parts.size(); i++) {
                var part = parts.get(i).getAsJsonObject();
                var condition = part.getAsJsonObject("when");
                var apply = part.getAsJsonObject("apply");
                var x = apply.has("x") ? apply.get("x").getAsInt() : 0;
                var y = apply.has("y") ? apply.get("y").getAsInt() : 0;
                String side = switch (x + "," + y) {
                    case "0,0" -> "north";
                    case "0,90" -> "east";
                    case "0,180" -> "south";
                    case "0,270" -> "west";
                    case "270,0" -> "up";
                    case "90,0" -> "down";
                    default -> throw new IllegalArgumentException("Unsupported arm orientation");
                };
                test.assertTrue(condition.size() == 1 && condition.has(side) && condition.get(side).getAsBoolean()
                    && apply.get("model").getAsString().equals(models + "_arm") && directions.add(side),
                    "Unexpected " + side + " arm for " + name);
            }
            test.assertTrue(directions.size() == 6, "Incomplete " + name);
            var core = asset("models/block/" + name + "_core").getAsJsonArray("elements").get(0).getAsJsonObject();
            var arm = asset("models/block/" + name + "_arm").getAsJsonArray("elements").get(0).getAsJsonObject();
            test.assertTrue(arm.getAsJsonArray("from").get(2).getAsInt() == 0 &&
                arm.getAsJsonArray("to").get(2).equals(core.getAsJsonArray("from").get(2)), "Gap in " + name);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void allSixtyFourMasks(GameTestHelper test) {
        for (var name : new String[] {POWER, LIQUID, GAS}) {
            Block line = block(name);
            test.assertTrue(line.getStateDefinition().getPossibleStates().size() == 64, "Wrong state budget");
            test.setBlock(CENTER, line);
            for (int mask = 0; mask < 64; mask++) {
                for (var side : Direction.values()) {
                    boolean connected = (mask & (1 << side.ordinal())) != 0;
                    test.setBlock(CENTER.relative(side), connected ? line : Blocks.AIR);
                }
                var restored = Block.updateFromNeighbourShapes(line.defaultBlockState(), test.getLevel(), test.absolutePos(CENTER));
                test.assertTrue(restored == test.getBlockState(CENTER), "Restored state differs from runtime links");
                for (var side : Direction.values()) check(test, side, (mask & (1 << side.ordinal())) != 0);
            }
            for (var side : Direction.values()) test.setBlock(CENTER.relative(side), Blocks.AIR);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void endpointTypesAndFacing(GameTestHelper test) {
        test.setBlock(CENTER, block(LIQUID));
        test.setBlock(CENTER.east(), block(GAS));
        test.setBlock(CENTER.west(), block("liquid_tank"));
        test.setBlock(CENTER.above(), block("gas_tank"));
        test.setBlock(CENTER.below(), block("flux_cell"));
        test.setBlock(CENTER.north(), block("electrolytic_separator"));
        test.setBlock(CENTER.south(), block("alloy_smelter"));
        check(test, Direction.EAST, false);
        check(test, Direction.WEST, true);
        check(test, Direction.UP, false);
        check(test, Direction.DOWN, false);
        check(test, Direction.NORTH, true);
        check(test, Direction.SOUTH, true);
        test.setBlock(CENTER.south(), block("alloy_smelter").defaultBlockState().setValue(BlockStateProperties.HORIZONTAL_FACING, Direction.WEST));
        check(test, Direction.SOUTH, false);
        for (String id : new String[] {GAS, POWER}) {
            var state = Block.updateFromNeighbourShapes(block(id).defaultBlockState(), test.getLevel(), test.absolutePos(CENTER));
            test.setBlock(CENTER, state);
            check(test, Direction.EAST, id.equals(GAS));
            check(test, Direction.WEST, false);
            check(test, Direction.UP, id.equals(GAS));
            check(test, Direction.DOWN, id.equals(POWER));
            check(test, Direction.NORTH, id.equals(POWER));
            check(test, Direction.SOUTH, id.equals(POWER));
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void powerFollowsElbowsAndStopsAfterEightCables(GameTestHelper test) {
        var start = new BlockPos(1, 1, 1);
        var world = test.getLevel();
        var from = test.absolutePos(start);
        test.setBlock(start, block("crusher"));
        for (int x = 2; x <= 6; x++) test.setBlock(new BlockPos(x, 1, 1), block(POWER));
        for (int z = 2; z <= 4; z++) test.setBlock(new BlockPos(6, 1, z), block(POWER));
        var end = new BlockPos(6, 1, 5);
        test.setBlock(end, block("flux_cell"));
        var cell = (ProcessingEntity) world.getBlockEntity(test.absolutePos(end));
        cell.receiveCharge();
        test.assertTrue(ProcessingEntity.drawPower(world, from), "Eight-cable corner failed");
        test.assertTrue(!ProcessingEntity.drawPower(world, from), "Charge used twice");
        test.setBlock(end, block(POWER));
        test.setBlock(end.above(), block("flux_cell"));
        cell = (ProcessingEntity) world.getBlockEntity(test.absolutePos(end.above()));
        cell.receiveCharge();
        test.assertTrue(!ProcessingEntity.drawPower(world, from), "Nine-cable route exceeded limit");
        test.succeed();
    }
}
