// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** Holds 64 buckets. Stacked tanks drain downwards and a bucket works on the whole column. */
final class FluidTank extends Machine {
    private static final int CAPACITY = 64000, FLOW = 500, COLUMN = 16;

    FluidTank(BlockPos pos, BlockState state) {
        super(pos, state, 0);
        vat = new Vat(this, CAPACITY, null);
    }

    private static FluidTank at(Level world, BlockPos pos) {
        return world.hasChunkAt(pos) && world.getBlockEntity(pos) instanceof FluidTank tank ? tank : null;
    }

    @Override void tick(ServerLevel world) {
        FluidTank below = at(world, worldPosition.below());
        if (below != null && vat.volume > 0) vat.pour(below.vat, FLOW);
        BlockState before = getBlockState();
        BlockState after = before.setValue(MachineBlock.Glass.ABOVE, at(world, worldPosition.above()) != null)
            .setValue(MachineBlock.Glass.BELOW, below != null)
            .setValue(MachineBlock.Glass.CONTENTS, vat.look()).setValue(MachineBlock.Glass.LEVEL, vat.quarter());
        if (after != before) world.setBlock(worldPosition, after, Block.UPDATE_CLIENTS);
    }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        ItemStack held = player.getItemInHand(hand);
        // Let a player stack another tank on this one.
        if (held.is(getBlockState().getBlock().asItem())) return InteractionResult.PASS;
        if (player.level().isClientSide) return InteractionResult.SUCCESS;
        FluidTank next = this;
        for (int i = 0; i <= COLUMN && next != null; i++) {
            if (next.vat.bucket(player, hand)) break;
            next = at(level, next.worldPosition.above());
        }
        player.displayClientMessage(Component.literal(vat.describe()), true);
        return InteractionResult.CONSUME;
    }

    @Override int comparator() { return vat.volume == 0 ? 0 : 1 + (int) (14L * vat.volume / vat.capacity); }
}
