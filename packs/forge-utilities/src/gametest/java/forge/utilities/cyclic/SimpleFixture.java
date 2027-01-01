// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import net.fabricmc.api.ModInitializer;
import net.minecraft.item.Item;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;

/** Registers the simple blocks for the tests only. Delete this when the module registers them itself. */
public final class SimpleFixture implements ModInitializer {
    static final List<String> IDS = List.of("block_fragile", "block_fragile_auto", "block_fragile_weak", "spikes_iron",
        "spikes_diamond", "block_shears", "fire_dark", "fire_frost", "apple", "sprout", "glass_strong", "button_large",
        "doorbell_simple", "block_soundproofing");

    @Override public void onInitialize() {
        for (String id : IDS) {
            var name = new Identifier("forge_utilities", id);
            var block = Registry.register(Registries.BLOCK, name, CyclicMachines.create(id));
            Registry.register(Registries.ITEM, name, CyclicMachines.item(block, new Item.Settings()));
        }
        Registry.register(Registries.ITEM, new Identifier("forge_utilities", "sprout_seed"), Sprouts.seed());
    }
}
