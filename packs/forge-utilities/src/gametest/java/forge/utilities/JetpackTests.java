// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import java.util.Arrays;
import java.util.function.Consumer;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.phys.Vec3;

public final class JetpackTests implements FabricGameTest {
    private static ItemStack pack() {
        return new ItemStack(BuiltInRegistries.ITEM.get(new ResourceLocation("forge_utilities", "jetpack")));
    }

    /** Runs with a survival player who stands in the arena, and removes them afterwards. */
    private static void with(GameTestHelper test, ItemStack worn, Consumer<ServerPlayer> body) {
        ServerPlayer player = test.makeMockServerPlayerInLevel();
        try {
            player.setGameMode(GameType.SURVIVAL);
            player.setPos(Vec3.atBottomCenterOf(test.absolutePos(new BlockPos(3, 2, 3))));
            player.setItemSlot(EquipmentSlot.CHEST, worn);
            body.accept(player);
        } finally {
            Jetpack.clearGauge(player);
            test.getLevel().getServer().getPlayerList().remove(player);
        }
        test.succeed();
    }

    private static void encodes(GameTestHelper test, Jetpack.Gauge gauge, int... expected) {
        byte[] bytes = Jetpack.encode(gauge);
        byte[] wanted = new byte[expected.length];
        for (int i = 0; i < expected.length; i++) wanted[i] = (byte) expected[i];
        test.assertTrue(Arrays.equals(bytes, wanted), gauge + " encoded as " + Arrays.toString(bytes));
    }

    private static void reads(GameTestHelper test, ServerPlayer player, Jetpack.Gauge expected) {
        var actual = Jetpack.read(player);
        test.assertTrue(actual.equals(expected), "Expected " + expected + " but read " + actual);
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void messageIsTenBigEndianBytes(GameTestHelper test) {
        encodes(test, new Jetpack.Gauge(true, false, 199, 200), 1, 1, 0, 0, 0, 199, 0, 0, 0, 200);
        encodes(test, new Jetpack.Gauge(true, true, 3000, 100_000), 1, 3, 0, 0, 0x0b, 0xb8, 0, 1, 0x86, 0xa0);
        encodes(test, new Jetpack.Gauge(true, false, 0, 200), 1, 1, 0, 0, 0, 0, 0, 0, 0, 200);
        with(test, ItemStack.EMPTY, player -> encodes(test, Jetpack.read(player), 1, 0, 0, 0, 0, 0, 0, 0, 0, 1));
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void storedHydrogenCountsTowardsFuel(GameTestHelper test) {
        with(test, pack(), player -> {
            var tag = player.getItemBySlot(EquipmentSlot.CHEST).getOrCreateTag();
            reads(test, player, new Jetpack.Gauge(true, false, 0, 200));
            tag.putInt("ThrustTicks", 50);
            tag.putInt("RecoveredHydrogen", 100);
            reads(test, player, new Jetpack.Gauge(true, false, 60, 2400));
            tag.putInt("RecoveredHydrogen", 30_000);
            reads(test, player, new Jetpack.Gauge(true, false, 3050, 3050));
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void offhandCoalCountsOnceBurning(GameTestHelper test) {
        with(test, pack(), player -> {
            player.setItemSlot(EquipmentSlot.OFFHAND, new ItemStack(Items.COAL, 2));
            reads(test, player, new Jetpack.Gauge(true, false, 0, 200));
            player.setShiftKeyDown(true);
            Jetpack.tick(player);
            reads(test, player, new Jetpack.Gauge(true, false, 199, 200));
            test.assertTrue(player.getOffhandItem().getCount() == 1, "One coal should burn");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void hoverRequestsAreLimited(GameTestHelper test) {
        with(test, pack(), player -> {
            Jetpack.requestHover(player, 100);
            test.assertTrue(Jetpack.read(player).hover(), "First request should toggle");
            Jetpack.requestHover(player, 101);
            Jetpack.requestHover(player, 103);
            test.assertTrue(Jetpack.read(player).hover(), "Requests within 4 ticks should be ignored");
            Jetpack.requestHover(player, 104);
            test.assertTrue(!Jetpack.read(player).hover(), "Request after 4 ticks should toggle");
        });
    }
}
