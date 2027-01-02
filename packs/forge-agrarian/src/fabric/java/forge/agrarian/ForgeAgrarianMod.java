// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.agrarian;

import java.util.ArrayList;
import net.fabricmc.api.ModInitializer;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;

/** Fabric entrypoint: registries are open during mod init, so create + register eagerly. */
public final class ForgeAgrarianMod implements ModInitializer {
    @Override public void onInitialize() {
        var spec = ForgeAgrarianModInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            Block block = ForgeAgrarianModInit.createBlock(b, id -> BuiltInRegistries.BLOCK.get(id));
            Registry.register(BuiltInRegistries.BLOCK, new ResourceLocation("forge_agrarian", b.id()), block);
            Item blockItem = ForgeAgrarianModInit.createBlockItem(block);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_agrarian", b.id()), blockItem);
            tabEntries.add(blockItem);
        }
        for (var name : spec.items()) {
            Item item = ForgeAgrarianModInit.createItem(name);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_agrarian", name), item);
            tabEntries.add(item);
        }
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_agrarian", "main"),
            ForgeAgrarianModInit.createTab(tabEntries));
    }
}
