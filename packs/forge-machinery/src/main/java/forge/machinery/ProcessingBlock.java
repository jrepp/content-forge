// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import net.minecraft.block.*;
import net.minecraft.block.entity.*;
import net.minecraft.block.piston.PistonBehavior;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.state.StateManager;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.ItemScatterer;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

final class ProcessingBlock extends HorizontalFacingBlock implements BlockEntityProvider {
    private static final MapCodec<ProcessingBlock> CODEC = Codec.BOOL.fieldOf("cell")
        .xmap(ProcessingBlock::new, b -> b.cell);
    final boolean cell;

    ProcessingBlock(boolean cell) {
        super(Settings.copy(Blocks.IRON_BLOCK).pistonBehavior(PistonBehavior.BLOCK)
            .luminance(state -> cell ? 12 : 0));
        this.cell = cell;
        setDefaultState(getDefaultState().with(FACING, net.minecraft.util.math.Direction.NORTH));
    }

    @Override protected MapCodec<? extends HorizontalFacingBlock> getCodec() { return CODEC; }
    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING); }
    @Override public BlockState getPlacementState(ItemPlacementContext ctx) {
        return getDefaultState().with(FACING, ctx.getHorizontalPlayerFacing().getOpposite());
    }
    @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) {
        return new ProcessingEntity(pos, state);
    }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(World world, BlockState state, BlockEntityType<T> type) {
        if (world.isClient || cell || type != ProcessingEntity.TYPE) return null;
        return (w, pos, s, entity) -> ((ProcessingEntity) entity).process(w);
    }

    @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player,
                                         Hand hand, BlockHitResult hit) {
        if (!world.isClient && world.getBlockEntity(pos) instanceof ProcessingEntity machine)
            machine.interact(player, hand);
        return ActionResult.success(world.isClient);
    }

    @Override public void onStateReplaced(BlockState state, World world, BlockPos pos, BlockState next, boolean moved) {
        if (!world.isClient && !state.isOf(next.getBlock()) && world.getBlockEntity(pos) instanceof ProcessingEntity machine)
            ItemScatterer.spawn(world, pos, machine);
        super.onStateReplaced(state, world, pos, next, moved);
    }
}
