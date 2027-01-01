// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.inventory.StackReference;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.screen.slot.Slot;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.ClickType;

/** A tool that wears out, and that a right click in an inventory switches on or off. */
abstract class Gadget extends Item {
    /** The tag Cyclic kept the switch in, so a saved stack needs no translation. */
    private final String key;
    private final boolean initially;

    Gadget(int durability, String key, boolean initially) {
        super(new Settings().maxDamage(durability));
        this.key = key;
        this.initially = initially;
    }

    final boolean isOn(ItemStack stack) {
        var tag = stack.getNbt();
        return tag == null || !tag.contains(key) ? initially : tag.getInt(key) == 1;
    }

    String switched(boolean on) { return on ? "On" : "Off"; }

    void toggle(ServerPlayerEntity player, ItemStack stack) {
        boolean on = !isOn(stack);
        stack.getOrCreateNbt().putInt(key, on ? 1 : 0);
        player.sendMessage(stack.getName().copy().append(": " + switched(on)), true);
    }

    @Override public final boolean onClicked(ItemStack stack, ItemStack held, Slot slot, ClickType click,
            PlayerEntity user, StackReference cursor) {
        if (click != ClickType.RIGHT || !held.isEmpty() || !slot.canTakePartial(user)) return false;
        if (user instanceof ServerPlayerEntity player) {
            toggle(player, stack);
            slot.markDirty();
        }
        return true;
    }

    /** Minecraft 1.12 broke a tool on the use after its last point, and charms depend on staying at that point. */
    static void wear(ServerPlayerEntity player, ItemStack stack) {
        if (player.getAbilities().creativeMode || stack.isEmpty()) return;
        stack.damage(1, player.getRandom(), player);
        if (stack.getDamage() <= stack.getMaxDamage()) return;
        stack.decrement(1);
        player.getWorld().playSound(null, player.getBlockPos(), SoundEvents.ENTITY_ITEM_BREAK, SoundCategory.PLAYERS, 0.8f, 1);
    }

    static void tell(ServerPlayerEntity player, String message) { player.sendMessage(Text.literal(message), true); }
}
