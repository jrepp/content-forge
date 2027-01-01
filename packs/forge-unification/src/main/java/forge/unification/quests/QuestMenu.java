// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification.quests;

import forge.unification.quests.QuestBook.Chapter;
import forge.unification.quests.QuestBook.Quest;
import forge.unification.quests.QuestBook.Stack;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.ChatFormatting;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.StringTag;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** The quest book as a chest that any client can show. Its items are labels: clicking one never moves it. */
final class QuestMenu extends ChestMenu {
    private static final int ROWS = 6, SLOTS = ROWS * 9, LINE = 42;
    private static final int BACK = 45, CONFIRM = 49, CLAIM = 53;

    private final ServerPlayer player;
    private final SimpleContainer shown;
    private final Map<Integer, Runnable> buttons = new HashMap<>();
    private String chapter, quest;

    private QuestMenu(int id, Inventory inventory, SimpleContainer shown, ServerPlayer player) {
        super(MenuType.GENERIC_9x6, id, inventory, shown, ROWS);
        this.player = player;
        this.shown = shown;
        if (Quests.book().chapters().size() == 1) chapter = Quests.book().chapters().get(0).id();
        draw();
    }

    static void open(ServerPlayer player) {
        player.openMenu(new SimpleMenuProvider((id, inventory, p) -> new QuestMenu(id, inventory, new SimpleContainer(SLOTS), player), Component.literal("Quest book")));
    }

    @Override public void clicked(int slot, int button, ClickType type, Player clicker) {
        if (type == ClickType.PICKUP && buttons.containsKey(slot)) {
            buttons.get(slot).run();
            draw();
        }
        // The client has already moved the item on its side, so send everything again.
        sendAllDataToRemote();
    }
    @Override public ItemStack quickMoveStack(Player player, int slot) { return ItemStack.EMPTY; }
    @Override public boolean stillValid(Player player) { return true; }

    void draw() {
        shown.clearContent();
        buttons.clear();
        // A reload may have taken away what was open.
        var open = Quests.book().quests().get(quest);
        var in = Quests.book().chapters().stream().filter(c -> c.id().equals(chapter)).findFirst().orElse(null);
        if (open != null) drawQuest(open);
        else if (in != null) drawChapter(in);
        else drawChapters();
    }

    private void drawChapters() {
        int slot = 0;
        for (var chapter : Quests.book().chapters()) {
            if (slot == SLOTS) break;
            long done = chapter.quests().stream().filter(q -> progress().complete(q.id())).count();
            put(slot++, icon(chapter.icon()), chapter.title(), List.of(gray(done + " of " + chapter.quests().size() + " complete")), () -> this.chapter = chapter.id());
        }
        if (slot == 0) put(22, new ItemStack(Items.BARRIER), "There are no quests", List.of(), null);
    }

    private void drawChapter(Chapter chapter) {
        int slot = 0;
        for (var quest : chapter.quests()) {
            if (slot == BACK) break;
            boolean unlocked = progress().unlocked(quest), complete = progress().complete(quest.id()), claimed = progress().claimed(quest.id());
            var lines = new ArrayList<Component>();
            if (claimed) lines.add(text("Done", ChatFormatting.GREEN));
            else if (complete) lines.add(text("Complete. Rewards are waiting.", ChatFormatting.GOLD));
            else if (unlocked) lines.add(gray("Open"));
            else quest.after().stream().filter(id -> !progress().complete(id))
                    .forEach(id -> lines.add(text("Needs " + Quests.book().quests().get(id).title(), ChatFormatting.RED)));
            var icon = claimed ? new ItemStack(Items.LIME_DYE) : unlocked ? icon(quest.icon()) : new ItemStack(Items.GRAY_DYE);
            put(slot++, icon, quest.title(), lines, () -> this.quest = quest.id());
        }
        if (Quests.book().chapters().size() > 1) put(BACK, new ItemStack(Items.ARROW), "All chapters", List.of(), () -> this.chapter = null);
    }

