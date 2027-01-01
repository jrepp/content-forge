// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.DirectionalPlaceContext;
import net.minecraft.world.level.block.state.BlockState;

/** Sets blocks into the space in front of it whenever that is empty. */
final class BlockPlacer extends Machine {
    BlockPlacer(BlockPos pos, BlockState state) { super(pos, state, 9); }

    @Override void tick(ServerLevel world) {
        if (!running()) return;
        var facing = getBlockState().getValue(MachineBlock.Omni.FACING);
        BlockPos target = worldPosition.relative(facing);
        if (!world.hasChunkAt(target) || !world.isEmptyBlock(target)) return;
        for (ItemStack stack : stacks) {
            if (!(stack.getItem() instanceof BlockItem item)) continue;
            item.place(new DirectionalPlaceContext(world, target, facing, stack, facing.getOpposite()));
            setChanged();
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
