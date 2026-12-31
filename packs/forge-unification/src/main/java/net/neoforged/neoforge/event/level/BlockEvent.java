// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.event.level;

import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;
import net.neoforged.bus.api.ICancellableEvent;
import net.neoforged.bus.api.Event;

public abstract class BlockEvent extends Event {
    private final World world;
    private final BlockPos pos;
    private final BlockState state;

    protected BlockEvent(World world, BlockPos pos, BlockState state) {
        this.world = world;
        this.pos = pos.toImmutable();
        this.state = state;
    }
    public World getLevel() { return world; }
    public BlockPos getPos() { return pos; }
    public BlockState getState() { return state; }

    public static final class BreakEvent extends BlockEvent implements ICancellableEvent {
        private final PlayerEntity player;
        public BreakEvent(World world, BlockPos pos, BlockState state, PlayerEntity player) {
            super(world, pos, state);
            this.player = player;
        }
        public PlayerEntity getPlayer() { return player; }
    }
}
