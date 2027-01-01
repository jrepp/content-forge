// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import net.fabricmc.api.ModInitializer;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;

/** Registers the carried items for the tests only. Delete this when the module registers them itself. */
public final class ItemFixture implements ModInitializer {
    static final List<String> IDS = List.of("tool_warp_spawn", "tool_warp_home", "charm_speed", "charm_fire",
        "sleeping_mat", "sack_ender", "tool_auto_torch");

    @Override public void onInitialize() {
        for (String id : IDS) Registry.register(Registries.ITEM, new Identifier("forge_utilities", id), CyclicItems.create(id));
        CyclicItems.register();
    }
}
