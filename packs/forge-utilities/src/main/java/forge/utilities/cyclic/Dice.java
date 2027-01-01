// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

/** Rolls when clicked. A comparator reads twice the number once it lies still. */
final class Dice extends Machine {
    private static final int SPIN = 45, CHANGE = 4;

    Dice(BlockPos pos, BlockState state) { super(pos, state, 0); }

    @Override void tick(ServerWorld world) {
        if (timer == 0) return;
        if (--timer % CHANGE == 0)
            world.setBlockState(pos, getCachedState().with(MachineBlock.Omni.FACING, Direction.random(world.random)), Block.NOTIFY_LISTENERS);
        markDirty();
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (hand != Hand.MAIN_HAND) return ActionResult.PASS;
        if (!player.getWorld().isClient) {
            timer = SPIN;
            markDirty();
        }
        return ActionResult.success(player.getWorld().isClient);
    }

    @Override int comparator() {
        if (timer > 0) return 0;
        return 2 * switch (getCachedState().get(MachineBlock.Omni.FACING)) {
            case NORTH -> 1;
            case SOUTH -> 2;
            case UP -> 3;
            case DOWN -> 4;
            case WEST -> 5;
            case EAST -> 6;
        };
    }
}
