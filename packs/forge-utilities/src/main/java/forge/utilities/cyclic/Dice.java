// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** Rolls when clicked. A comparator reads twice the number once it lies still. */
final class Dice extends Machine {
    private static final int SPIN = 45, CHANGE = 4;

    Dice(BlockPos pos, BlockState state) { super(pos, state, 0); }

    @Override void tick(ServerLevel world) {
        if (timer == 0) return;
        if (--timer % CHANGE == 0)
            world.setBlock(worldPosition, getBlockState().setValue(MachineBlock.Omni.FACING, Direction.getRandom(world.random)), Block.UPDATE_CLIENTS);
        setChanged();
    }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        if (hand != InteractionHand.MAIN_HAND) return InteractionResult.PASS;
        if (!player.level().isClientSide) {
            timer = SPIN;
            setChanged();
        }
        return InteractionResult.sidedSuccess(player.level().isClientSide);
    }

    @Override int comparator() {
        if (timer > 0) return 0;
        return 2 * switch (getBlockState().getValue(MachineBlock.Omni.FACING)) {
            case NORTH -> 1;
            case SOUTH -> 2;
            case UP -> 3;
            case DOWN -> 4;
            case WEST -> 5;
            case EAST -> 6;
        };
    }
}
