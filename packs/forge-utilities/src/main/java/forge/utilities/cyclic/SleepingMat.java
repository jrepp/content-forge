// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import net.fabricmc.fabric.api.entity.event.v1.EntitySleepEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.Vec3;

/** Lets its owner sleep where they stand. Switched on, it also moves their spawn point there. */
final class SleepingMat extends Gadget {
    private static final Set<UUID> SLEEPERS = new HashSet<>();

    SleepingMat() { super(100, "cyclic_spawn", false); }

    @Override String switched(boolean on) { return on ? "Sets Spawnpoint" : "Spawnpoint Off"; }
    @Override public boolean isFoil(ItemStack stack) { return isOn(stack) || super.isFoil(stack); }

    static void watchSleepers() {
        // Without this, the game wakes anyone who does not lie in a bed block. Sneaking gets up.
        EntitySleepEvents.ALLOW_BED.register((entity, pos, state, vanilla) ->
            SLEEPERS.contains(entity.getUUID()) && !entity.isShiftKeyDown() ? InteractionResult.SUCCESS : InteractionResult.PASS);
        EntitySleepEvents.STOP_SLEEPING.register((entity, pos) -> SLEEPERS.remove(entity.getUUID()));
    }

    @Override public InteractionResultHolder<ItemStack> use(Level world, Player user, InteractionHand hand) {
        ItemStack stack = user.getItemInHand(hand);
        if (!(user instanceof ServerPlayer player)) return InteractionResultHolder.consume(stack);
        player.stopRiding();
        // Cyclic asked only for night. It did not look for monsters or for room to lie down.
        if (!player.isAlive() || player.isSpectator() || player.isSleeping() || world.isDay()) {
            tell(player, "You can sleep only at night");
            return InteractionResultHolder.fail(stack);
        }
        boolean spawn = isOn(stack);
        BlockPos pos = player.blockPosition();
        SLEEPERS.add(player.getUUID());
        player.startSleeping(pos);
        player.setDeltaMovement(Vec3.ZERO);
        player.serverLevel().updateSleepingPlayerList();
        wear(player, stack);
        tell(player, "Trying to sleep...");
        // In 1.12 a spawn point set in another dimension did not apply on respawn.
        if (spawn && world.dimension() == Level.OVERWORLD) player.setRespawnPosition(Level.OVERWORLD, pos, player.getYRot(), true, false);
        return InteractionResultHolder.success(stack);
    }
}
