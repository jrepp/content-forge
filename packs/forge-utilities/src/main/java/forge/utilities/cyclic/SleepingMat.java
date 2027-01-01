// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import net.fabricmc.fabric.api.entity.event.v1.EntitySleepEvents;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

/** Lets its owner sleep where they stand. Switched on, it also moves their spawn point there. */
final class SleepingMat extends Gadget {
    private static final Set<UUID> SLEEPERS = new HashSet<>();

    SleepingMat() { super(100, "cyclic_spawn", false); }

    @Override String switched(boolean on) { return on ? "Sets Spawnpoint" : "Spawnpoint Off"; }
    @Override public boolean hasGlint(ItemStack stack) { return isOn(stack) || super.hasGlint(stack); }

    static void watchSleepers() {
        // Without this, the game wakes anyone who does not lie in a bed block. Sneaking gets up.
        EntitySleepEvents.ALLOW_BED.register((entity, pos, state, vanilla) ->
            SLEEPERS.contains(entity.getUuid()) && !entity.isSneaking() ? ActionResult.SUCCESS : ActionResult.PASS);
        EntitySleepEvents.STOP_SLEEPING.register((entity, pos) -> SLEEPERS.remove(entity.getUuid()));
    }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        ItemStack stack = user.getStackInHand(hand);
        if (!(user instanceof ServerPlayerEntity player)) return TypedActionResult.consume(stack);
        player.stopRiding();
        // Cyclic asked only for night. It did not look for monsters or for room to lie down.
        if (!player.isAlive() || player.isSpectator() || player.isSleeping() || world.isDay()) {
            tell(player, "You can sleep only at night");
            return TypedActionResult.fail(stack);
        }
        boolean spawn = isOn(stack);
        BlockPos pos = player.getBlockPos();
        SLEEPERS.add(player.getUuid());
        player.sleep(pos);
        player.setVelocity(Vec3d.ZERO);
        player.getServerWorld().updateSleepingPlayers();
        wear(player, stack);
        tell(player, "Trying to sleep...");
        // In 1.12 a spawn point set in another dimension did not apply on respawn.
        if (spawn && world.getRegistryKey() == World.OVERWORLD) player.setSpawnPoint(World.OVERWORLD, pos, player.getYaw(), true, false);
        return TypedActionResult.success(stack);
    }
}
