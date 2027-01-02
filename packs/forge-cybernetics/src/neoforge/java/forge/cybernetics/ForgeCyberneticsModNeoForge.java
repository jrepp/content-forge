// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.cybernetics;

import java.util.ArrayList;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;

/** NeoForge entrypoint: registries freeze before mod construction, so blocks
 *  and items are created lazily inside RegisterEvent. */
@Mod("forge_cybernetics")
public final class ForgeCyberneticsModNeoForge {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, "forge_cybernetics");
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, "forge_cybernetics");
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, "forge_cybernetics");

    public ForgeCyberneticsModNeoForge(IEventBus modBus) {
        var spec = ForgeCyberneticsModInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            String id = b.id();
            BLOCKS.register(id, () -> ForgeCyberneticsModInit.createBlock(b, rid -> BuiltInRegistries.BLOCK.get(rid)));
            ITEMS.register(id, () -> {
                Item item = ForgeCyberneticsModInit.createBlockItem(BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_cybernetics", id)));
                tabEntries.add(item);
                return item;
            });
        }
        for (var name : spec.items()) {
            ITEMS.register(name, () -> {
                Item item = ForgeCyberneticsModInit.createItem(name);
                tabEntries.add(item);
                return item;
            });
        }
        TABS.register("main", () -> ForgeCyberneticsModInit.createTab(tabEntries));
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        TABS.register(modBus);
    }
}
