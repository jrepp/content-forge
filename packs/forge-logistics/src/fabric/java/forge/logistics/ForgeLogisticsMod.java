// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import java.util.ArrayList;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.transfer.v1.item.ItemStorage;
import net.fabricmc.fabric.api.transfer.v1.storage.StorageUtil;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;

/** Fabric entrypoint: eager registration + Transfer API item movement. */
public final class ForgeLogisticsMod implements ModInitializer {
    @Override public void onInitialize() {
        var spec = ForgeLogisticsInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            Block block = ForgeLogisticsInit.createBlock(b, id -> BuiltInRegistries.BLOCK.get(id));
            Registry.register(BuiltInRegistries.BLOCK, new ResourceLocation("forge_logistics", b.id()), block);
            Item blockItem = ForgeLogisticsInit.createBlockItem(block);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_logistics", b.id()), blockItem);
            tabEntries.add(blockItem);
        }
        for (var name : spec.items()) {
            Item item = ForgeLogisticsInit.createItem(name);
            Registry.register(BuiltInRegistries.ITEM, new ResourceLocation("forge_logistics", name), item);
            tabEntries.add(item);
        }
        ItemRouter.TRANSFER = (world, sourcePos, targetPos) -> {
            var source = ItemStorage.SIDED.find(world, sourcePos, Direction.DOWN);
            if (source == null) return false;
            var target = ItemStorage.SIDED.find(world, targetPos, Direction.UP);
            return target != null && StorageUtil.move(source, target, item -> true, 1, null) == 1;
        };
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_logistics", "main"),
            ForgeLogisticsInit.createTab(tabEntries));
    }
}
