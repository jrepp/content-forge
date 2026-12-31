// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.event;

import net.minecraft.server.MinecraftServer;
import net.neoforged.bus.api.Event;

public abstract class TickEvent extends Event {
    public enum Phase { START, END }
    public final Phase phase;
    protected TickEvent(Phase phase) { this.phase = phase; }

    public static final class ServerTickEvent extends TickEvent {
        private final MinecraftServer server;
        public ServerTickEvent(MinecraftServer server, Phase phase) {
            super(phase);
            this.server = server;
        }
        public MinecraftServer getServer() { return server; }
    }
}
