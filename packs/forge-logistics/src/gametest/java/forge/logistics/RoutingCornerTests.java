// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import com.google.gson.Gson;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.Container;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;

public final class RoutingCornerTests implements FabricGameTest {
    private record Placement(int[] pos, String id, Map<String, String> properties) {}
    private record Corner(Placement[] placements, Map<String, int[]> stations) {
        BlockPos station(String name) {
            return position(Objects.requireNonNull(stations.get(name), name));
        }
    }

    private static BlockPos position(int[] coords) {
        return new BlockPos(coords[0], coords[1] + 1, coords[2]);
    }

    private static <T extends Comparable<T>> BlockState with(BlockState state, Property<T> property, String value) {
        return state.setValue(property, property.getValue(value).orElseThrow());
    }

    private static Corner place(GameTestHelper test, String file) throws IOException {
        Corner corner;
        try (var stream = Objects.requireNonNull(RoutingCornerTests.class.getResourceAsStream("/corners/" + file + ".json"))) {
            corner = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Corner.class);
        }
        for (var row : corner.placements()) {
            var block = BuiltInRegistries.BLOCK.getOptional(new ResourceLocation(row.id())).orElseThrow();
            var state = block.defaultBlockState();
            if (row.properties() != null) {
                for (var entry : row.properties().entrySet()) {
                    var property = Objects.requireNonNull(block.getStateDefinition().getProperty(entry.getKey()), entry.getKey());
                    state = with(state, property, entry.getValue());
                }
            }
            test.setBlock(position(row.pos()), state);
        }
        return corner;
    }

    private static Container inventory(GameTestHelper test, Corner corner, String station) {
        return (Container) test.getBlockEntity(corner.station(station));
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 100)
    public void controllerPausesThenRoutesAroundCorner(GameTestHelper test) throws IOException {
        var corner = place(test, "item-routing");
        var source = inventory(test, corner, "source");
        var result = inventory(test, corner, "result");
        test.setBlock(corner.station("switch"), Blocks.REDSTONE_BLOCK);
        source.setItem(0, new ItemStack(Items.IRON_INGOT, 3));
        test.runAfterDelay(32, () -> {
            test.assertTrue(source.countItem(Items.IRON_INGOT) == 3, "Powered controller extracted an item");
            test.assertTrue(result.isEmpty(), "Receiver filled while the controller was powered");
            test.setBlock(corner.station("switch"), Blocks.AIR);
        });
        test.succeedWhen(() -> {
            test.assertTrue(source.isEmpty(), "Controller has not emptied the source");
            test.assertTrue(result.countItem(Items.IRON_INGOT) == 3, "Receiver must get exactly three ingots");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 240)
    public void controllerFeedsPoweredEnrichmentChamber(GameTestHelper test) throws IOException {
        var corner = place(test, "ore-processing");
        var source = inventory(test, corner, "source");
        var machine = inventory(test, corner, "machine");
        var fuel = inventory(test, corner, "fuel");
        var result = inventory(test, corner, "result");
        var dust = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_machinery:obsidian_dust")).orElseThrow();
        source.setItem(0, new ItemStack(Items.OBSIDIAN));
        test.runAfterDelay(100, () -> {
            test.assertTrue(source.isEmpty(), "Controller did not extract the obsidian");
            test.assertTrue(machine.getItem(0).is(Items.OBSIDIAN), "Cable did not feed the machine's sided input");
            test.assertTrue(result.isEmpty(), "The unpowered machine produced an item");
            fuel.setItem(0, new ItemStack(Items.COAL));
        });
        test.succeedWhen(() -> {
            test.assertTrue(machine.getItem(0).isEmpty(), "Machine has not processed the obsidian");
            test.assertTrue(result.countItem(dust) == 4, "Output barrel must receive exactly four obsidian dust");
        });
    }
}
