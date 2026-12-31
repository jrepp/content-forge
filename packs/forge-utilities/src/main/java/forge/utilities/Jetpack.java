// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import java.util.IdentityHashMap;
import net.minecraft.entity.boss.BossBar;
import net.minecraft.entity.boss.ServerBossBar;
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

public final class Jetpack extends Item implements Equipment {
    private static final int BURN_TICKS = 200;
    private static final String HOVER = "HoverMode";

    static int toggleHover(ServerPlayerEntity player) {
        var pack = player.getEquippedStack(EquipmentSlot.CHEST);
        if (!(pack.getItem() instanceof Jetpack) || player.isSpectator()) {
            player.sendMessage(Text.literal("Equip a jetpack to use hover mode"), true);
            return 0;
        }
        var tag = pack.getOrCreateNbt();
        boolean enabled = !tag.getBoolean(HOVER);
        tag.putBoolean(HOVER, enabled);
        gauge(player, pack);
        player.sendMessage(Text.literal(enabled ? "Hover on • Sneak to rise" : "Hover off"), true);
        return 1;
    }

    private static final String FUEL = "ThrustTicks";

    Jetpack() { super(new Settings().maxCount(1)); }

    @Override public EquipmentSlot getSlotType() { return EquipmentSlot.CHEST; }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        return equipAndSwap(this, world, user, hand);
    }

    // Private protocol-native gauge. Keep the action bar free for other interactions.
    private static final IdentityHashMap<ServerPlayerEntity, ServerBossBar> gauges = new IdentityHashMap<>();

    private static final IdentityHashMap<ServerPlayerEntity, ItemStack> burns = new IdentityHashMap<>();

    public static boolean powered(ServerPlayerEntity player) {
        return player.isAlive() && burns.get(player) == player.getEquippedStack(EquipmentSlot.CHEST);
    }

    static void clearGauge(ServerPlayerEntity player) {
        burns.remove(player);
        var gauge = gauges.remove(player);
        if (gauge != null) gauge.removePlayer(player);
    }

    private static void gauge(ServerPlayerEntity player, ItemStack pack) {
        if (!(pack.getItem() instanceof Jetpack) || !player.isAlive() || player.isSpectator()) {
            clearGauge(player);
            return;
        }
        var tag = pack.getNbt();
        int fuel = tag == null ? 0 : Math.max(0, Math.min(BURN_TICKS, tag.getInt(FUEL)));
        int reserve = tag == null ? 0 : Math.max(0, tag.getInt("RecoveredHydrogen"));
        if (reserve > 1_000_000) reserve = 0;
        int available = fuel + reserve / 10;
        var bar = gauges.computeIfAbsent(player, owner -> {
            var result = new ServerBossBar(Text.literal("Jetpack"), BossBar.Color.BLUE, BossBar.Style.NOTCHED_10);
            result.addPlayer(owner);
            return result;
        });
        int capacity = tag != null && tag.contains("RecoveredHydrogen") ? Math.max(2400, available) : BURN_TICKS;
        bar.setPercent((float)available / capacity);
        bar.setColor(available == 0 ? BossBar.Color.RED : BossBar.Color.BLUE);
        boolean hover = tag != null && tag.getBoolean(HOVER);
        bar.setName(Text.literal(available == 0 ? "Jetpack • Empty • Offhand coal or hydrogen tank"
            : "Jetpack • " + (available / 20) + "." + (available % 20 / 2) + " s • " + (hover ? "Hover • Sneak to rise" : "Sneak to thrust") + " • /hover"));
    }

    static void tick(ServerPlayerEntity player) {
        burns.remove(player);
        var equipped = player.getEquippedStack(EquipmentSlot.CHEST);
        if (player.age % 4 == 0 || !(equipped.getItem() instanceof Jetpack)) gauge(player, equipped);
        if (!player.isAlive() || player.isSpectator() || player.hasVehicle()
                || player.getAbilities().flying || player.isFallFlying() || player.isSleeping()) return;
        ItemStack pack = equipped;
        if (!(pack.getItem() instanceof Jetpack)) return;
        boolean rising = player.isSneaking();
        if (!rising && (player.isOnGround() || player.isTouchingWater() || player.isInLava()
                || !pack.hasNbt() || !pack.getNbt().getBoolean(HOVER)
                || !player.getWorld().isSpaceEmpty(player, player.getBoundingBox().offset(0, -0.01, 0)))) return;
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
        burns.put(player, pack);
        var v = player.getVelocity();
        player.setVelocity(v.x, rising ? Math.min(0.48, Math.max(0.18, v.y + 0.14)) : 0.0, v.z);
        player.velocityModified = true;
        player.fallDistance = 0;
        if (player.age % 2 == 0) player.getServerWorld().spawnParticles(ParticleTypes.FLAME,
            player.getX(), player.getY(), player.getZ(), 3, 0.18, 0.04, 0.18, 0.01);
    }
}
