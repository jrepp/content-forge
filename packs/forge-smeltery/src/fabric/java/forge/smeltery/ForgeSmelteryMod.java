// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.smeltery;

import net.fabricmc.api.ModInitializer;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.item.Item;

/** Fabric entrypoint: registries are open during mod init, so create + register eagerly. */
public final class ForgeSmelteryMod implements ModInitializer {
    @Override public void onInitialize() {
        var spec = SmelteryInit.readSpec();
        for (var b : spec.blocks()) {
            Block block = SmelteryInit.createBlock(b,
                id -> BuiltInRegistries.BLOCK.get(id),
                (key, block2) -> {});
            Registry.register(BuiltInRegistries.BLOCK, new ResourceLocation("forge_smeltery", b.id()), block);
            SmelteryInit.TAB_ITEMS.add(SmelteryInit.createBlockItem(block));
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_smeltery", b.id()), SmelteryInit.TAB_ITEMS.get(SmelteryInit.TAB_ITEMS.size()-1));
        }
        for (var name : spec.items()) {
            Item item = SmelteryInit.createItem(name);
            SmelteryInit.TAB_ITEMS.add(item);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_smeltery", name), item);
        }
        Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, new ResourceLocation("forge_smeltery", "foundry"),
            Foundry.createType(id -> BuiltInRegistries.BLOCK.get(id)));
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_smeltery", "main"),
            SmelteryInit.createTab(id -> BuiltInRegistries.ITEM.get(id)));
    }
}
