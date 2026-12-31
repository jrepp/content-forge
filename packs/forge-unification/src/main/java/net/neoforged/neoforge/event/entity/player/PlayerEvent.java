// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.event.entity.player;

import net.minecraft.server.network.ServerPlayerEntity;
import net.neoforged.bus.api.Event;

public abstract class PlayerEvent extends Event {
    private final ServerPlayerEntity player;
    public ServerPlayerEntity getEntity() { return player; }
    protected PlayerEvent(ServerPlayerEntity player) { this.player = player; }

    public static final class PlayerLoggedInEvent extends PlayerEvent {
        public PlayerLoggedInEvent(ServerPlayerEntity player) { super(player); }
    }
    public static final class PlayerLoggedOutEvent extends PlayerEvent {
        public PlayerLoggedOutEvent(ServerPlayerEntity player) { super(player); }
    }
}
