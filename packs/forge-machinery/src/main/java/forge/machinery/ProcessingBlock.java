// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import net.minecraft.core.BlockPos;
import net.minecraft.world.Containers;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.material.PushReaction;
import net.minecraft.world.phys.BlockHitResult;

final class ProcessingBlock extends HorizontalDirectionalBlock implements EntityBlock {
    static final String CELL = "flux_cell";
    private static final MapCodec<ProcessingBlock> CODEC = Codec.STRING.fieldOf("machine")
        .xmap(ProcessingBlock::new, b -> b.machine);
    final String machine;
    final boolean cell;

    ProcessingBlock(String machine) {
        super(Properties.ofFullCopy(Blocks.IRON_BLOCK).pushReaction(PushReaction.BLOCK)
            .lightLevel(state -> CELL.equals(machine) ? 12 : 0));
        this.machine = machine;
        cell = CELL.equals(machine);
        registerDefaultState(defaultBlockState().setValue(FACING, net.minecraft.core.Direction.NORTH));
    }

    @Override protected MapCodec<? extends HorizontalDirectionalBlock> codec() { return CODEC; }
    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING); }
    @Override public BlockState getStateForPlacement(BlockPlaceContext ctx) {
        return defaultBlockState().setValue(FACING, ctx.getHorizontalDirection().getOpposite());
    }
    @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) {
        return new ProcessingEntity(pos, state);
    }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level world, BlockState state, BlockEntityType<T> type) {
        if (world.isClientSide || cell || type != ProcessingEntity.TYPE) return null;
        return (w, pos, s, entity) -> ((ProcessingEntity) entity).process(w);
    }

    @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player,
                                         InteractionHand hand, BlockHitResult hit) {
        if (!world.isClientSide && world.getBlockEntity(pos) instanceof ProcessingEntity machine)
            machine.interact(player, hand);
        return InteractionResult.sidedSuccess(world.isClientSide);
    }

    @Override public void onRemove(BlockState state, Level world, BlockPos pos, BlockState next, boolean moved) {
        if (!world.isClientSide && !state.is(next.getBlock()) && world.getBlockEntity(pos) instanceof ProcessingEntity machine)
            Containers.dropContents(world, pos, machine);
        super.onRemove(state, world, pos, next, moved);
    }
}
