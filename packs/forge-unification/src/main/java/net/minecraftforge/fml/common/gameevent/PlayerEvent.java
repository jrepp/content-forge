// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.fml.common.gameevent;

import net.minecraft.server.level.ServerPlayer;
import net.minecraftforge.fml.common.eventhandler.Event;

public abstract class PlayerEvent extends Event {
    public final ServerPlayer player;
    protected PlayerEvent(ServerPlayer player) { this.player = player; }

    public static final class PlayerLoggedInEvent extends PlayerEvent {
        public PlayerLoggedInEvent(ServerPlayer player) { super(player); }
    }
    public static final class PlayerLoggedOutEvent extends PlayerEvent {
        public PlayerLoggedOutEvent(ServerPlayer player) { super(player); }
    }
}
