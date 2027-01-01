// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

/** Holds 64 buckets. Stacked tanks drain downwards and a bucket works on the whole column. */
final class FluidTank extends Machine {
    private static final int CAPACITY = 64000, FLOW = 500, COLUMN = 16;

    FluidTank(BlockPos pos, BlockState state) {
        super(pos, state, 0);
        vat = new Vat(this, CAPACITY, null);
    }

    private static FluidTank at(World world, BlockPos pos) {
        return world.isChunkLoaded(pos) && world.getBlockEntity(pos) instanceof FluidTank tank ? tank : null;
    }

    @Override void tick(ServerWorld world) {
        FluidTank below = at(world, pos.down());
        if (below != null && vat.volume > 0) vat.pour(below.vat, FLOW);
        BlockState before = getCachedState();
        BlockState after = before.with(MachineBlock.Glass.ABOVE, at(world, pos.up()) != null)
            .with(MachineBlock.Glass.BELOW, below != null)
            .with(MachineBlock.Glass.CONTENTS, vat.look()).with(MachineBlock.Glass.LEVEL, vat.quarter());
        if (after != before) world.setBlockState(pos, after, Block.NOTIFY_LISTENERS);
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        ItemStack held = player.getStackInHand(hand);
        // Let a player stack another tank on this one.
        if (held.isOf(getCachedState().getBlock().asItem())) return ActionResult.PASS;
        if (player.getWorld().isClient) return ActionResult.SUCCESS;
        FluidTank next = this;
        for (int i = 0; i <= COLUMN && next != null; i++) {
            if (next.vat.bucket(player, hand)) break;
            next = at(world, next.pos.up());
        }
        player.sendMessage(Text.literal(vat.describe()), true);
        return ActionResult.CONSUME;
    }

    @Override int comparator() { return vat.volume == 0 ? 0 : 1 + (int) (14L * vat.volume / vat.capacity); }
}
