// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.entity.player.PlayerInventory;
import net.minecraft.inventory.CraftingInventory;
import net.minecraft.inventory.CraftingResultInventory;
import net.minecraft.inventory.Inventory;
import net.minecraft.item.ItemStack;
import net.minecraft.recipe.RecipeType;
import net.minecraft.screen.ScreenHandler;
import net.minecraft.screen.ScreenHandlerType;
import net.minecraft.screen.SimpleNamedScreenHandlerFactory;
import net.minecraft.screen.slot.CraftingResultSlot;
import net.minecraft.screen.slot.Slot;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;

/** A crafting table that keeps what is laid on it. One player at a time. */
final class Workbench extends Machine {
    private PlayerEntity user;

    Workbench(BlockPos pos, BlockState state) { super(pos, state, 9); }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (player.getWorld().isClient) return ActionResult.SUCCESS;
        // Two open grids over the same items could each hand out a result.
        if (user != null && user != player && user.currentScreenHandler instanceof Grid grid && grid.bench == this) {
            player.sendMessage(Text.literal("Someone is using this workbench"), true);
            return ActionResult.CONSUME;
        }
        player.openHandledScreen(new SimpleNamedScreenHandlerFactory(
            (id, inventory, viewer) -> new Grid(id, inventory, this), getCachedState().getBlock().getName()));
        user = player;
        return ActionResult.CONSUME;
    }

    static final class Grid extends ScreenHandler {
        final Workbench bench;
        private final CraftingInventory input;
        private final CraftingResultInventory result = new CraftingResultInventory();
        private final PlayerEntity player;

        Grid(int id, PlayerInventory inventory, Workbench bench) {
            super(ScreenHandlerType.CRAFTING, id);
            this.bench = bench;
            player = inventory.player;
            input = new CraftingInventory(this, 3, 3, bench.stacks);
            addSlot(new CraftingResultSlot(player, input, result, 0, 0, 0));
            for (int i = 0; i < 9; i++) addSlot(new Slot(input, i, 0, 0));
            for (int i = 0; i < 27; i++) addSlot(new Slot(inventory, i + 9, 0, 0));
            for (int i = 0; i < 9; i++) addSlot(new Slot(inventory, i, 0, 0));
            onContentChanged(input);
        }

        @Override public void onContentChanged(Inventory changed) {
            var world = player.getWorld();
            if (world.isClient) return;
            bench.markDirty();
            var recipe = world.getRecipeManager().getFirstMatch(RecipeType.CRAFTING, input, world).orElse(null);
            if (recipe != null) result.setLastRecipe(recipe);
            result.setStack(0, recipe == null ? ItemStack.EMPTY : recipe.value().craft(input, world.getRegistryManager()));
        }

        // A hopper can change the grid while it is open.
        @Override public void sendContentUpdates() {
            onContentChanged(input);
            super.sendContentUpdates();
        }

        @Override public ItemStack quickMove(PlayerEntity who, int index) {
            Slot slot = slots.get(index);
            if (!slot.hasStack()) return ItemStack.EMPTY;
            ItemStack stack = slot.getStack(), before = stack.copy();
            if (index == 0) {
                if (!insertItem(stack, 10, 46, true)) return ItemStack.EMPTY;
                slot.onQuickTransfer(stack, before);
            } else if (index < 10 ? !insertItem(stack, 10, 46, false) : !insertItem(stack, 1, 10, false)) return ItemStack.EMPTY;
            if (stack.isEmpty()) slot.setStack(ItemStack.EMPTY);
            else slot.markDirty();
            if (stack.getCount() == before.getCount()) return ItemStack.EMPTY;
            slot.onTakeItem(who, stack);
            if (index == 0) who.dropItem(stack, false);
            return before;
        }

        @Override public boolean canInsertIntoSlot(ItemStack stack, Slot slot) {
            return slot.inventory != result && super.canInsertIntoSlot(stack, slot);
        }
        @Override public boolean canUse(PlayerEntity who) { return bench.canPlayerUse(who); }
    }

    // It is a table, not a store for pipes.
    @Override boolean accepts(int slot, ItemStack stack) { return false; }
    @Override boolean gives(int slot) { return false; }
}
