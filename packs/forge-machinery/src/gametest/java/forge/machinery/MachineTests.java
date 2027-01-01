// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.Container;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.HopperBlock;
import net.minecraft.world.level.block.entity.BlockEntity;

/** Machines that make items, each next to a flux cell. One cycle takes 80 ticks of power. */
public final class MachineTests implements FabricGameTest {
    private static final int CYCLE = 80;
    private static final BlockPos MACHINE = new BlockPos(3, 3, 3);
    private static final String INFUSER = "metallurgic_infuser";

    private static Item item(String id) {
        return BuiltInRegistries.ITEM.getOptional(new ResourceLocation(id.contains(":") ? id : "forge_machinery:" + id)).orElseThrow();
    }

    private static Container place(GameTestHelper test, BlockPos pos, String machine, boolean powered) {
        test.setBlock(pos, BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_machinery", machine)));
        if (powered) {
            test.setBlock(pos.north(), BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_machinery:flux_cell")));
            entity(test, pos.north()).setItem(0, new ItemStack(Items.COAL, 4));
        }
        return entity(test, pos);
    }

    private static Container entity(GameTestHelper test, BlockPos pos) {
        return (Container) test.getBlockEntity(pos);
    }

    private static void holds(GameTestHelper test, Container machine, int slot, Item item, int count) {
        ItemStack stack = machine.getItem(slot);
        test.assertTrue(count == 0 ? stack.isEmpty() : stack.is(item) && stack.getCount() == count,
            "Slot " + slot + " holds " + stack + " instead of " + count + " " + item);
    }

    private static List<JsonObject> recipes() {
        var found = new ArrayList<JsonObject>();
        try (var reader = new InputStreamReader(MachineTests.class.getResourceAsStream("/forge_machinery-machines.json"), StandardCharsets.UTF_8)) {
            for (var recipe : JsonParser.parseReader(reader).getAsJsonObject().getAsJsonArray("recipes")) found.add(recipe.getAsJsonObject());
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return found;
    }

    /** Runs every recipe of the file once, each in a machine of its own. */
    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 3 * CYCLE)
    public void everyRecipeMakesItsItem(GameTestHelper test) {
        var all = recipes();
        var machines = new ArrayList<Container>();
        for (int i = 0; i < all.size(); i++) {
            var recipe = all.get(i);
            // Two blocks apart, so that no cell touches the machine of another recipe
            var machine = place(test, new BlockPos(1 + i % 3 * 2, 1 + i / 9 * 2, 1 + i / 3 % 3 * 2 + 1), recipe.get("machine").getAsString(), true);
            machine.setItem(0, new ItemStack(item(recipe.get("input").getAsString()), 2));
            if (recipe.has("infusion")) machine.setItem(2, new ItemStack(item(recipe.get("infusion").getAsString()), 2));
            machines.add(machine);
        }
        test.runAfterDelay(CYCLE + 20, () -> {
            for (int i = 0; i < all.size(); i++) {
                var recipe = all.get(i);
                holds(test, machines.get(i), 1, item(recipe.get("result").getAsString()), recipe.get("count").getAsInt());
                holds(test, machines.get(i), 0, item(recipe.get("input").getAsString()), 1);
                if (recipe.has("infusion")) holds(test, machines.get(i), 2, item(recipe.get("infusion").getAsString()), 1);
            }
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 3 * CYCLE)
    public void needsPowerAndInfusion(GameTestHelper test) {
        var dark = place(test, MACHINE, INFUSER, false);
        var plain = place(test, MACHINE.east(2), INFUSER, true);
        var wrong = place(test, MACHINE.west(2), INFUSER, true);
        dark.setItem(0, new ItemStack(Items.IRON_INGOT));
        dark.setItem(2, new ItemStack(Items.REDSTONE));
        plain.setItem(0, new ItemStack(Items.IRON_INGOT));
        wrong.setItem(0, new ItemStack(Items.IRON_INGOT));
        wrong.setItem(2, new ItemStack(item("diamond_dust")));
        test.runAfterDelay(CYCLE + 20, () -> {
            for (var machine : List.of(dark, plain, wrong)) {
                holds(test, machine, 1, null, 0);
                holds(test, machine, 0, Items.IRON_INGOT, 1);
            }
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 3 * CYCLE)
    public void waitsForRoomInTheOutput(GameTestHelper test) {
        var other = place(test, MACHINE, INFUSER, true);
        var full = place(test, MACHINE.east(2), "enrichment_chamber", true);
        other.setItem(0, new ItemStack(Items.IRON_INGOT));
        other.setItem(2, new ItemStack(Items.REDSTONE));
        other.setItem(1, new ItemStack(item("atomic_alloy")));
        full.setItem(0, new ItemStack(Items.OBSIDIAN));
        full.setItem(1, new ItemStack(item("obsidian_dust"), 61));
        test.runAfterDelay(CYCLE + 20, () -> {
            holds(test, other, 1, item("atomic_alloy"), 1);
            holds(test, other, 2, Items.REDSTONE, 1);
            holds(test, full, 1, item("obsidian_dust"), 61);
            holds(test, full, 0, Items.OBSIDIAN, 1);
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void playersFillAndEmptyIt(GameTestHelper test) {
        var machine = place(test, MACHINE, INFUSER, false);
        Player player = test.makeMockSurvivalPlayer();
        for (Item item : new Item[] {Items.IRON_INGOT, Items.REDSTONE, Items.DIRT}) {
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(item, 2));
            test.useBlock(MACHINE, player);
            test.assertTrue(player.getMainHandItem().getCount() == (item == Items.DIRT ? 2 : 1), "Wrong amount taken of " + item);
        }
        holds(test, machine, 0, Items.IRON_INGOT, 1);
        holds(test, machine, 2, Items.REDSTONE, 1);
        machine.setItem(1, new ItemStack(item("enriched_alloy"), 3));
        player.setItemInHand(InteractionHand.MAIN_HAND, ItemStack.EMPTY);
        test.useBlock(MACHINE, player);
        test.assertTrue(player.getInventory().countItem(item("enriched_alloy")) == 3, "The result was not handed out");
        for (Item item : new Item[] {Items.IRON_INGOT, Items.REDSTONE}) {
            player.getInventory().clearContent();
            player.setShiftKeyDown(true);
            test.useBlock(MACHINE, player);
            test.assertTrue(player.getInventory().countItem(item) == 1, "Sneaking did not give back " + item);
        }
        test.assertTrue(machine.isEmpty(), "Something was left behind");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 100)
    public void hoppersUseTheirSides(GameTestHelper test) {
        var machine = place(test, MACHINE, INFUSER, false);
        machine.setItem(1, new ItemStack(item("enriched_alloy")));
        test.setBlock(MACHINE.above(), Blocks.HOPPER);
        entity(test, MACHINE.above()).setItem(0, new ItemStack(Items.IRON_INGOT));
        entity(test, MACHINE.above()).setItem(1, new ItemStack(Items.REDSTONE));
        test.setBlock(MACHINE.east(), Blocks.HOPPER.defaultBlockState().setValue(HopperBlock.FACING, net.minecraft.core.Direction.WEST));
        entity(test, MACHINE.east()).setItem(0, new ItemStack(item("diamond_dust")));
        entity(test, MACHINE.east()).setItem(1, new ItemStack(Items.IRON_INGOT));
        test.setBlock(MACHINE.below(), Blocks.HOPPER);
        test.runAfterDelay(60, () -> {
            holds(test, machine, 0, Items.IRON_INGOT, 1);
            holds(test, machine, 2, item("diamond_dust"), 1);
            holds(test, machine, 1, null, 0);
            holds(test, entity(test, MACHINE.above()), 1, Items.REDSTONE, 1);
            holds(test, entity(test, MACHINE.east()), 1, Items.IRON_INGOT, 1);
            holds(test, entity(test, MACHINE.below()), 0, item("enriched_alloy"), 1);
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 3 * CYCLE)
    public void keepsItsWorkWhenSavedAndDropsItWhenBroken(GameTestHelper test) {
        var machine = place(test, MACHINE, INFUSER, true);
        machine.setItem(0, new ItemStack(Items.IRON_INGOT));
        machine.setItem(2, new ItemStack(Items.REDSTONE));
        test.runAfterDelay(CYCLE / 2, () -> {
            var saved = ((BlockEntity) machine).saveWithFullMetadata();
            test.assertTrue(saved.getInt("Progress") > 0, "No progress was saved");
            var loaded = BlockEntity.loadStatic(test.absolutePos(MACHINE), test.getBlockState(MACHINE), saved);
            test.assertTrue(loaded != null && loaded.saveWithFullMetadata().equals(saved), "The machine changed when it was loaded");
            test.setBlock(MACHINE, Blocks.AIR);
            test.assertItemEntityPresent(Items.IRON_INGOT, MACHINE, 2);
            test.assertItemEntityPresent(Items.REDSTONE, MACHINE, 2);
            test.succeed();
        });
    }
}
