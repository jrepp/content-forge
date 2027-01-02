// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayList;
import java.util.function.BiPredicate;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;

/** Fabric entrypoint: eager registration + objectShare power-grid bridge. */
public final class ForgeMachineryMod implements ModInitializer {
    @Override public void onInitialize() {
        var spec = ForgeMachineryInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            Block block = ForgeMachineryInit.createBlock(b, id -> BuiltInRegistries.BLOCK.get(id));
            Registry.register(BuiltInRegistries.BLOCK, new ResourceLocation("forge_machinery", b.id()), block);
            Item blockItem = ForgeMachineryInit.createBlockItem(block);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_machinery", b.id()), blockItem);
            tabEntries.add(blockItem);
        }
        for (var name : spec.items()) {
            Item item = ForgeMachineryInit.createItem(name);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_machinery", name), item);
            tabEntries.add(item);
        }
        ProcessingEntity.prepare();
        ProcessingEntity.TYPE = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE,
            new ResourceLocation("forge_machinery", "processor"),
            ProcessingEntity.createType(id -> BuiltInRegistries.BLOCK.get(id)));
        TankEntity.TYPE = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE,
            new ResourceLocation("forge_machinery", "tank"),
            TankEntity.createType(id -> BuiltInRegistries.BLOCK.get(id)));
        BiPredicate<Level, BlockPos> grid = ProcessingEntity::drawPower;
        FabricLoader.getInstance().getObjectShare().put("forge_machinery:draw_power", grid);
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_machinery", "main"),
            ForgeMachineryInit.createTab(tabEntries));
    }
}
