// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.LinkedHashMap;
import net.minecraft.block.BlockState;
import net.minecraft.enchantment.Enchantment;
import net.minecraft.enchantment.EnchantmentHelper;
import net.minecraft.enchantment.EnchantmentLevelEntry;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.EnchantedBookItem;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;

/**
 * Stores enchantments in four quarters of its front, any number of one kind and level in each.
 * They are kept by name. A recovered shelf holds enchantments of absent mods, which wait there until one returns.
 */
final class Bookshelf extends Machine {
    static final String[] QUARTERS = {"TL", "TR", "BL", "BR"};
    private static final int MAX = 999999;
    private final String[] kind = {"", "", "", ""};
    private final int[] level = new int[4], count = new int[4];

    Bookshelf(BlockPos pos, BlockState state) { super(pos, state, 0); }

    private static String name(Enchantment enchantment) { return String.valueOf(Registries.ENCHANTMENT.getId(enchantment)); }

    /** The quarter that already holds something in this book, or -1. */
    int matching(ItemStack book) {
        for (var entry : EnchantmentHelper.get(book).entrySet())
            for (int i = 0; i < 4; i++)
                if (count[i] > 0 && count[i] < MAX && kind[i].equals(name(entry.getKey())) && level[i] == entry.getValue()) return i;
        return -1;
    }

    int vacant() {
        for (int i = 0; i < 4; i++) if (count[i] == 0) return i;
        return -1;
    }

    /** Moves one enchantment from the book to the shelf. Returns the remaining book, or null if none fits here. */
    ItemStack add(ItemStack book, int quarter) {
        var enchantments = new LinkedHashMap<>(EnchantmentHelper.get(book));
        for (var entry : enchantments.entrySet()) {
            String name = name(entry.getKey());
            if (count[quarter] > 0 && (count[quarter] >= MAX || !kind[quarter].equals(name) || level[quarter] != entry.getValue())) continue;
            kind[quarter] = name;
            level[quarter] = entry.getValue();
            count[quarter]++;
            markDirty();
            enchantments.remove(entry.getKey());
            if (enchantments.isEmpty()) return new ItemStack(Items.BOOK);
            ItemStack rest = new ItemStack(Items.ENCHANTED_BOOK);
            EnchantmentHelper.set(enchantments, rest);
            return rest;
        }
        return null;
    }

    private String describe(int quarter) {
        if (count[quarter] == 0) return "Empty";
        var known = Registries.ENCHANTMENT.getOrEmpty(Identifier.tryParse(kind[quarter]));
        return "[" + count[quarter] + "] " + (known.isPresent() ? known.get().getName(level[quarter]).getString()
            : kind[quarter] + " " + level[quarter] + " (not available in this world yet)");
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        var front = getCachedState().get(MachineBlock.Level.FACING);
        if (hit.getSide() != front || hand != Hand.MAIN_HAND || player.isSneaking()) return ActionResult.PASS;
        if (player.getWorld().isClient) return ActionResult.SUCCESS;
        var at = hit.getPos().subtract(pos.getX(), pos.getY(), pos.getZ());
        double across = switch (front) {
            case SOUTH -> at.x;
            case NORTH -> 1 - at.x;
            case WEST -> at.z;
            default -> 1 - at.z;
        };
        int quarter = (at.y > 0.5 ? 0 : 2) + (across < 0.5 ? 0 : 1);
        ItemStack held = player.getStackInHand(hand);
        boolean done = false;
        if (held.isOf(Items.ENCHANTED_BOOK) && held.getCount() == 1) {
            ItemStack rest = add(held, quarter);
            if (rest != null) {
                player.setStackInHand(hand, rest);
                done = true;
            }
        } else if (held.isOf(Items.BOOK) && count[quarter] > 0) {
            var enchantment = Registries.ENCHANTMENT.getOrEmpty(Identifier.tryParse(kind[quarter]));
            if (enchantment.isPresent()) {
                ItemStack book = EnchantedBookItem.forEnchantment(new EnchantmentLevelEntry(enchantment.get(), level[quarter]));
                if (--count[quarter] == 0) kind[quarter] = "";
                held.decrement(1);
                player.getInventory().offerOrDrop(book);
                markDirty();
                done = true;
            }
        }
        if (done) world.playSound(null, pos, SoundEvents.BLOCK_ENCHANTMENT_TABLE_USE, SoundCategory.BLOCKS, 1, 1);
        player.sendMessage(Text.literal(describe(quarter)), true);
        return ActionResult.CONSUME;
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        for (int i = 0; i < 4; i++) {
            if (count[i] == 0) continue;
            var quarter = new NbtCompound();
            quarter.putString("ench", kind[i]);
            quarter.putInt("level", level[i]);
            quarter.putInt("eCount", count[i]);
            tag.put(QUARTERS[i], quarter);
        }
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        for (int i = 0; i < 4; i++) {
            var quarter = tag.getCompound(QUARTERS[i]);
            kind[i] = quarter.getString("ench");
            level[i] = quarter.getInt("level");
            count[i] = kind[i].isEmpty() ? 0 : MathHelper.clamp(quarter.getInt("eCount"), 0, MAX);
        }
    }
}
