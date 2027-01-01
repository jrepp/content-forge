// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import io.netty.buffer.Unpooled;
import java.nio.ByteBuffer;
import java.util.IdentityHashMap;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerBossEvent;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.BossEvent;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Equipable;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;

public final class Jetpack extends Item implements Equipable {
    private static final int BURN_TICKS = 200;
    private static final String HOVER = "HoverMode";
    static final ResourceLocation CHANNEL = new ResourceLocation("forge_utilities", "jetpack");
    static final ResourceLocation HOVER_CHANNEL = new ResourceLocation("forge_utilities", "jetpack_hover");
    private static final int HOVER_COOLDOWN = 4;

    static int toggleHover(ServerPlayer player) {
        var pack = player.getItemBySlot(EquipmentSlot.CHEST);
        if (!(pack.getItem() instanceof Jetpack) || player.isSpectator()) {
            player.displayClientMessage(Component.literal("Equip a jetpack to use hover mode"), true);
            return 0;
        }
        var tag = pack.getOrCreateTag();
        boolean enabled = !tag.getBoolean(HOVER);
        tag.putBoolean(HOVER, enabled);
        gauge(player);
        player.displayClientMessage(Component.literal(enabled ? "Hover on • Sneak to rise" : "Hover off"), true);
        return 1;
    }

    /** A client's request over the network, limited so that it cannot be flooded. */
    static void requestHover(ServerPlayer player, int now) {
        Integer last = toggled.get(player);
        if (last != null && now - last < HOVER_COOLDOWN) return;
        toggled.put(player, now);
        toggleHover(player);
    }

    private static final String FUEL = "ThrustTicks";

    Jetpack() { super(new Properties().stacksTo(1)); }

    @Override public EquipmentSlot getEquipmentSlot() { return EquipmentSlot.CHEST; }

    @Override public InteractionResultHolder<ItemStack> use(Level world, Player user, InteractionHand hand) {
        return swapWithEquipmentSlot(this, world, user, hand);
    }

    // Private protocol-native gauge. Keep the action bar free for other interactions.
    private static final IdentityHashMap<ServerPlayer, ServerBossEvent> gauges = new IdentityHashMap<>();
    private static final IdentityHashMap<ServerPlayer, Gauge> sent = new IdentityHashMap<>();
    private static final IdentityHashMap<ServerPlayer, Integer> toggled = new IdentityHashMap<>();

    private static final IdentityHashMap<ServerPlayer, ItemStack> burns = new IdentityHashMap<>();

    public static boolean powered(ServerPlayer player) {
        return player.isAlive() && burns.get(player) == player.getItemBySlot(EquipmentSlot.CHEST);
    }

    /** Forgets a player who has left or has been replaced by a respawn. */
    static void clearGauge(ServerPlayer player) {
        burns.remove(player);
        sent.remove(player);
        toggled.remove(player);
        hideBar(player);
    }

    private static void hideBar(ServerPlayer player) {
        var bar = gauges.remove(player);
        if (bar != null) bar.removePlayer(player);
    }

    record Gauge(boolean worn, boolean hover, int ticks, int capacity) {
        private static final Gauge NOT_WORN = new Gauge(false, false, 0, 1);
    }

    static Gauge read(ServerPlayer player) {
        var pack = player.getItemBySlot(EquipmentSlot.CHEST);
        if (!(pack.getItem() instanceof Jetpack) || !player.isAlive() || player.isSpectator()) return Gauge.NOT_WORN;
        var tag = pack.getTag();
        int fuel = tag == null ? 0 : Math.max(0, Math.min(BURN_TICKS, tag.getInt(FUEL)));
        int reserve = tag == null ? 0 : Math.max(0, tag.getInt("RecoveredHydrogen"));
        if (reserve > 1_000_000) reserve = 0;
        int available = fuel + reserve / 10;
        int capacity = tag != null && tag.contains("RecoveredHydrogen") ? Math.max(2400, available) : BURN_TICKS;
        return new Gauge(true, tag != null && tag.getBoolean(HOVER), available, capacity);
    }

