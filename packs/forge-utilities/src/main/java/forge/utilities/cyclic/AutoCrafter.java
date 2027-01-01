// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import net.minecraft.core.BlockPos;
import net.minecraft.core.NonNullList;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.TransientCraftingContainer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.RecipeType;
import net.minecraft.world.level.block.state.BlockState;

/** Crafts the recipe laid out in its middle grid. The grid is a pattern and is never used up. */
final class AutoCrafter extends Machine {
    private static final int GRID = 10, OUT = GRID + 9, END = OUT + 10, PERIOD = 20, COST = 25;

    AutoCrafter(BlockPos pos, BlockState state) { super(pos, state, END); }

    /** Never opened. Crafting inventories need an owner. */
    static final class Nobody extends AbstractContainerMenu {
        Nobody() { super(null, 0); }
        @Override public ItemStack quickMoveStack(Player player, int slot) { return ItemStack.EMPTY; }
        @Override public boolean stillValid(Player player) { return false; }
    }

    @Override void tick(ServerLevel world) {
        if (!running()) return;
        if (timer > 0) { timer--; return; }
        timer = PERIOD;
        var pattern = NonNullList.withSize(9, ItemStack.EMPTY);
        for (int i = 0; i < 9; i++) pattern.set(i, stacks.get(GRID + i).copyWithCount(1));
        if (pattern.stream().allMatch(ItemStack::isEmpty)) return;

        // Find every ingredient before anything is taken.
        int[] take = new int[GRID];
        for (ItemStack need : pattern) {
            if (need.isEmpty()) continue;
            int found = -1;
            for (int i = 0; i < GRID && found < 0; i++)
                if (ItemStack.isSameItemSameTags(need, stacks.get(i)) && take[i] < stacks.get(i).getCount()) found = i;
            if (found < 0) return;
            take[found]++;
        }
        var grid = new TransientCraftingContainer(new Nobody(), 3, 3, pattern);
        var recipe = world.getRecipeManager().getRecipeFor(RecipeType.CRAFTING, grid, world).orElse(null);
        if (recipe == null) return;
        var made = new ArrayList<ItemStack>();
        made.add(recipe.value().assemble(grid, world.registryAccess()));
        made.addAll(recipe.value().getRemainingItems(grid));
        made.removeIf(ItemStack::isEmpty);
        if (made.isEmpty()) return;
        var before = new ArrayList<ItemStack>();
        for (int i = OUT; i < END; i++) before.add(stacks.get(i).copy());
        if (!store(made, OUT, END)) return;
        if (!pay(COST)) {
            for (int i = OUT; i < END; i++) stacks.set(i, before.get(i - OUT));
            return;
        }
        for (int i = 0; i < GRID; i++) stacks.get(i).shrink(take[i]);
        setChanged();
    }

    @Override boolean accepts(int slot, ItemStack stack) { return slot < GRID; }
    @Override boolean gives(int slot) { return slot >= OUT; }
    @Override boolean edits(int slot) { return slot >= GRID && slot < OUT; }

    @Override int rows() { return 4; }
    @Override void layout(Panel panel) {
        // Ingredients on the left, the recipe in the middle, results on the right.
        for (int i = 0; i < GRID; i++) {
            panel.slot(i % 3, i / 3, i);
            panel.slot(6 + i % 3, i / 3, OUT + i);
        }
        for (int i = 0; i < 9; i++) panel.slot(3 + i % 3, i / 3, GRID + i);
        panel.redstone(3, 3);
        panel.energy(5, 3);
    }
}
