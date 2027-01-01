// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.SlotAccess;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ClickAction;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/** A tool that wears out, and that a right click in an inventory switches on or off. */
abstract class Gadget extends Item {
    /** The tag Cyclic kept the switch in, so a saved stack needs no translation. */
    private final String key;
    private final boolean initially;

    Gadget(int durability, String key, boolean initially) {
        super(new Properties().durability(durability));
        this.key = key;
        this.initially = initially;
    }

    final boolean isOn(ItemStack stack) {
        var tag = stack.getTag();
        return tag == null || !tag.contains(key) ? initially : tag.getInt(key) == 1;
    }

    String switched(boolean on) { return on ? "On" : "Off"; }

    void toggle(ServerPlayer player, ItemStack stack) {
        boolean on = !isOn(stack);
        stack.getOrCreateTag().putInt(key, on ? 1 : 0);
        player.displayClientMessage(stack.getHoverName().copy().append(": " + switched(on)), true);
    }

    @Override public final boolean overrideOtherStackedOnMe(ItemStack stack, ItemStack held, Slot slot, ClickAction click,
            Player user, SlotAccess cursor) {
        if (click != ClickAction.SECONDARY || !held.isEmpty() || !slot.allowModification(user)) return false;
        if (user instanceof ServerPlayer player) {
            toggle(player, stack);
            slot.setChanged();
        }
        return true;
    }

    /** Minecraft 1.12 broke a tool on the use after its last point, and charms depend on staying at that point. */
    static void wear(ServerPlayer player, ItemStack stack) {
        if (player.getAbilities().instabuild || stack.isEmpty()) return;
        stack.hurt(1, player.getRandom(), player);
        if (stack.getDamageValue() <= stack.getMaxDamage()) return;
        stack.shrink(1);
        player.level().playSound(null, player.blockPosition(), SoundEvents.ITEM_BREAK, SoundSource.PLAYERS, 0.8f, 1);
    }

    static void tell(ServerPlayer player, String message) { player.displayClientMessage(Component.literal(message), true); }
}
