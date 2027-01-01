// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.Consumer;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.Vec3;

public final class ItemTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    /** A stack with the count, damage and tag a saved one would have. */
    private static ItemStack stack(String id, int damage, String key, int value) {
        var tag = new CompoundTag();
        tag.putString("id", "forge_utilities:" + id);
        tag.putByte("Count", (byte) 1);
        var inner = new CompoundTag();
        if (damage > 0) inner.putInt("Damage", damage);
        if (key != null) inner.putInt(key, value);
        if (!inner.isEmpty()) tag.put("tag", inner);
        return ItemStack.of(tag);
    }
    private static ItemStack stack(String id) { return stack(id, 0, null, 0); }

    /** Runs with a survival player who stands in the arena, and removes them afterwards. */
    private static void with(GameTestHelper test, ItemStack held, Consumer<ServerPlayer> body) {
        ServerPlayer player = test.makeMockServerPlayerInLevel();
        try {
            player.setGameMode(GameType.SURVIVAL);
            stand(test, player);
            player.setItemInHand(InteractionHand.MAIN_HAND, held);
            body.accept(player);
        } finally {
            test.getLevel().getServer().getPlayerList().remove(player);
        }
        test.succeed();
    }
    private static void stand(GameTestHelper test, ServerPlayer player) {
        player.setPos(Vec3.atBottomCenterOf(test.absolutePos(AT)));
    }
    private static boolean use(ServerPlayer player) {
        return player.getMainHandItem().use(player.level(), player, InteractionHand.MAIN_HAND).getResult().consumesAction();
    }
    private static void rightClick(ServerPlayer player) {
        // Slot 36 of the player's own screen is the first hotbar slot.
        player.inventoryMenu.clicked(36 + player.getInventory().selected, 1, ClickType.PICKUP, player);
    }
    private static double speed(net.minecraft.world.entity.LivingEntity entity) {
        return entity.getAttributeValue(Attributes.MOVEMENT_SPEED);
    }
    private static void near(GameTestHelper test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-6, message + ": " + actual);
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void everyItemIsSingleAndKeepsItsTagWhenSaved(GameTestHelper test) {
        for (String id : java.util.List.of("tool_warp_spawn", "tool_warp_home", "charm_speed", "charm_fire",
                "sleeping_mat", "sack_ender", "tool_auto_torch")) {
            var key = new ResourceLocation("forge_utilities", id);
            test.assertTrue(BuiltInRegistries.ITEM.containsKey(key), id);
            var recipe = test.getLevel().getRecipeManager().byKey(key);
            test.assertTrue(recipe.isPresent(), "Missing crafting recipe for " + id);
            ItemStack output = recipe.orElseThrow().value().getResultItem(test.getLevel().registryAccess());
            test.assertTrue(output.is(BuiltInRegistries.ITEM.get(key)) && output.getCount() == 1, "Wrong recipe output for " + id);
            ItemStack stack = stack(id, 3, "unknown", 7);
            test.assertTrue(stack.getMaxStackSize() == 1, id + " must not stack");
            ItemStack again = ItemStack.of(stack.save(new CompoundTag()));
            test.assertTrue(ItemStack.matches(stack, again) && again.getTag().getInt("unknown") == 7, id + " lost data");
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void wingWarpsToWorldSpawnAboveBlocksAndRests(GameTestHelper test) {
        with(test, stack("tool_warp_spawn"), player -> {
            var world = test.getLevel();
            BlockPos old = world.getSharedSpawnPos();
            float angle = world.getSharedSpawnAngle();
            BlockPos spawn = test.absolutePos(new BlockPos(6, 2, 6));
            try {
                world.setDefaultSpawnPos(spawn, 0);
                world.setBlockAndUpdate(spawn, Blocks.STONE.defaultBlockState());
                test.assertTrue(use(player), "The wing must warp");
                test.assertTrue(player.blockPosition().equals(spawn.above()), "It must arrive above the block");
                test.assertTrue(player.getMainHandItem().getDamageValue() == 2, "A use from the hand costs two points");
                stand(test, player);
                test.assertFalse(use(player), "It must rest between uses");
                test.assertTrue(player.blockPosition().equals(test.absolutePos(AT)), "A refused use must not move");
                test.assertTrue(player.getMainHandItem().getDamageValue() == 2, "A refused use must cost nothing");
            } finally {
                world.setDefaultSpawnPos(old, angle);
            }
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void primeWingNeedsAHomeAndWorksFromTheInventory(GameTestHelper test) {
        with(test, stack("tool_warp_home"), player -> {
            test.assertFalse(use(player), "There is no home yet");
            test.assertTrue(player.getMainHandItem().getDamageValue() == 0, "A refused use must cost nothing");
            BlockPos home = test.absolutePos(new BlockPos(1, 3, 1));
            player.setRespawnPosition(Level.NETHER, home, 0, true, false);
            test.assertFalse(use(player), "A home in another dimension must not count");
            player.setRespawnPosition(Level.OVERWORLD, home, 0, true, false);
            rightClick(player);
            test.assertTrue(player.blockPosition().equals(home), "It must go home");
            test.assertTrue(player.getMainHandItem().getDamageValue() == 1, "A use from the inventory costs one point");
            test.assertTrue(player.inventoryMenu.getCarried().isEmpty(), "The click must not pick it up");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void wornOutWingBreaksOnItsNextUse(GameTestHelper test) {
        with(test, stack("tool_warp_home", 15, null, 0), player -> {
            player.setRespawnPosition(Level.OVERWORLD, test.absolutePos(AT), 0, true, false);
            rightClick(player);
            test.assertTrue(player.getMainHandItem().getDamageValue() == 16, "It must survive its last point");
            player.getCooldowns().removeCooldown(player.getMainHandItem().getItem());
            test.assertTrue(use(player), "The last use must still warp");
            test.assertTrue(player.getMainHandItem().isEmpty(), "Then it must break");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void speedCharmsAddUpAndLeaveNothingBehind(GameTestHelper test) {
        with(test, stack("charm_speed"), player -> {
            double walk = speed(player);
            Charm.tick(player);
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "One charm");
            player.getInventory().setItem(20, stack("charm_speed"));
            Charm.tick(player);
            near(test, speed(player), walk + 0.16, "Two charms");
            player.getInventory().setItem(20, stack("charm_speed", 20000, null, 0));
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "A worn out charm must rest");
            rightClick(player);
            test.assertTrue(player.getMainHandItem().getTag().getInt("onoff") == 0, "The click must switch it off");
            Charm.tick(player);
            near(test, speed(player), walk, "A charm that is off");
            rightClick(player);
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "A charm that is on again");
            player.getInventory().clearContent();
            Charm.tick(player);
            near(test, speed(player), walk, "No charm");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void speedCharmMovesItsBoostToAMount(GameTestHelper test) {
        with(test, stack("charm_speed"), player -> {
            var horse = test.spawnWithNoFreeWill(EntityType.HORSE, AT);
            horse.setTamed(true);
            horse.equipSaddle(null);
            double walk = speed(player), trot = speed(horse);
            Charm.tick(player);
            test.assertTrue(player.startRiding(horse, true), "The player must ride");
            Charm.tick(player);
            near(test, speed(player), walk, "The rider");
            near(test, speed(horse), trot + 0.08, "The mount");
            player.stopRiding();
            player.getInventory().clearContent();
            Charm.tick(player);
            near(test, speed(horse), trot, "The mount afterwards");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void fireCharmProtectsOnceAndStaysWhenWornOut(GameTestHelper test) {
        with(test, stack("charm_fire", 15, null, 0), player -> {
            Charm.tick(player);
            test.assertFalse(player.hasEffect(MobEffects.FIRE_RESISTANCE), "It must wait for fire");
            player.setRemainingFireTicks(100);
            Charm.tick(player);
            Charm.tick(player);
            var effect = player.getEffect(MobEffects.FIRE_RESISTANCE);
            test.assertTrue(effect != null && effect.getDuration() == 200, "It must protect for ten seconds");
            ItemStack charm = player.getMainHandItem();
            test.assertTrue(charm.getDamageValue() == 16, "It must wear once, not every tick");
            player.removeEffect(MobEffects.FIRE_RESISTANCE);
            Charm.tick(player);
            test.assertFalse(player.hasEffect(MobEffects.FIRE_RESISTANCE), "A worn out charm must rest");
            test.assertFalse(charm.isEmpty(), "A worn out charm must stay");
            test.assertTrue(charm.getItem().isValidRepairItem(charm, new ItemStack(Items.BLAZE_ROD)), "A blaze rod repairs it");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void autoTorchLightsSolidGroundAndRefills(GameTestHelper test) {
        // A closed stone room is dark at any hour.
        for (BlockPos pos : BlockPos.betweenClosed(1, 1, 1, 5, 5, 5))
            if (pos.getX() % 4 == 1 || pos.getY() % 4 == 1 || pos.getZ() % 4 == 1) test.setBlock(pos, Blocks.STONE);
        test.runAfterDelay(20, () -> with(test, stack("tool_auto_torch", 0, "onoff", 0), player -> {
            Charm.tick(player);
            test.assertBlockPresent(Blocks.AIR, AT);
            rightClick(player);
            test.setBlock(AT, Blocks.WATER);
            Charm.tick(player);
            test.assertBlockPresent(Blocks.WATER, AT);
            test.setBlock(AT, Blocks.AIR);
            Charm.tick(player);
            test.assertBlockPresent(Blocks.TORCH, AT);
            ItemStack charm = player.getMainHandItem();
            test.assertTrue(charm.getDamageValue() == 1, "A torch costs one point");
            player.getInventory().setItem(20, new ItemStack(Items.TORCH, 5));
            Charm.tick(player);
            Charm.tick(player);
            test.assertTrue(charm.getDamageValue() == 0, "A carried torch must refill it");
            test.assertTrue(player.getInventory().getItem(20).getCount() == 4, "It must take one torch for one point");
        }));
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void sackOpensItsUsersEnderChest(GameTestHelper test) {
        with(test, stack("sack_ender"), player -> {
            player.getEnderChestInventory().setItem(4, new ItemStack(Items.DIAMOND, 3));
            test.assertTrue(use(player), "The sack must open");
            var screen = player.containerMenu;
            test.assertTrue(screen != player.inventoryMenu && screen.getSlot(4).getItem().getCount() == 3, "It must show the chest");
            screen.clicked(4, 0, ClickType.QUICK_MOVE, player);
            test.assertTrue(player.getEnderChestInventory().getItem(4).isEmpty(), "Taking must empty the chest");
            test.assertTrue(player.getInventory().countItem(Items.DIAMOND) == 3, "Taking must not copy or lose goods");
            player.closeContainer();
        });
    }

    // Changing the clock affects every test in the world, so this one runs by itself.
    @GameTest(template = EMPTY_STRUCTURE, batch = "night")
    public void matSleepsAtNightAndMovesTheSpawnOnlyWhenOn(GameTestHelper test) {
        var world = test.getLevel();
        long time = world.getDayTime();
        test.setBlock(AT.below(), Blocks.STONE);
        with(test, stack("sleeping_mat"), player -> {
            try {
                world.setDayTime(6000);
                world.updateSkyBrightness();
                test.assertFalse(use(player), "Nobody sleeps by day");
                test.assertTrue(player.getMainHandItem().getDamageValue() == 0, "A refused use must cost nothing");
                world.setDayTime(18000);
                world.updateSkyBrightness();
                test.assertTrue(use(player) && player.isSleeping(), "The player must sleep");
                for (int i = 0; i < 5; i++) player.doTick();
                test.assertTrue(player.isSleeping(), "Sleep must last without a bed block");
                test.assertTrue(player.getRespawnPosition() == null, "The spawn point must stay");
                test.assertTrue(player.getMainHandItem().getDamageValue() == 1, "Sleep costs one point");
                player.setShiftKeyDown(true);
                player.doTick();
                test.assertFalse(player.isSleeping(), "Sneaking must get up");
                player.setShiftKeyDown(false);
                stand(test, player);
                rightClick(player);
                test.assertTrue(use(player), "The player must sleep again");
                test.assertTrue(test.absolutePos(AT).equals(player.getRespawnPosition()), "The spawn point must move");
                player.stopSleepInBed(true, true);
                player.doTick();
                test.assertFalse(player.isSleeping(), "The player must be up");
            } finally {
                world.setDayTime(time);
                world.updateSkyBrightness();
            }
        });
    }
}
