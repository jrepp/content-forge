// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;

/** Opens its user's own ender chest anywhere. The sack itself holds nothing. */
final class EnderSack extends Item {
    EnderSack() { super(new Properties().stacksTo(1)); }

    @Override public InteractionResultHolder<ItemStack> use(Level world, Player player, InteractionHand hand) {
        ItemStack stack = player.getItemInHand(hand);
        if (!world.isClientSide) {
            player.openMenu(new SimpleMenuProvider((id, inventory, user) ->
                ChestMenu.threeRows(id, inventory, user.getEnderChestInventory()), stack.getHoverName()));
            world.playSound(null, player.blockPosition(), SoundEvents.ENDER_CHEST_OPEN, SoundSource.PLAYERS, 0.5f, 1);
        }
        return InteractionResultHolder.sidedSuccess(stack, world.isClientSide);
    }
}
