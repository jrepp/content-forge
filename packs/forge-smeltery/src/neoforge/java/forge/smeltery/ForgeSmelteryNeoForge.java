// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.smeltery;

import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;
import net.neoforged.neoforge.registries.RegisterEvent;

/** NeoForge entrypoint: registries freeze before mod construction, so every
 *  block/item is created lazily inside its RegisterEvent, with the base block
 *  resolved through the registry (roster order registers bases first). */
@Mod("forge_smeltery")
public final class ForgeSmelteryNeoForge {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, "forge_smeltery");
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, "forge_smeltery");
    public static final DeferredRegister<BlockEntityType<?>> TYPES = DeferredRegister.create(Registries.BLOCK_ENTITY_TYPE, "forge_smeltery");
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, "forge_smeltery");

    public ForgeSmelteryNeoForge(IEventBus modBus) {
        var spec = SmelteryInit.readSpec();
        for (var b : spec.blocks()) {
            String id = b.id();
            BLOCKS.register(id, () -> SmelteryInit.createBlock(b,
                rid -> BuiltInRegistries.BLOCK.get(rid),
                (key, block) -> Foundry.note(key, block)));
            ITEMS.register(id, () -> {
                Item item = SmelteryInit.createBlockItem(BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_smeltery", id)));
                SmelteryInit.TAB_ITEMS.add(item);
                return item;
            });
        }
        for (var name : spec.items()) {
            ITEMS.register(name, () -> {
                Item item = SmelteryInit.createItem(name);
                SmelteryInit.TAB_ITEMS.add(item);
                return item;
            });
        }
        TYPES.register("foundry", () -> Foundry.createType(rid -> BuiltInRegistries.BLOCK.get(rid)));
        TABS.register("main", () -> SmelteryInit.createTab(rid -> BuiltInRegistries.ITEM.get(rid)));
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        TYPES.register(modBus);
        TABS.register(modBus);
    }
}
