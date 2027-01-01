// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification.quests;

import forge.unification.quests.QuestBook.Quest;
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
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.core.Direction;

public final class QuestTests implements FabricGameTest {
    private static final String CHAPTER = "forge_unification:getting_started/";
    private static final int CONFIRM = 49, CLAIM = 53, CHOICES = 36;

    private static void with(GameTestHelper test, Consumer<ServerPlayer> body) {
        ServerPlayer player = test.makeMockServerPlayerInLevel();
        try {
            player.setGameMode(GameType.SURVIVAL);
            player.getInventory().clearContent();
            body.accept(player);
        } finally {
            test.getLevel().getServer().getPlayerList().remove(player);
        }
        test.succeed();
    }

    private static Quest quest(String id) { return Quests.book().quests().get(CHAPTER + id); }
    private static int carried(ServerPlayer player) { return player.getInventory().items.stream().mapToInt(ItemStack::getCount).sum(); }
    private static void click(ServerPlayer player, int slot) { player.containerMenu.clicked(slot, 0, ClickType.PICKUP, player); }

    /** Opens the book at a quest the way a player does. */
    private static void open(ServerPlayer player, Quest quest) {
        player.closeContainer();
        QuestMenu.open(player);
        click(player, Quests.book().chapters().get(0).quests().indexOf(quest));
    }

    /** Gives what a quest asks for, and hands it over if the quest keeps it. */
    private static void finish(GameTestHelper test, ServerPlayer player, Quest quest) {
        player.getInventory().clearContent();
        for (var task : quest.tasks()) {
            if (!(task instanceof QuestBook.Collect collect)) continue;
            for (var item : collect.items()) {
                var stack = Quests.stack(item);
                stack.setCount(item.count());
                player.getInventory().add(stack);
            }
        }
        Quests.look(player);
        open(player, quest);
        click(player, CONFIRM);
        test.assertTrue(Quests.progress(player).complete(quest.id()), quest.id() + " is complete");
        player.getInventory().clearContent();
    }

    private static void claim(ServerPlayer player, Quest quest) {
        open(player, quest);
        click(player, quest.choice() == null ? CLAIM : CHOICES);
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void loadsTheFirstChapter(GameTestHelper test) {
        test.assertTrue(Quests.book().chapters().size() == 1 && Quests.book().quests().size() == 12, "12 quests in 1 chapter");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void finishesTheChapterAndPaysEachRewardOnce(GameTestHelper test) {
        with(test, player -> {
            for (var quest : Quests.book().chapters().get(0).quests()) {
                finish(test, player, quest);
                claim(player, quest);
                test.assertTrue(carried(player) > 0, quest.id() + " gave a reward");
                int before = carried(player);
                claim(player, quest);
                test.assertTrue(carried(player) == before, quest.id() + " gave it once");
            }
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void savesClaimsWithTheInventory(GameTestHelper test) {
        var saved = new CompoundTag();
        var quest = quest("brewing_stand");
        with(test, player -> {
            finish(test, player, quest);
            claim(player, quest);
            player.saveWithoutId(saved);
        });
        with(test, player -> {
            player.load(saved);
            test.assertTrue(player.getInventory().countItem(Items.BLAZE_POWDER) == 5, "the reward was saved");
            test.assertTrue(Quests.progress(player).claimed(quest.id()), "the claim was saved");
            claim(player, quest);
            test.assertTrue(player.getInventory().countItem(Items.BLAZE_POWDER) == 5, "no second reward after a reload");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void keepsTheClaimOpenWithoutRoom(GameTestHelper test) {
        with(test, player -> {
            var quest = quest("welcome");
            finish(test, player, quest);
            for (int slot = 0; slot < 36; slot++) player.getInventory().items.set(slot, new ItemStack(Items.DIRT, 64));
            claim(player, quest);
            test.assertTrue(!Quests.progress(player).claimed(quest.id()) && player.getInventory().countItem(Items.DIRT) == 36 * 64, "nothing was given");
            player.getInventory().clearContent();
            claim(player, quest);
            test.assertTrue(Quests.progress(player).claimed(quest.id()) && carried(player) > 0, "given once there is room");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void keepsOnlyWhatTheQuestAsksFor(GameTestHelper test) {
        with(test, player -> {
            player.getInventory().add(new ItemStack(Items.IRON_BLOCK, 5));
            Quests.look(player);
            open(player, quest("solid_savings"));
            test.assertTrue(player.getInventory().countItem(Items.IRON_BLOCK) == 5, "carrying takes nothing");
            click(player, CONFIRM);
            test.assertTrue(player.getInventory().countItem(Items.IRON_BLOCK) == 3, "handing over takes two");
            test.assertTrue(!Quests.progress(player).complete(quest("solid_savings").id()), "gold and diamond are still missing");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void locksQuestsAndTellsPotionsApart(GameTestHelper test) {
        with(test, player -> {
            player.getInventory().add(new ItemStack(Items.POTION));
            Quests.look(player);
            test.assertTrue(!Quests.progress(player).unlocked(quest("first_brew")), "the stand comes first");
            finish(test, player, quest("brewing_stand"));
            player.getInventory().add(new ItemStack(Items.POTION));
            Quests.look(player);
            test.assertTrue(!Quests.progress(player).complete(quest("first_brew").id()), "a plain bottle is not enough");
            finish(test, player, quest("first_brew"));
        });
    }

    /** The icons are real stacks, so no kind of click may hand one over or swallow an item. */
    @GameTest(template = EMPTY_STRUCTURE)
    public void givesNoIconsAway(GameTestHelper test) {
        with(test, player -> {
            player.getInventory().items.set(0, new ItemStack(Items.DIRT, 7));
            for (var type : ClickType.values()) {
                for (int button = 0; button < 3; button++) {
                    for (int slot : new int[] {-999, 0, 4, 9, 27, 45, 53, 54, 81, 89}) {
                        if (!(player.containerMenu instanceof QuestMenu)) open(player, quest("solid_savings"));
                        player.containerMenu.clicked(slot, button, type, player);
                    }
                }
            }
            test.assertTrue(player.containerMenu.getCarried().isEmpty(), "nothing on the cursor");
            player.closeContainer();
            test.assertTrue(carried(player) == 7 && player.getInventory().countItem(Items.DIRT) == 7, "the inventory is unchanged");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void opensFromTheTomeAndTheLectern(GameTestHelper test) {
        with(test, player -> {
            var at = new BlockPos(3, 2, 3);
            test.setBlock(at, BuiltInRegistries.BLOCK.get(new ResourceLocation("forge_unification", "quest_lectern")));
            var pos = test.absolutePos(at);
            player.setPos(pos.getX() + 0.5, pos.getY(), pos.getZ() - 1.5);
            player.gameMode.useItemOn(player, player.level(), ItemStack.EMPTY, InteractionHand.MAIN_HAND, new BlockHitResult(pos.getCenter(), Direction.NORTH, pos, false));
            test.assertTrue(player.containerMenu instanceof QuestMenu, "the lectern opens the book");
            player.closeContainer();
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(BuiltInRegistries.ITEM.get(new ResourceLocation("forge_unification", "quest_tome"))));
            player.gameMode.useItem(player, player.level(), player.getMainHandItem(), InteractionHand.MAIN_HAND);
            test.assertTrue(player.containerMenu instanceof QuestMenu, "the tome opens the book");
        });
    }
}
