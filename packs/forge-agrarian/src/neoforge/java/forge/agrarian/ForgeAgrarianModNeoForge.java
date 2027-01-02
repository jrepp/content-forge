// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.agrarian;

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
@Mod("forge_agrarian")
public final class ForgeAgrarianModNeoForge {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, "forge_agrarian");
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, "forge_agrarian");
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, "forge_agrarian");

    public ForgeAgrarianModNeoForge(IEventBus modBus) {
        var spec = ForgeAgrarianModInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            String id = b.id();
            BLOCKS.register(id, () -> ForgeAgrarianModInit.createBlock(b, rid -> BuiltInRegistries.BLOCK.get(rid)));
            ITEMS.register(id, () -> {
                Item item = ForgeAgrarianModInit.createBlockItem(BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_agrarian", id)));
                tabEntries.add(item);
                return item;
            });
        }
        for (var name : spec.items()) {
            ITEMS.register(name, () -> {
                Item item = ForgeAgrarianModInit.createItem(name);
                tabEntries.add(item);
                return item;
            });
        }
        TABS.register("main", () -> ForgeAgrarianModInit.createTab(tabEntries));
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        TABS.register(modBus);
    }
}