    static byte[] encode(Gauge gauge) {
        int flags = (gauge.worn() ? 1 : 0) | (gauge.hover() ? 2 : 0);
        return ByteBuffer.allocate(10).put((byte)1).put((byte)flags).putInt(gauge.ticks()).putInt(gauge.capacity()).array();
    }

    private static void gauge(ServerPlayer player) {
        var state = read(player);
        boolean drawsOwn = ServerPlayNetworking.canSend(player, CHANNEL);
        if (!drawsOwn) sent.remove(player);
        else if (!state.equals(sent.put(player, state))) {
            ServerPlayNetworking.send(player, CHANNEL, new FriendlyByteBuf(Unpooled.wrappedBuffer(encode(state))));
        }
        if (!state.worn()) burns.remove(player);
        if (drawsOwn || !state.worn()) {
            hideBar(player);
            return;
        }
        var bar = gauges.computeIfAbsent(player, owner -> {
            var result = new ServerBossEvent(Component.literal("Jetpack"), BossEvent.BossBarColor.BLUE, BossEvent.BossBarOverlay.NOTCHED_10);
            result.addPlayer(owner);
            return result;
        });
        int available = state.ticks();
        bar.setProgress((float)available / state.capacity());
        bar.setColor(available == 0 ? BossEvent.BossBarColor.RED : BossEvent.BossBarColor.BLUE);
        bar.setName(Component.literal(available == 0 ? "Jetpack • Empty • Offhand coal or hydrogen tank"
            : "Jetpack • " + (available / 20) + "." + (available % 20 / 2) + " s • " + (state.hover() ? "Hover • Sneak to rise" : "Sneak to thrust") + " • /hover"));
    }

    static void tick(ServerPlayer player) {
        burns.remove(player);
        var equipped = player.getItemBySlot(EquipmentSlot.CHEST);
        if (player.tickCount % 4 == 0 || !(equipped.getItem() instanceof Jetpack)) gauge(player);
        if (!player.isAlive() || player.isSpectator() || player.isPassenger()
                || player.getAbilities().flying || player.isFallFlying() || player.isSleeping()) return;
        ItemStack pack = equipped;
        if (!(pack.getItem() instanceof Jetpack)) return;
        boolean rising = player.isShiftKeyDown();
        if (!rising && (player.onGround() || player.isInWater() || player.isInLava()
                || !pack.hasTag() || !pack.getTag().getBoolean(HOVER)
                || !player.level().noCollision(player, player.getBoundingBox().move(0, -0.01, 0)))) return;
        int ticks = pack.hasTag() ? Math.min(BURN_TICKS, pack.getTag().getInt(FUEL)) : 0;
        if (ticks <= 0 && pack.hasTag()) {
            // Legacy packs hold mB. Refill one burn at a time and retain fractional fuel.
            int reserve = pack.getTag().getInt("RecoveredHydrogen");
            if (reserve >= 10 && reserve <= 1_000_000) {
                ticks = Math.min(BURN_TICKS, reserve / 10);
                pack.getTag().putInt("RecoveredHydrogen", reserve - ticks * 10);
            }
        }
        if (ticks <= 0) {
            ItemStack fuel = player.getOffhandItem();
            if (!fuel.is(Items.COAL) && !fuel.is(Items.CHARCOAL)) {
                if (player.tickCount % 20 == 0) player.displayClientMessage(Component.literal("Jetpack empty • Fill at a hydrogen tank or hold coal or charcoal offhand"), true);
                return;
            }
            fuel.shrink(1);
            ticks = BURN_TICKS;
        }
        pack.getOrCreateTag().putInt(FUEL, ticks - 1);
        burns.put(player, pack);
        var v = player.getDeltaMovement();
        player.setDeltaMovement(v.x, rising ? Math.min(0.48, Math.max(0.18, v.y + 0.14)) : 0.0, v.z);
        player.hurtMarked = true;
        player.fallDistance = 0;
        if (player.tickCount % 2 == 0) player.serverLevel().sendParticles(ParticleTypes.FLAME,
            player.getX(), player.getY(), player.getZ(), 3, 0.18, 0.04, 0.18, 0.01);
    }
}
