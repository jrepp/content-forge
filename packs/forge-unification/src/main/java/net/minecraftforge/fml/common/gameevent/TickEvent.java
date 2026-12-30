// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.fml.common.gameevent;

import net.minecraft.server.MinecraftServer;
import net.minecraftforge.fml.common.eventhandler.Event;

public abstract class TickEvent extends Event {
    public enum Phase { START, END }
    public final Phase phase;
    protected TickEvent(Phase phase) { this.phase = phase; }

    public static final class ServerTickEvent extends TickEvent {
        public final MinecraftServer server;
        public ServerTickEvent(MinecraftServer server, Phase phase) {
            super(phase);
            this.server = server;
        }
    }
}
