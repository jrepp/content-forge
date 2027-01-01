// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

/** Takes its owner to the world spawn, or to their own spawn point. Works in the overworld only. */
final class Wing extends Gadget {
    static final int COOLDOWN = 600;
    private final boolean home;

    Wing(boolean home) {
        super(16, "", true);
        this.home = home;
    }

    // A wing has no switch: clicking it in an inventory uses it.
    @Override void toggle(ServerPlayerEntity player, ItemStack stack) { warp(player, stack); }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        ItemStack stack = user.getStackInHand(hand);
        if (!(user instanceof ServerPlayerEntity player)) return TypedActionResult.consume(stack);
        if (!warp(player, stack)) return TypedActionResult.fail(stack);
        // Cyclic wore a wing twice when it was used from the hand, and once from an inventory.
        wear(player, stack);
        return TypedActionResult.success(stack);
    }

    private boolean warp(ServerPlayerEntity player, ItemStack stack) {
        if (!player.isAlive() || player.isSpectator() || player.getItemCooldownManager().isCoolingDown(this)) return false;
        var world = player.getServerWorld();
        if (world.getRegistryKey() != World.OVERWORLD) {
            tell(player, "Wrong Dimension");
            return false;
        }
        BlockPos target = world.getSpawnPos();
        if (home) {
            target = player.getSpawnPointDimension() == World.OVERWORLD ? player.getSpawnPointPosition() : null;
            if (target == null) {
                tell(player, "Your home bed was missing or obstructed");
                return false;
            }
        }
        Vec3d at = clear(player, target);
        player.stopRiding();
        player.requestTeleport(at.x, at.y, at.z);
        player.fallDistance = 0;
        wear(player, stack);
        world.playSound(null, player.getBlockPos(), SoundEvents.ENTITY_ENDERMAN_TELEPORT, SoundCategory.PLAYERS, 1, 1);
        player.getItemCooldownManager().set(this, COOLDOWN);
        return true;
    }

    /** The first place at or above the target where the player does not stand inside a block. */
    private static Vec3d clear(ServerPlayerEntity player, BlockPos target) {
        var world = player.getServerWorld();
        Vec3d at = Vec3d.ofBottomCenter(target);
        while (at.y < world.getTopY() && !world.isSpaceEmpty(player, player.getDimensions(player.getPose()).getBoxAt(at)))
            at = at.add(0, 1, 0);
        return at;
    }
}
