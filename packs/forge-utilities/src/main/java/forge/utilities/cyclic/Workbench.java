// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.Container;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.inventory.ResultContainer;
import net.minecraft.world.inventory.ResultSlot;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.inventory.TransientCraftingContainer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.RecipeType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** A crafting table that keeps what is laid on it. One player at a time. */
final class Workbench extends Machine {
    private Player user;

    Workbench(BlockPos pos, BlockState state) { super(pos, state, 9); }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        if (player.level().isClientSide) return InteractionResult.SUCCESS;
        // Two open grids over the same items could each hand out a result.
        if (user != null && user != player && user.containerMenu instanceof Grid grid && grid.bench == this) {
            player.displayClientMessage(Component.literal("Someone is using this workbench"), true);
            return InteractionResult.CONSUME;
        }
        player.openMenu(new SimpleMenuProvider(
            (id, inventory, viewer) -> new Grid(id, inventory, this), getBlockState().getBlock().getName()));
        user = player;
        return InteractionResult.CONSUME;
    }

    static final class Grid extends AbstractContainerMenu {
        final Workbench bench;
        private final TransientCraftingContainer input;
        private final ResultContainer result = new ResultContainer();
        private final Player player;

        Grid(int id, Inventory inventory, Workbench bench) {
            super(MenuType.CRAFTING, id);
            this.bench = bench;
            player = inventory.player;
            input = new TransientCraftingContainer(this, 3, 3, bench.stacks);
            addSlot(new ResultSlot(player, input, result, 0, 0, 0));
            for (int i = 0; i < 9; i++) addSlot(new Slot(input, i, 0, 0));
            for (int i = 0; i < 27; i++) addSlot(new Slot(inventory, i + 9, 0, 0));
            for (int i = 0; i < 9; i++) addSlot(new Slot(inventory, i, 0, 0));
            slotsChanged(input);
        }

        @Override public void slotsChanged(Container changed) {
            var world = player.level();
            if (world.isClientSide) return;
            bench.setChanged();
            var recipe = world.getRecipeManager().getRecipeFor(RecipeType.CRAFTING, input, world).orElse(null);
            if (recipe != null) result.setRecipeUsed(recipe);
            result.setItem(0, recipe == null ? ItemStack.EMPTY : recipe.value().assemble(input, world.registryAccess()));
        }

        // A hopper can change the grid while it is open.
        @Override public void broadcastChanges() {
            slotsChanged(input);
            super.broadcastChanges();
        }

        @Override public ItemStack quickMoveStack(Player who, int index) {
            Slot slot = slots.get(index);
            if (!slot.hasItem()) return ItemStack.EMPTY;
            ItemStack stack = slot.getItem(), before = stack.copy();
            if (index == 0) {
                if (!moveItemStackTo(stack, 10, 46, true)) return ItemStack.EMPTY;
                slot.onQuickCraft(stack, before);
            } else if (index < 10 ? !moveItemStackTo(stack, 10, 46, false) : !moveItemStackTo(stack, 1, 10, false)) return ItemStack.EMPTY;
            if (stack.isEmpty()) slot.setByPlayer(ItemStack.EMPTY);
            else slot.setChanged();
            if (stack.getCount() == before.getCount()) return ItemStack.EMPTY;
            slot.onTake(who, stack);
            if (index == 0) who.drop(stack, false);
            return before;
        }

        @Override public boolean canTakeItemForPickAll(ItemStack stack, Slot slot) {
            return slot.container != result && super.canTakeItemForPickAll(stack, slot);
        }
        @Override public boolean stillValid(Player who) { return bench.stillValid(who); }
    }

    // It is a table, not a store for pipes.
    @Override boolean accepts(int slot, ItemStack stack) { return false; }
    @Override boolean gives(int slot) { return false; }
}
