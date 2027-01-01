// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.event.level;

import net.neoforged.bus.api.ICancellableEvent;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.neoforged.bus.api.Event;

public abstract class BlockEvent extends Event {
    private final Level world;
    private final BlockPos pos;
    private final BlockState state;

    protected BlockEvent(Level world, BlockPos pos, BlockState state) {
        this.world = world;
        this.pos = pos.immutable();
        this.state = state;
    }
    public Level getLevel() { return world; }
    public BlockPos getPos() { return pos; }
    public BlockState getState() { return state; }

    public static final class BreakEvent extends BlockEvent implements ICancellableEvent {
        private final Player player;
        public BreakEvent(Level world, BlockPos pos, BlockState state, Player player) {
            super(world, pos, state);
            this.player = player;
        }
        public Player getPlayer() { return player; }
    }
}
