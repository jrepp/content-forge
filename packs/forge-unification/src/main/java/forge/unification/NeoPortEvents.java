// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.server.MinecraftServer;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.neoforged.neoforge.event.level.BlockEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.TickEvent;
import static net.neoforged.neoforge.common.NeoForge.EVENT_BUS;

final class NeoPortEvents {
    static void configure() {
        ServerTickEvents.START_SERVER_TICK.register(server ->
            EVENT_BUS.post(new TickEvent.ServerTickEvent(server, TickEvent.Phase.START)));
        ServerTickEvents.END_SERVER_TICK.register(server ->
            EVENT_BUS.post(new TickEvent.ServerTickEvent(server, TickEvent.Phase.END)));
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) ->
            EVENT_BUS.post(new PlayerEvent.PlayerLoggedInEvent(handler.player)));
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) ->
            EVENT_BUS.post(new PlayerEvent.PlayerLoggedOutEvent(handler.player)));
    }

    static boolean cancelBreak(World world, BlockPos pos, BlockState state, PlayerEntity player, boolean veto) {
        var event = new BlockEvent.BreakEvent(world, pos, state, player);
        event.setCanceled(veto);
        return EVENT_BUS.post(event).isCanceled() || veto;
    }
}
