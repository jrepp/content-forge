// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import net.fabricmc.api.ModInitializer;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;

/** Registers the plates for the tests only. Delete this when the module registers them itself. */
public final class PlateFixture implements ModInitializer {
    static final List<String> IDS = List.of("plate_launch_small", "plate_launch_med", "plate_launch_large", "plate_launch_extra",
        "plate_push", "plate_push_corner", "plate_push_med_angle", "plate_push_fast", "plate_push_fast_corner", "plate_push_fast_angle",
        "plate_push_slow", "plate_push_slow_corner", "plate_push_slow_angle", "plate_push_slowest", "plate_push_slowest_corner",
        "plate_push_slowest_angle", "plate_vector");

    @Override public void onInitialize() {
        for (String id : IDS) {
            var name = new Identifier("forge_utilities", id);
            var block = Registry.register(Registries.BLOCK, name, CyclicMachines.create(id));
            Registry.register(Registries.ITEM, name, new BlockItem(block, new Item.Settings()));
        }
    }
}
