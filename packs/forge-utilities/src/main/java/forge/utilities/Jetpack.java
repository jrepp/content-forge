// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import net.minecraft.entity.EquipmentSlot;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Equipment;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.text.Text;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.world.World;

final class Jetpack extends Item implements Equipment {
    private static final int BURN_TICKS = 200;
    private static final String FUEL = "ThrustTicks";

    Jetpack() { super(new Settings().maxCount(1)); }

    @Override public EquipmentSlot getSlotType() { return EquipmentSlot.CHEST; }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        return equipAndSwap(this, world, user, hand);
    }

    static void tick(ServerPlayerEntity player) {
        if (!player.isAlive() || !player.isSneaking() || player.isSpectator() || player.hasVehicle()
                || player.getAbilities().flying || player.isFallFlying() || player.isSleeping()) return;
        ItemStack pack = player.getEquippedStack(EquipmentSlot.CHEST);
        if (!(pack.getItem() instanceof Jetpack)) return;
        int ticks = pack.hasNbt() ? Math.min(BURN_TICKS, pack.getNbt().getInt(FUEL)) : 0;
        if (ticks <= 0 && pack.hasNbt()) {
            // Legacy packs hold mB. Refill one burn at a time and retain fractional fuel.
            int reserve = pack.getNbt().getInt("RecoveredHydrogen");
            if (reserve >= 10 && reserve <= 1_000_000) {
                ticks = Math.min(BURN_TICKS, reserve / 10);
                pack.getNbt().putInt("RecoveredHydrogen", reserve - ticks * 10);
            }
        }
        if (ticks <= 0) {
            ItemStack fuel = player.getOffHandStack();
            if (!fuel.isOf(Items.COAL) && !fuel.isOf(Items.CHARCOAL)) {
                if (player.age % 20 == 0) player.sendMessage(Text.literal("Jetpack empty • Fill at a hydrogen tank or hold coal or charcoal offhand"), true);
                return;
            }
            fuel.decrement(1);
            ticks = BURN_TICKS;
        }
        pack.getOrCreateNbt().putInt(FUEL, ticks - 1);
        if (ticks % 20 == 0 || ticks == 1)
            player.sendMessage(Text.literal("Jetpack • " + (ticks - 1) + " ticks left"), true);
        var v = player.getVelocity();
        player.setVelocity(v.x, Math.min(0.48, Math.max(0.18, v.y + 0.14)), v.z);
        player.velocityModified = true;
        player.fallDistance = 0;
        if (player.age % 2 == 0) player.getServerWorld().spawnParticles(ParticleTypes.FLAME,
            player.getX(), player.getY(), player.getZ(), 3, 0.18, 0.04, 0.18, 0.01);
    }
}
