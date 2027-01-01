// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.BlockState;
import net.minecraft.item.AutomaticItemPlacementContext;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemStack;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.math.BlockPos;

/** Sets blocks into the space in front of it whenever that is empty. */
final class BlockPlacer extends Machine {
    BlockPlacer(BlockPos pos, BlockState state) { super(pos, state, 9); }

    @Override void tick(ServerWorld world) {
        if (!running()) return;
        var facing = getCachedState().get(MachineBlock.Omni.FACING);
        BlockPos target = pos.offset(facing);
        if (!world.isChunkLoaded(target) || !world.isAir(target)) return;
        for (ItemStack stack : stacks) {
            if (!(stack.getItem() instanceof BlockItem item)) continue;
            item.place(new AutomaticItemPlacementContext(world, target, facing, stack, facing.getOpposite()));
            markDirty();
            return;
        }
    }

    @Override boolean accepts(int slot, ItemStack stack) { return stack.getItem() instanceof BlockItem; }

    @Override int rows() { return 2; }
    @Override void layout(Panel panel) {
        for (int i = 0; i < 9; i++) panel.slot(i, 0, i);
        panel.redstone(0, 1);
    }
}
