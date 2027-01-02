// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import java.util.ArrayList;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Container;
import net.minecraft.world.WorldlyContainer;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;

/** NeoForge entrypoint: lazy DeferredRegister + vanilla-container item
 *  movement (WorldlyContainer sided rules; capability hook can layer on top). */
@Mod("forge_logistics")
public final class ForgeLogisticsModNeoForge {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, "forge_logistics");
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, "forge_logistics");
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, "forge_logistics");

    public ForgeLogisticsModNeoForge(IEventBus modBus) {
        var spec = ForgeLogisticsInit.readSpec();
        final var tabEntries = new ArrayList<Item>();
        for (var b : spec.blocks()) {
            String id = b.id();
            BLOCKS.register(id, () -> ForgeLogisticsInit.createBlock(b, rid -> BuiltInRegistries.BLOCK.get(rid)));
            ITEMS.register(id, () -> {
                Item item = ForgeLogisticsInit.createBlockItem(BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_logistics", id)));
                tabEntries.add(item);
                return item;
            });
        }
        for (var name : spec.items()) {
            ITEMS.register(name, () -> {
                Item item = ForgeLogisticsInit.createItem(name);
                tabEntries.add(item);
                return item;
            });
        }
        TABS.register("main", () -> ForgeLogisticsInit.createTab(tabEntries));
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        TABS.register(modBus);
        ItemRouter.TRANSFER = ForgeLogisticsModNeoForge::moveOne;
    }

    private static boolean moveOne(ServerLevel world, BlockPos sourcePos, BlockPos targetPos) {
        BlockEntity sourceBe = world.getBlockEntity(sourcePos);
        BlockEntity targetBe = world.getBlockEntity(targetPos);
        if (!(sourceBe instanceof Container source) || !(targetBe instanceof Container target)) return false;
        int[] sourceSlots = slots(source, Direction.DOWN);
        int[] targetSlots = slots(target, Direction.UP);
        for (int s : sourceSlots) {
            ItemStack stack = source.getItem(s);
            if (stack.isEmpty()) continue;
            ItemStack single = stack.copyWithCount(1);
            for (int t : targetSlots) {
                if (!target.canPlaceItem(t, single)) continue;
                ItemStack existing = target.getItem(t);
                if (existing.isEmpty()) {
                    target.setItem(t, single);
                    source.removeItem(s, 1);
                    target.setChanged();
                    source.setChanged();
                    return true;
                }
                if (ItemStack.isSameItemSameTags(existing, single)
                        && existing.getCount() + 1 <= Math.min(existing.getMaxStackSize(), target.getMaxStackSize())) {
                    existing.grow(1);
                    source.removeItem(s, 1);
                    target.setChanged();
                    source.setChanged();
                    return true;
                }
            }
        }
        return false;
    }

    private static int[] slots(Container container, Direction side) {
        if (container instanceof WorldlyContainer sided) return sided.getSlotsForFace(side);
        int[] all = new int[container.getContainerSize()];
        for (int i = 0; i < all.length; i++) all[i] = i;
        return all;
    }
}
