// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.PipeBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;

/** Model arms track the same six neighbors traversed by the item router. */
final class FluixCable extends Block {
    FluixCable(Properties settings) {
        super(settings.noOcclusion().noCollission());
        var state = defaultBlockState();
        for (var property : PipeBlock.PROPERTY_BY_DIRECTION.values()) state = state.setValue(property, false);
        registerDefaultState(state);
    }

    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        for (var property : PipeBlock.PROPERTY_BY_DIRECTION.values()) builder.add(property);
    }

    @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
        return Block.updateFromNeighbourShapes(defaultBlockState(), context.getLevel(), context.getClickedPos());
    }

    @Override public BlockState updateShape(BlockState state, Direction side, BlockState neighbor,
            LevelAccessor world, BlockPos pos, BlockPos other) {
        boolean link = neighbor.is(this) || neighbor.getBlock() instanceof ItemRouter || neighbor.hasBlockEntity();
        return state.setValue(PipeBlock.PROPERTY_BY_DIRECTION.get(side), link);
    }
}
