// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayList;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;

/** NeoForge entrypoint: lazy DeferredRegister construction; the power grid
 *  hook is published via ConduitBlock.POWER_GRID for same-loader consumers. */
@Mod("forge_machinery")
public final class ForgeMachineryModNeoForge {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, "forge_machinery");
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, "forge_machinery");
    public static final DeferredRegister<BlockEntityType<?>> TYPES = DeferredRegister.create(Registries.BLOCK_ENTITY_TYPE, "forge_machinery");
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, "forge_machinery");

    public ForgeMachineryModNeoForge(IEventBus modBus) {
        var spec = ForgeMachineryInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            String id = b.id();
            BLOCKS.register(id, () -> ForgeMachineryInit.createBlock(b, rid -> BuiltInRegistries.BLOCK.get(rid)));
            ITEMS.register(id, () -> {
                Item item = ForgeMachineryInit.createBlockItem(BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_machinery", id)));
                tabEntries.add(item);
                return item;
            });
        }
        for (var name : spec.items()) {
            ITEMS.register(name, () -> {
                Item item = ForgeMachineryInit.createItem(name);
                tabEntries.add(item);
                return item;
            });
        }
        TYPES.register("processor", () -> {
            ProcessingEntity.prepare();
            return ProcessingEntity.createType(rid -> BuiltInRegistries.BLOCK.get(rid));
        });
        TYPES.register("tank", () -> TankEntity.createType(rid -> BuiltInRegistries.BLOCK.get(rid)));
        TABS.register("main", () -> ForgeMachineryInit.createTab(tabEntries));
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        TYPES.register(modBus);
        TABS.register(modBus);
        forge.machinery.ConduitBlock.POWER_GRID = (lvl, pos) -> ProcessingEntity.drawPower(lvl, pos);
    }
}
