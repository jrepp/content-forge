// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import net.minecraft.core.BlockPos;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.PushReaction;
import net.minecraft.world.phys.BlockHitResult;

final class TankBlock extends Block implements EntityBlock {
    private static final MapCodec<TankBlock> CODEC = Codec.BOOL.fieldOf("gas").xmap(TankBlock::new, b -> b.gas);
    final boolean gas;

    TankBlock(boolean gas) {
        super(Properties.ofFullCopy(Blocks.IRON_BLOCK).pushReaction(PushReaction.BLOCK));
        this.gas = gas;
    }

    @Override protected MapCodec<TankBlock> codec() { return CODEC; }
    @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) { return new TankEntity(pos, state); }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level world, BlockState state, BlockEntityType<T> type) {
        if (world.isClientSide || type != TankEntity.TYPE) return null;
        return (w, pos, s, entity) -> {
            if ((w.getGameTime() + pos.asLong()) % 10 == 0) ((TankEntity) entity).pump(w);
        };
    }

    @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player,
                                        InteractionHand hand, BlockHitResult hit) {
        if (!world.isClientSide && world.getBlockEntity(pos) instanceof TankEntity tank) tank.interact(player, hand);
        return InteractionResult.sidedSuccess(world.isClientSide);
    }
}
