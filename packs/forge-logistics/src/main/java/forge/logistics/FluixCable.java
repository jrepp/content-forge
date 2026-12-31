// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.ConnectingBlock;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.state.StateManager;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.WorldAccess;

/** Model arms track the same six neighbors traversed by the item router. */
final class FluixCable extends Block {
    FluixCable(Settings settings) {
        super(settings.nonOpaque().noCollision());
        var state = getDefaultState();
        for (var property : ConnectingBlock.FACING_PROPERTIES.values()) state = state.with(property, false);
        setDefaultState(state);
    }

    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
        for (var property : ConnectingBlock.FACING_PROPERTIES.values()) builder.add(property);
    }

    @Override public BlockState getPlacementState(ItemPlacementContext context) {
        return Block.postProcessState(getDefaultState(), context.getWorld(), context.getBlockPos());
    }

    @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState neighbor,
            WorldAccess world, BlockPos pos, BlockPos other) {
        boolean link = neighbor.isOf(this) || neighbor.getBlock() instanceof ItemRouter || neighbor.hasBlockEntity();
        return state.with(ConnectingBlock.FACING_PROPERTIES.get(side), link);
    }
}
