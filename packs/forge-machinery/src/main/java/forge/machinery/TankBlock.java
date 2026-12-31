// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import net.minecraft.block.*;
import net.minecraft.block.entity.*;
import net.minecraft.block.piston.PistonBehavior;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

final class TankBlock extends Block implements BlockEntityProvider {
    private static final MapCodec<TankBlock> CODEC = Codec.BOOL.fieldOf("gas").xmap(TankBlock::new, b -> b.gas);
    final boolean gas;

    TankBlock(boolean gas) {
        super(Settings.copy(Blocks.IRON_BLOCK).pistonBehavior(PistonBehavior.BLOCK));
        this.gas = gas;
    }

    @Override protected MapCodec<TankBlock> getCodec() { return CODEC; }
    @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) { return new TankEntity(pos, state); }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(World world, BlockState state, BlockEntityType<T> type) {
        if (world.isClient || type != TankEntity.TYPE) return null;
        return (w, pos, s, entity) -> {
            if ((w.getTime() + pos.asLong()) % 10 == 0) ((TankEntity) entity).pump(w);
        };
    }

    @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player,
                                        Hand hand, BlockHitResult hit) {
        if (!world.isClient && world.getBlockEntity(pos) instanceof TankEntity tank) tank.interact(player, hand);
        return ActionResult.success(world.isClient);
    }
}
