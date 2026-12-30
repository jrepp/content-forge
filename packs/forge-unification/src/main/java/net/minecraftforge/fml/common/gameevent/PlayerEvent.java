// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.fml.common.gameevent;

import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraftforge.fml.common.eventhandler.Event;

public abstract class PlayerEvent extends Event {
    public final ServerPlayerEntity player;
    protected PlayerEvent(ServerPlayerEntity player) { this.player = player; }

    public static final class PlayerLoggedInEvent extends PlayerEvent {
        public PlayerLoggedInEvent(ServerPlayerEntity player) { super(player); }
    }
    public static final class PlayerLoggedOutEvent extends PlayerEvent {
        public PlayerLoggedOutEvent(ServerPlayerEntity player) { super(player); }
    }
}
