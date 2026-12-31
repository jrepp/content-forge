// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.event.player.PlayerBlockBreakEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.minecraftforge.event.world.BlockEvent;
import net.minecraftforge.fml.common.gameevent.PlayerEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import static net.minecraftforge.common.MinecraftForge.EVENT_BUS;

final class FabricPortEvents {
    static void configure() {
        ServerTickEvents.START_SERVER_TICK.register(server ->
            EVENT_BUS.post(new TickEvent.ServerTickEvent(server, TickEvent.Phase.START)));
        ServerTickEvents.END_SERVER_TICK.register(server ->
            EVENT_BUS.post(new TickEvent.ServerTickEvent(server, TickEvent.Phase.END)));
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) ->
            EVENT_BUS.post(new PlayerEvent.PlayerLoggedInEvent(handler.player)));
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) ->
            EVENT_BUS.post(new PlayerEvent.PlayerLoggedOutEvent(handler.player)));
        PlayerBlockBreakEvents.BEFORE.register((world, player, pos, state, entity) ->
            !NeoPortEvents.cancelBreak(world, pos, state, player,
                EVENT_BUS.post(new BlockEvent.BreakEvent(world, pos, state, player))));
        NeoPortEvents.configure();
    }
}
