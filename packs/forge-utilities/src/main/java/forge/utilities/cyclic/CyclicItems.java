// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.Items;

/** The carried items ported from Cyclic. Nothing here knows how they were saved or where they can be worn. */
public final class CyclicItems {
    /** Returns null for every item that is not one of these. */
    public static Item create(String id) {
        return switch (id) {
            case "tool_warp_spawn" -> new Wing(false);
            case "tool_warp_home" -> new Wing(true);
            case "charm_speed" -> new Charm.Speed(20000, Items.EMERALD);
            case "charm_fire" -> new Charm.Fire(16, Items.BLAZE_ROD);
            case "tool_auto_torch" -> new Charm.Torch(256);
            case "sleeping_mat" -> new SleepingMat();
            case "sack_ender" -> new EnderSack();
            case "sprout_seed" -> Sprouts.seed();
            default -> null;
        };
    }

    /** Call once, after the items are registered. */
    public static void register() {
        SleepingMat.watchSleepers();
        ServerTickEvents.END_SERVER_TICK.register(server -> {
            for (var player : server.getPlayerList().getPlayers()) Charm.tick(player);
        });
    }

    private CyclicItems() {}
}
