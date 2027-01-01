// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.Consumer;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.block.Blocks;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.screen.slot.SlotActionType;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.GameMode;
import net.minecraft.world.World;

public final class ItemTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    /** A stack with the count, damage and tag a saved one would have. */
    private static ItemStack stack(String id, int damage, String key, int value) {
        var tag = new NbtCompound();
        tag.putString("id", "forge_utilities:" + id);
        tag.putByte("Count", (byte) 1);
        var inner = new NbtCompound();
        if (damage > 0) inner.putInt("Damage", damage);
        if (key != null) inner.putInt(key, value);
        if (!inner.isEmpty()) tag.put("tag", inner);
        return ItemStack.fromNbt(tag);
    }
    private static ItemStack stack(String id) { return stack(id, 0, null, 0); }

    /** Runs with a survival player who stands in the arena, and removes them afterwards. */
    private static void with(TestContext test, ItemStack held, Consumer<ServerPlayerEntity> body) {
        ServerPlayerEntity player = test.createMockCreativeServerPlayerInWorld();
        try {
            player.changeGameMode(GameMode.SURVIVAL);
            stand(test, player);
            player.setStackInHand(Hand.MAIN_HAND, held);
            body.accept(player);
        } finally {
            test.getWorld().getServer().getPlayerManager().remove(player);
        }
        test.complete();
    }
    private static void stand(TestContext test, ServerPlayerEntity player) {
        player.setPosition(Vec3d.ofBottomCenter(test.getAbsolutePos(AT)));
    }
    private static boolean use(ServerPlayerEntity player) {
        return player.getMainHandStack().use(player.getWorld(), player, Hand.MAIN_HAND).getResult().isAccepted();
    }
    private static void rightClick(ServerPlayerEntity player) {
        // Slot 36 of the player's own screen is the first hotbar slot.
        player.playerScreenHandler.onSlotClick(36 + player.getInventory().selectedSlot, 1, SlotActionType.PICKUP, player);
    }
    private static double speed(net.minecraft.entity.LivingEntity entity) {
        return entity.getAttributeValue(EntityAttributes.GENERIC_MOVEMENT_SPEED);
    }
    private static void near(TestContext test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-6, message + ": " + actual);
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void everyItemIsSingleAndKeepsItsTagWhenSaved(TestContext test) {
        for (String id : java.util.List.of("tool_warp_spawn", "tool_warp_home", "charm_speed", "charm_fire",
                "sleeping_mat", "sack_ender", "tool_auto_torch")) {
            var key = new Identifier("forge_utilities", id);
            test.assertTrue(Registries.ITEM.containsId(key), id);
            var recipe = test.getWorld().getRecipeManager().get(key);
            test.assertTrue(recipe.isPresent(), "Missing crafting recipe for " + id);
            ItemStack output = recipe.orElseThrow().value().getResult(test.getWorld().getRegistryManager());
            test.assertTrue(output.isOf(Registries.ITEM.get(key)) && output.getCount() == 1, "Wrong recipe output for " + id);
            ItemStack stack = stack(id, 3, "unknown", 7);
            test.assertTrue(stack.getMaxCount() == 1, id + " must not stack");
            ItemStack again = ItemStack.fromNbt(stack.writeNbt(new NbtCompound()));
            test.assertTrue(ItemStack.areEqual(stack, again) && again.getNbt().getInt("unknown") == 7, id + " lost data");
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void wingWarpsToWorldSpawnAboveBlocksAndRests(TestContext test) {
        with(test, stack("tool_warp_spawn"), player -> {
            var world = test.getWorld();
            BlockPos old = world.getSpawnPos();
            float angle = world.getSpawnAngle();
            BlockPos spawn = test.getAbsolutePos(new BlockPos(6, 2, 6));
            try {
                world.setSpawnPos(spawn, 0);
                world.setBlockState(spawn, Blocks.STONE.getDefaultState());
                test.assertTrue(use(player), "The wing must warp");
                test.assertTrue(player.getBlockPos().equals(spawn.up()), "It must arrive above the block");
                test.assertTrue(player.getMainHandStack().getDamage() == 2, "A use from the hand costs two points");
                stand(test, player);
                test.assertFalse(use(player), "It must rest between uses");
                test.assertTrue(player.getBlockPos().equals(test.getAbsolutePos(AT)), "A refused use must not move");
                test.assertTrue(player.getMainHandStack().getDamage() == 2, "A refused use must cost nothing");
            } finally {
                world.setSpawnPos(old, angle);
            }
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void primeWingNeedsAHomeAndWorksFromTheInventory(TestContext test) {
        with(test, stack("tool_warp_home"), player -> {
            test.assertFalse(use(player), "There is no home yet");
            test.assertTrue(player.getMainHandStack().getDamage() == 0, "A refused use must cost nothing");
            BlockPos home = test.getAbsolutePos(new BlockPos(1, 3, 1));
            player.setSpawnPoint(World.NETHER, home, 0, true, false);
            test.assertFalse(use(player), "A home in another dimension must not count");
            player.setSpawnPoint(World.OVERWORLD, home, 0, true, false);
            rightClick(player);
            test.assertTrue(player.getBlockPos().equals(home), "It must go home");
            test.assertTrue(player.getMainHandStack().getDamage() == 1, "A use from the inventory costs one point");
            test.assertTrue(player.playerScreenHandler.getCursorStack().isEmpty(), "The click must not pick it up");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void wornOutWingBreaksOnItsNextUse(TestContext test) {
        with(test, stack("tool_warp_home", 15, null, 0), player -> {
            player.setSpawnPoint(World.OVERWORLD, test.getAbsolutePos(AT), 0, true, false);
            rightClick(player);
            test.assertTrue(player.getMainHandStack().getDamage() == 16, "It must survive its last point");
            player.getItemCooldownManager().remove(player.getMainHandStack().getItem());
            test.assertTrue(use(player), "The last use must still warp");
            test.assertTrue(player.getMainHandStack().isEmpty(), "Then it must break");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void speedCharmsAddUpAndLeaveNothingBehind(TestContext test) {
        with(test, stack("charm_speed"), player -> {
            double walk = speed(player);
            Charm.tick(player);
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "One charm");
            player.getInventory().setStack(20, stack("charm_speed"));
            Charm.tick(player);
            near(test, speed(player), walk + 0.16, "Two charms");
            player.getInventory().setStack(20, stack("charm_speed", 20000, null, 0));
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "A worn out charm must rest");
            rightClick(player);
            test.assertTrue(player.getMainHandStack().getNbt().getInt("onoff") == 0, "The click must switch it off");
            Charm.tick(player);
            near(test, speed(player), walk, "A charm that is off");
            rightClick(player);
            Charm.tick(player);
            near(test, speed(player), walk + 0.08, "A charm that is on again");
            player.getInventory().clear();
            Charm.tick(player);
            near(test, speed(player), walk, "No charm");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void speedCharmMovesItsBoostToAMount(TestContext test) {
        with(test, stack("charm_speed"), player -> {
            var horse = test.spawnMob(EntityType.HORSE, AT);
            horse.setTame(true);
            horse.saddle(null);
            double walk = speed(player), trot = speed(horse);
            Charm.tick(player);
            test.assertTrue(player.startRiding(horse, true), "The player must ride");
            Charm.tick(player);
            near(test, speed(player), walk, "The rider");
            near(test, speed(horse), trot + 0.08, "The mount");
            player.stopRiding();
            player.getInventory().clear();
            Charm.tick(player);
            near(test, speed(horse), trot, "The mount afterwards");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void fireCharmProtectsOnceAndStaysWhenWornOut(TestContext test) {
        with(test, stack("charm_fire", 15, null, 0), player -> {
            Charm.tick(player);
            test.assertFalse(player.hasStatusEffect(StatusEffects.FIRE_RESISTANCE), "It must wait for fire");
            player.setFireTicks(100);
            Charm.tick(player);
            Charm.tick(player);
            var effect = player.getStatusEffect(StatusEffects.FIRE_RESISTANCE);
            test.assertTrue(effect != null && effect.getDuration() == 200, "It must protect for ten seconds");
            ItemStack charm = player.getMainHandStack();
            test.assertTrue(charm.getDamage() == 16, "It must wear once, not every tick");
            player.removeStatusEffect(StatusEffects.FIRE_RESISTANCE);
            Charm.tick(player);
            test.assertFalse(player.hasStatusEffect(StatusEffects.FIRE_RESISTANCE), "A worn out charm must rest");
            test.assertFalse(charm.isEmpty(), "A worn out charm must stay");
            test.assertTrue(charm.getItem().canRepair(charm, new ItemStack(Items.BLAZE_ROD)), "A blaze rod repairs it");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void autoTorchLightsSolidGroundAndRefills(TestContext test) {
        // A closed stone room is dark at any hour.
        for (BlockPos pos : BlockPos.iterate(1, 1, 1, 5, 5, 5))
            if (pos.getX() % 4 == 1 || pos.getY() % 4 == 1 || pos.getZ() % 4 == 1) test.setBlockState(pos, Blocks.STONE);
        test.waitAndRun(20, () -> with(test, stack("tool_auto_torch", 0, "onoff", 0), player -> {
            Charm.tick(player);
            test.expectBlock(Blocks.AIR, AT);
            rightClick(player);
            test.setBlockState(AT, Blocks.WATER);
            Charm.tick(player);
            test.expectBlock(Blocks.WATER, AT);
            test.setBlockState(AT, Blocks.AIR);
            Charm.tick(player);
            test.expectBlock(Blocks.TORCH, AT);
            ItemStack charm = player.getMainHandStack();
            test.assertTrue(charm.getDamage() == 1, "A torch costs one point");
            player.getInventory().setStack(20, new ItemStack(Items.TORCH, 5));
            Charm.tick(player);
            Charm.tick(player);
            test.assertTrue(charm.getDamage() == 0, "A carried torch must refill it");
            test.assertTrue(player.getInventory().getStack(20).getCount() == 4, "It must take one torch for one point");
        }));
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void sackOpensItsUsersEnderChest(TestContext test) {
        with(test, stack("sack_ender"), player -> {
            player.getEnderChestInventory().setStack(4, new ItemStack(Items.DIAMOND, 3));
            test.assertTrue(use(player), "The sack must open");
            var screen = player.currentScreenHandler;
            test.assertTrue(screen != player.playerScreenHandler && screen.getSlot(4).getStack().getCount() == 3, "It must show the chest");
            screen.onSlotClick(4, 0, SlotActionType.QUICK_MOVE, player);
            test.assertTrue(player.getEnderChestInventory().getStack(4).isEmpty(), "Taking must empty the chest");
            test.assertTrue(player.getInventory().count(Items.DIAMOND) == 3, "Taking must not copy or lose goods");
            player.closeHandledScreen();
        });
    }

    // Changing the clock affects every test in the world, so this one runs by itself.
    @GameTest(templateName = EMPTY_STRUCTURE, batchId = "night")
    public void matSleepsAtNightAndMovesTheSpawnOnlyWhenOn(TestContext test) {
        var world = test.getWorld();
        long time = world.getTimeOfDay();
        test.setBlockState(AT.down(), Blocks.STONE);
        with(test, stack("sleeping_mat"), player -> {
            try {
                world.setTimeOfDay(6000);
                world.calculateAmbientDarkness();
                test.assertFalse(use(player), "Nobody sleeps by day");
                test.assertTrue(player.getMainHandStack().getDamage() == 0, "A refused use must cost nothing");
                world.setTimeOfDay(18000);
                world.calculateAmbientDarkness();
                test.assertTrue(use(player) && player.isSleeping(), "The player must sleep");
                for (int i = 0; i < 5; i++) player.playerTick();
                test.assertTrue(player.isSleeping(), "Sleep must last without a bed block");
                test.assertTrue(player.getSpawnPointPosition() == null, "The spawn point must stay");
                test.assertTrue(player.getMainHandStack().getDamage() == 1, "Sleep costs one point");
                player.setSneaking(true);
                player.playerTick();
                test.assertFalse(player.isSleeping(), "Sneaking must get up");
                player.setSneaking(false);
                stand(test, player);
                rightClick(player);
                test.assertTrue(use(player), "The player must sleep again");
                test.assertTrue(test.getAbsolutePos(AT).equals(player.getSpawnPointPosition()), "The spawn point must move");
                player.wakeUp(true, true);
                player.playerTick();
                test.assertFalse(player.isSleeping(), "The player must be up");
            } finally {
                world.setTimeOfDay(time);
                world.calculateAmbientDarkness();
            }
        });
    }
}
