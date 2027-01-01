// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.Vec3;

/** Takes its owner to the world spawn, or to their own spawn point. Works in the overworld only. */
final class Wing extends Gadget {
    static final int COOLDOWN = 600;
    private final boolean home;

    Wing(boolean home) {
        super(16, "", true);
        this.home = home;
    }

    // A wing has no switch: clicking it in an inventory uses it.
    @Override void toggle(ServerPlayer player, ItemStack stack) { warp(player, stack); }

    @Override public InteractionResultHolder<ItemStack> use(Level world, Player user, InteractionHand hand) {
        ItemStack stack = user.getItemInHand(hand);
        if (!(user instanceof ServerPlayer player)) return InteractionResultHolder.consume(stack);
        if (!warp(player, stack)) return InteractionResultHolder.fail(stack);
        // Cyclic wore a wing twice when it was used from the hand, and once from an inventory.
        wear(player, stack);
        return InteractionResultHolder.success(stack);
    }

    private boolean warp(ServerPlayer player, ItemStack stack) {
        if (!player.isAlive() || player.isSpectator() || player.getCooldowns().isOnCooldown(this)) return false;
        var world = player.serverLevel();
        if (world.dimension() != Level.OVERWORLD) {
            tell(player, "Wrong Dimension");
            return false;
        }
        BlockPos target = world.getSharedSpawnPos();
        if (home) {
            target = player.getRespawnDimension() == Level.OVERWORLD ? player.getRespawnPosition() : null;
            if (target == null) {
                tell(player, "Your home bed was missing or obstructed");
                return false;
            }
        }
        Vec3 at = clear(player, target);
        player.stopRiding();
        player.teleportTo(at.x, at.y, at.z);
        player.fallDistance = 0;
        wear(player, stack);
        world.playSound(null, player.blockPosition(), SoundEvents.ENDERMAN_TELEPORT, SoundSource.PLAYERS, 1, 1);
        player.getCooldowns().addCooldown(this, COOLDOWN);
        return true;
    }

    /** The first place at or above the target where the player does not stand inside a block. */
    private static Vec3 clear(ServerPlayer player, BlockPos target) {
        var world = player.serverLevel();
        Vec3 at = Vec3.atBottomCenterOf(target);
        while (at.y < world.getMaxBuildHeight() && !world.noCollision(player, player.getDimensions(player.getPose()).makeBoundingBox(at)))
            at = at.add(0, 1, 0);
        return at;
    }
}
