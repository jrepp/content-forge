// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification.quests;

import com.mojang.serialization.Codec;
import com.mojang.serialization.codecs.RecordCodecBuilder;
import forge.unification.quests.QuestBook.Quest;
import forge.unification.quests.QuestBook.Reward;
import forge.unification.quests.QuestBook.Stack;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** What one player has done. Every rule about progress and claims is here, free of Minecraft and mod loader calls. */
public final class QuestProgress {
    /** The items that a player carries. */
    public interface Inventory {
        int count(Stack stack);
        /** Removes up to {@code count} items and returns how many it removed. */
        int take(Stack stack, int count);
    }

    private static final class Entry {
        static final Codec<Entry> CODEC = RecordCodecBuilder.create(i -> i.group(
            Codec.INT.listOf().listOf().optionalFieldOf("tasks", List.of()).forGetter(e -> e.tasks),
            Codec.BOOL.optionalFieldOf("complete", false).forGetter(e -> e.complete),
            Codec.BOOL.optionalFieldOf("claimed", false).forGetter(e -> e.claimed)
        ).apply(i, Entry::new));

        final List<List<Integer>> tasks = new ArrayList<>();
        boolean complete, claimed;

        Entry(List<List<Integer>> tasks, boolean complete, boolean claimed) {
            tasks.forEach(task -> this.tasks.add(new ArrayList<>(task)));
            this.complete = complete;
            this.claimed = claimed;
        }
    }

    /** Keeps entries of quests that are not in the book, so that they survive while a chapter is missing. */
    public static final Codec<QuestProgress> CODEC = Codec.unboundedMap(Codec.STRING, Entry.CODEC)
        .xmap(QuestProgress::new, progress -> progress.entries);

    private final Map<String, Entry> entries;

    public QuestProgress() { this(Map.of()); }
    private QuestProgress(Map<String, Entry> entries) { this.entries = new HashMap<>(entries); }

    public boolean complete(String quest) { return entries.containsKey(quest) && entries.get(quest).complete; }
    public boolean claimed(String quest) { return entries.containsKey(quest) && entries.get(quest).claimed; }
    public boolean unlocked(Quest quest) { return quest.after().stream().allMatch(this::complete); }
    public boolean active(Quest quest) { return !complete(quest.id()) && unlocked(quest); }

    /** How far a counter of a task is. */
    public int count(Quest quest, int task, int goal) {
        if (complete(quest.id())) return quest.tasks().get(task).goals().get(goal);
        var entry = entries.get(quest.id());
        if (entry == null || task >= entry.tasks.size() || goal >= entry.tasks.get(task).size()) return 0;
        return Math.min(entry.tasks.get(task).get(goal), quest.tasks().get(task).goals().get(goal));
    }

    /** Notes items that the player carries. Each one counts once the player has had enough of it at one time. */
    public boolean carry(Quest quest, Inventory inventory) {
        return advance(quest, (task, goal) -> task instanceof QuestBook.Collect collect && !collect.consume()
            && inventory.count(collect.items().get(goal)) >= collect.items().get(goal).count() ? Integer.MAX_VALUE : 0);
    }

    /** Hands over items for the tasks that keep them. */
    public boolean deliver(Quest quest, Inventory inventory) {
        return advance(quest, new Step() {
            @Override public int by(QuestBook.Task task, int goal) { return 0; }
            @Override public int by(QuestBook.Task task, int goal, int left) {
                return task instanceof QuestBook.Collect collect && collect.consume() ? inventory.take(collect.items().get(goal), left) : 0;
            }
        });
    }

    public boolean check(Quest quest) {
        return advance(quest, (task, goal) -> task instanceof QuestBook.Check ? 1 : 0);
    }

    public boolean kill(Quest quest, String entity) {
        return advance(quest, (task, goal) -> task instanceof QuestBook.Kill kill && kill.entity().equals(entity) ? 1 : 0);
    }

    public boolean visit(Quest quest, String dimension, double x, double y, double z) {
        return advance(quest, (task, goal) -> task instanceof QuestBook.Visit visit && visit.dimension().equals(dimension)
            && Math.pow(visit.x() - x, 2) + Math.pow(visit.y() - y, 2) + Math.pow(visit.z() - z, 2) <= (double) visit.range() * visit.range() ? 1 : 0);
    }

    /**
     * Gives the rewards of a complete quest once. {@code choice} is the index in the choice reward, if there is one.
     * {@code give} receives the rewards without the choice and returns false if it gave nothing, which keeps the claim open.
     */
    public boolean claim(Quest quest, int choice, Predicate<List<Reward>> give) {
        if (!complete(quest.id()) || claimed(quest.id())) return false;
        var options = quest.choice();
        if (options != null && (choice < 0 || choice >= options.items().size())) return false;
        var rewards = quest.rewards().stream()
            .map(reward -> reward == options ? new QuestBook.Items(List.of(options.items().get(choice))) : reward).toList();
        var entry = entries.get(quest.id());
        entry.claimed = true; // first, so that nothing a reward triggers can claim again
        boolean given = false;
        try {
            given = give.test(rewards);
        } finally {
            entry.claimed = given;
        }
        return given;
    }

    private interface Step {
        int by(QuestBook.Task task, int goal);
        default int by(QuestBook.Task task, int goal, int left) { return by(task, goal); }
    }

    /** Moves every open counter of an active quest. Returns whether anything changed. */
    private boolean advance(Quest quest, Step step) {
        if (!active(quest)) return false;
        boolean changed = false, complete = true;
        for (int task = 0; task < quest.tasks().size(); task++) {
            var goals = quest.tasks().get(task).goals();
            for (int goal = 0; goal < goals.size(); goal++) {
                int left = goals.get(goal) - count(quest, task, goal);
                if (left <= 0) continue;
                int by = Math.min(left, step.by(quest.tasks().get(task), goal, left));
                if (by > 0) {
                    changed = true;
                    set(quest.id(), task, goal, goals.get(goal) - left + by);
                }
                if (by < left) complete = false;
            }
        }
        if (changed && complete) entries.get(quest.id()).complete = true;
        return changed;
    }

    private void set(String quest, int task, int goal, int value) {
        var tasks = entries.computeIfAbsent(quest, id -> new Entry(List.of(), false, false)).tasks;
        while (tasks.size() <= task) tasks.add(new ArrayList<>());
        while (tasks.get(task).size() <= goal) tasks.get(task).add(0);
        tasks.get(task).set(goal, value);
    }
}
