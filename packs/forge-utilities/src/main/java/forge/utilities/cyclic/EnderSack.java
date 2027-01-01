// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.screen.GenericContainerScreenHandler;
import net.minecraft.screen.SimpleNamedScreenHandlerFactory;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.world.World;

/** Opens its user's own ender chest anywhere. The sack itself holds nothing. */
final class EnderSack extends Item {
    EnderSack() { super(new Settings().maxCount(1)); }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity player, Hand hand) {
        ItemStack stack = player.getStackInHand(hand);
        if (!world.isClient) {
            player.openHandledScreen(new SimpleNamedScreenHandlerFactory((id, inventory, user) ->
                GenericContainerScreenHandler.createGeneric9x3(id, inventory, user.getEnderChestInventory()), stack.getName()));
            world.playSound(null, player.getBlockPos(), SoundEvents.BLOCK_ENDER_CHEST_OPEN, SoundCategory.PLAYERS, 0.5f, 1);
        }
        return TypedActionResult.success(stack, world.isClient);
    }
}
