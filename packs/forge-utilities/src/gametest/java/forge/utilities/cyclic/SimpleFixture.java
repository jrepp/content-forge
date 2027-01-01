// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import net.fabricmc.api.ModInitializer;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;

/** Registers the simple blocks for the tests only. Delete this when the module registers them itself. */
public final class SimpleFixture implements ModInitializer {
    static final List<String> IDS = List.of("block_fragile", "block_fragile_auto", "block_fragile_weak", "spikes_iron",
        "spikes_diamond", "block_shears", "fire_dark", "fire_frost", "apple", "sprout", "glass_strong", "button_large",
        "doorbell_simple", "block_soundproofing");

    @Override public void onInitialize() {
        for (String id : IDS) {
            var name = new ResourceLocation("forge_utilities", id);
            var block = Registry.register(BuiltInRegistries.BLOCK, name, CyclicMachines.create(id));
            Registry.register(BuiltInRegistries.ITEM, name, CyclicMachines.item(block, new Item.Properties()));
        }
        Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_utilities", "sprout_seed"), Sprouts.seed());
    }
}
