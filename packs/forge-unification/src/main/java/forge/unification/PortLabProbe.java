// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.world.BlockEvent;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.PlayerEvent;
import net.neoforged.neoforge.common.NeoForge;

// Local lab only. No player identifiers, positions or world data in the event trace.
public final class PortLabProbe {
    private final Path trace;

    private PortLabProbe(Path trace) { this.trace = trace; }

    static void configure() {
        String destination = System.getenv("CONTENT_FORGE_PORT_TRACE");
        if (destination == null || destination.isBlank()) return;
        var probe = new PortLabProbe(Path.of(destination));
        MinecraftForge.EVENT_BUS.register(probe);
        var neo = NeoForge.EVENT_BUS;
        neo.addListener(net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerLoggedInEvent.class,
            event -> probe.record("neo.join"));
        neo.addListener(net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerLoggedOutEvent.class,
            event -> probe.record("neo.leave"));
        neo.addListener(net.neoforged.bus.api.EventPriority.HIGH, true,
            net.neoforged.neoforge.event.level.BlockEvent.BreakEvent.class, event -> {
                if (!fixture(event.getPlayer(), event.getPos(), event.getState())) return;
                if (event.getPlayer().getTags().contains("cf_probe_neo")) event.setCanceled(true);
                probe.record(event.isCanceled() ? "neo.veto" : "neo.allow");
            });
        probe.record("ready");
    }

    private static boolean fixture(Player player, BlockPos pos, BlockState state) {
        return pos.equals(new BlockPos(0, 261, 7)) && player.getTags().contains("cf_probe_active")
            && BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString().equals("forge_smeltery:seared_bricks");
    }

    @SubscribeEvent public void joined(PlayerEvent.PlayerLoggedInEvent event) { record("forge.join"); }
    @SubscribeEvent public void left(PlayerEvent.PlayerLoggedOutEvent event) { record("forge.leave"); }

    @SubscribeEvent
    public void beforeBreak(BlockEvent.BreakEvent event) {
        if (!fixture(event.getPlayer(), event.getPos(), event.getState())) return;
        if (event.getPlayer().getTags().contains("cf_probe_forge")) event.setCanceled(true);
        record(event.isCanceled() ? "forge.veto" : "forge.allow");
    }

    private synchronized void record(String event) {
        try {
            Files.writeString(trace, event + "\n", StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
