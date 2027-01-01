// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.LinkedHashMap;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.EnchantedBookItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.item.enchantment.EnchantmentInstance;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/**
 * Stores enchantments in four quarters of its front, any number of one kind and level in each.
 * They are kept by name. A recovered shelf holds enchantments of absent mods, which wait there until one returns.
 */
final class Bookshelf extends Machine {
    static final String[] QUARTERS = {"TL", "TR", "BL", "BR"};
    private static final int MAX = 999999;
    private final String[] kind = {"", "", "", ""};
    private final int[] levels = new int[4], count = new int[4];

    Bookshelf(BlockPos pos, BlockState state) { super(pos, state, 0); }

    private static String name(Enchantment enchantment) { return String.valueOf(BuiltInRegistries.ENCHANTMENT.getKey(enchantment)); }

    /** The quarter that already holds something in this book, or -1. */
    int matching(ItemStack book) {
        for (var entry : EnchantmentHelper.getEnchantments(book).entrySet())
            for (int i = 0; i < 4; i++)
                if (count[i] > 0 && count[i] < MAX && kind[i].equals(name(entry.getKey())) && levels[i] == entry.getValue()) return i;
        return -1;
    }

    int vacant() {
        for (int i = 0; i < 4; i++) if (count[i] == 0) return i;
        return -1;
    }

    /** Moves one enchantment from the book to the shelf. Returns the remaining book, or null if none fits here. */
    ItemStack add(ItemStack book, int quarter) {
        var enchantments = new LinkedHashMap<>(EnchantmentHelper.getEnchantments(book));
        for (var entry : enchantments.entrySet()) {
            String name = name(entry.getKey());
            if (count[quarter] > 0 && (count[quarter] >= MAX || !kind[quarter].equals(name) || levels[quarter] != entry.getValue())) continue;
            kind[quarter] = name;
            levels[quarter] = entry.getValue();
            count[quarter]++;
            setChanged();
            enchantments.remove(entry.getKey());
            if (enchantments.isEmpty()) return new ItemStack(Items.BOOK);
            ItemStack rest = new ItemStack(Items.ENCHANTED_BOOK);
            EnchantmentHelper.setEnchantments(enchantments, rest);
            return rest;
        }
        return null;
    }

    private String describe(int quarter) {
        if (count[quarter] == 0) return "Empty";
        var known = BuiltInRegistries.ENCHANTMENT.getOptional(ResourceLocation.tryParse(kind[quarter]));
        return "[" + count[quarter] + "] " + (known.isPresent() ? known.get().getFullname(levels[quarter]).getString()
            : kind[quarter] + " " + levels[quarter] + " (not available in this world yet)");
    }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        var front = getBlockState().getValue(MachineBlock.Level.FACING);
        if (hit.getDirection() != front || hand != InteractionHand.MAIN_HAND || player.isShiftKeyDown()) return InteractionResult.PASS;
        if (player.level().isClientSide) return InteractionResult.SUCCESS;
        var at = hit.getLocation().subtract(worldPosition.getX(), worldPosition.getY(), worldPosition.getZ());
        double across = switch (front) {
            case SOUTH -> at.x;
            case NORTH -> 1 - at.x;
            case WEST -> at.z;
            default -> 1 - at.z;
        };
        int quarter = (at.y > 0.5 ? 0 : 2) + (across < 0.5 ? 0 : 1);
        ItemStack held = player.getItemInHand(hand);
        boolean done = false;
        if (held.is(Items.ENCHANTED_BOOK) && held.getCount() == 1) {
            ItemStack rest = add(held, quarter);
            if (rest != null) {
                player.setItemInHand(hand, rest);
                done = true;
            }
        } else if (held.is(Items.BOOK) && count[quarter] > 0) {
            var enchantment = BuiltInRegistries.ENCHANTMENT.getOptional(ResourceLocation.tryParse(kind[quarter]));
            if (enchantment.isPresent()) {
                ItemStack book = EnchantedBookItem.createForEnchantment(new EnchantmentInstance(enchantment.get(), levels[quarter]));
                if (--count[quarter] == 0) kind[quarter] = "";
                held.shrink(1);
                player.getInventory().placeItemBackInInventory(book);
                setChanged();
                done = true;
            }
        }
        if (done) level.playSound(null, worldPosition, SoundEvents.ENCHANTMENT_TABLE_USE, SoundSource.BLOCKS, 1, 1);
        player.displayClientMessage(Component.literal(describe(quarter)), true);
        return InteractionResult.CONSUME;
    }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        for (int i = 0; i < 4; i++) {
            if (count[i] == 0) continue;
            var quarter = new CompoundTag();
            quarter.putString("ench", kind[i]);
            quarter.putInt("level", levels[i]);
            quarter.putInt("eCount", count[i]);
            tag.put(QUARTERS[i], quarter);
        }
    }
    @Override public void load(CompoundTag tag) {
        super.load(tag);
        for (int i = 0; i < 4; i++) {
            var quarter = tag.getCompound(QUARTERS[i]);
            kind[i] = quarter.getString("ench");
            levels[i] = quarter.getInt("level");
            count[i] = kind[i].isEmpty() ? 0 : Mth.clamp(quarter.getInt("eCount"), 0, MAX);
        }
    }
}