    private void drawQuest(Quest quest) {
        boolean active = progress().active(quest), complete = progress().complete(quest.id()), claimed = progress().claimed(quest.id());
        put(4, icon(quest.icon()), quest.title(), wrap(quest.text()), null);

        int slot = 9;
        boolean check = false, deliver = false;
        for (int task = 0; task < quest.tasks().size(); task++) {
            var goals = quest.tasks().get(task).goals();
            for (int goal = 0; goal < goals.size() && slot < 27; goal++) {
                int count = progress().count(quest, task, goal);
                boolean done = count >= goals.get(goal);
                var state = text(count + " of " + goals.get(goal), done ? ChatFormatting.GREEN : ChatFormatting.GRAY);
                var kind = quest.tasks().get(task);
                if (kind instanceof QuestBook.Collect collect) {
                    var item = collect.items().get(goal);
                    var icon = Quests.stack(item);
                    var name = item.item().startsWith("#") ? "Any of " + item.item().substring(item.item().indexOf(':') + 1).replace('_', ' ') : icon.getHoverName().getString();
                    icon.setCount(Math.min(item.count(), icon.getMaxStackSize()));
                    put(slot++, icon, name, List.of(state, gray(collect.consume() ? "The quest keeps these" : "You keep these")), null);
                    deliver |= collect.consume() && !done;
                } else if (kind instanceof QuestBook.Kill kill) {
                    put(slot++, new ItemStack(Items.IRON_SWORD), "Defeat " + kill.entity().substring(kill.entity().indexOf(':') + 1).replace('_', ' '), List.of(state), null);
                } else if (kind instanceof QuestBook.Visit visit) {
                    put(slot++, new ItemStack(Items.COMPASS), "Go to " + visit.x() + ", " + visit.y() + ", " + visit.z(), List.of(gray(visit.dimension()), state), null);
                } else {
                    put(slot++, new ItemStack(done ? Items.LIME_DYE : Items.PAPER), done ? "Read" : "Read this page", List.of(), null);
                    check |= !done;
                }
            }
        }

        slot = 27;
        for (var reward : quest.rewards()) {
            if (reward instanceof QuestBook.Items items) for (var item : items.items()) slot = reward(slot, item, gray("Reward"), null);
            if (reward instanceof QuestBook.Loot) put(slot++, new ItemStack(Items.CHEST), "Supplies", List.of(gray("Reward")), null);
            if (reward instanceof QuestBook.Experience experience) put(slot++, new ItemStack(Items.EXPERIENCE_BOTTLE), experience.points() + " experience", List.of(gray("Reward")), null);
        }
        if (quest.choice() != null) {
            slot = 36;
            for (int index = 0; index < quest.choice().items().size(); index++) {
                int choice = index;
                slot = reward(slot, quest.choice().items().get(index), complete && !claimed ? text("Click to take this one", ChatFormatting.GOLD) : gray("Choose one"),
                    complete && !claimed ? () -> Quests.claim(player, quest, choice) : null);
            }
        }

        put(BACK, new ItemStack(Items.ARROW), "Back", List.of(), () -> this.quest = null);
        if (active && (check || deliver)) {
            put(CONFIRM, new ItemStack(deliver ? Items.HOPPER : Items.WRITABLE_BOOK), deliver ? "Hand over" : "Mark as read", List.of(), () -> Quests.confirm(player, quest));
        }
        if (claimed) put(CLAIM, new ItemStack(Items.LIME_DYE), "Done", List.of(), null);
        else if (complete && quest.choice() == null) put(CLAIM, new ItemStack(Items.CHEST), "Take the rewards", List.of(), () -> Quests.claim(player, quest, -1));
        else if (complete) put(CLAIM, new ItemStack(Items.CHEST), "Choose a reward above", List.of(), null);
    }

    private int reward(int slot, Stack item, Component line, Runnable click) {
        if (slot >= BACK) return slot;
        var icon = Quests.stack(item);
        var name = icon.getHoverName().getString();
        icon.setCount(Math.min(item.count(), icon.getMaxStackSize()));
        put(slot, icon, item.count() > 1 ? item.count() + " × " + name : name, List.of(line), click);
        return slot + 1;
    }

    private QuestProgress progress() { return Quests.progress(player); }

    private static ItemStack icon(String id) { return Quests.stack(new Stack(id, 1, null)); }
    private static Component text(String text, ChatFormatting color) { return Component.literal(text).withStyle(Style.EMPTY.withItalic(false).withColor(color)); }
    private static Component gray(String text) { return text(text, ChatFormatting.GRAY); }

    private void put(int slot, ItemStack icon, String name, List<Component> lines, Runnable click) {
        icon.setHoverName(text(name, ChatFormatting.WHITE));
        var lore = new ListTag();
        lines.forEach(line -> lore.add(StringTag.valueOf(Component.Serializer.toJson(line))));
        icon.getOrCreateTagElement("display").put("Lore", lore);
        shown.setItem(slot, icon);
        if (click != null) buttons.put(slot, click);
    }

    private static List<Component> wrap(String text) {
        var lines = new ArrayList<Component>();
        var line = new StringBuilder();
        for (var word : text.split("\\s+")) {
            if (line.length() > 0 && line.length() + word.length() >= LINE) {
                lines.add(gray(line.toString()));
                line.setLength(0);
            }
            line.append(line.length() == 0 ? "" : " ").append(word);
        }
        lines.add(gray(line.toString()));
        return lines;
    }
}
