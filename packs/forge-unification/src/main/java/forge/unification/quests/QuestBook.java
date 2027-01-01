// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification.quests;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/** What the quests are. Knows nothing of players, Minecraft or a mod loader. docs/quests.md describes the file format. */
public record QuestBook(List<Chapter> chapters, Map<String, Quest> quests) {
    public record Chapter(String id, String title, String icon, List<Quest> quests) {}

    /** {@code id} is {@code chapter/quest}, and {@code after} lists the IDs that must be complete first. */
    public record Quest(String id, String title, String text, String icon, Set<String> after, List<Task> tasks, List<Reward> rewards) {
        public Choice choice() {
            for (var reward : rewards) if (reward instanceof Choice choice) return choice;
            return null;
        }
    }

    /** An item ID, or a tag that starts with #. {@code nbt} is null or the part of the item data that must match. */
    public record Stack(String item, int count, String nbt) {}

    public sealed interface Task permits Collect, Check, Kill, Visit {
        /** What each counter of this task has to reach. */
        default List<Integer> goals() { return List.of(1); }
    }
    public record Collect(List<Stack> items, boolean consume) implements Task {
        @Override public List<Integer> goals() { return items.stream().map(Stack::count).toList(); }
    }
    public record Check() implements Task {}
    public record Kill(String entity, int count) implements Task {
        @Override public List<Integer> goals() { return List.of(count); }
    }
    public record Visit(String dimension, int x, int y, int z, int range) implements Task {}

    public sealed interface Reward permits Items, Choice, Loot, Experience, Command {}
    public record Items(List<Stack> items) implements Reward {}
    public record Choice(List<Stack> items) implements Reward {}
    public record Loot(String table) implements Reward {}
    public record Experience(int points) implements Reward {}
    public record Command(String command) implements Reward {}

    /** Says which IDs the running game has. */
    public interface Names {
        boolean item(String idOrTag);
        boolean nbt(String nbt);
        boolean entity(String id);
        boolean loot(String id);
    }

    /** Reads chapters by ID. A chapter with any problem is left out, and every problem is reported. */
    public static QuestBook read(Map<String, JsonObject> files, Names names, Consumer<String> problems) {
        var chapters = new ArrayList<Chapter>();
        var quests = new LinkedHashMap<String, Quest>();
        files.forEach((id, json) -> {
            var found = new ArrayList<String>();
            Chapter chapter = null;
            try {
                chapter = chapter(id, json);
                check(chapter, names, found);
            } catch (RuntimeException e) {
                found.add(String.valueOf(e.getMessage()));
            }
            found.forEach(problem -> problems.accept(id + ": " + problem));
            if (!found.isEmpty()) return;
            chapters.add(chapter);
            chapter.quests().forEach(quest -> quests.put(quest.id(), quest));
        });
        return new QuestBook(List.copyOf(chapters), quests);
    }

    private static Chapter chapter(String id, JsonObject json) {
        var quests = new ArrayList<Quest>();
        for (var element : json.getAsJsonArray("quests")) quests.add(quest(id, element.getAsJsonObject()));
        return new Chapter(id, text(json, "title"), text(json, "icon"), List.copyOf(quests));
    }

    private static Quest quest(String chapter, JsonObject json) {
        var after = new java.util.LinkedHashSet<String>();
        for (var element : list(json, "after")) after.add(chapter + "/" + element.getAsString());
        var tasks = new ArrayList<Task>();
        for (var element : list(json, "tasks")) tasks.add(task(element.getAsJsonObject()));
        var rewards = new ArrayList<Reward>();
        for (var element : list(json, "rewards")) rewards.add(reward(element.getAsJsonObject()));
        return new Quest(chapter + "/" + text(json, "id"), text(json, "title"), text(json, "text"), text(json, "icon"),
            java.util.Collections.unmodifiableSet(after), List.copyOf(tasks), List.copyOf(rewards));
    }

    private static Task task(JsonObject json) {
        var type = text(json, "type");
        return switch (type) {
            case "collect" -> new Collect(stacks(json), json.has("consume") && json.get("consume").getAsBoolean());
            case "check" -> new Check();
            case "kill" -> new Kill(text(json, "entity"), number(json, "count"));
            case "visit" -> new Visit(text(json, "dimension"), json.get("x").getAsInt(), json.get("y").getAsInt(), json.get("z").getAsInt(), number(json, "range"));
            default -> throw new IllegalArgumentException("unknown task type " + type);
        };
    }

    private static Reward reward(JsonObject json) {
        var type = text(json, "type");
        return switch (type) {
            case "items" -> new Items(stacks(json));
            case "choice" -> new Choice(stacks(json));
            case "loot" -> new Loot(text(json, "table"));
            case "experience" -> new Experience(number(json, "points"));
            case "command" -> new Command(text(json, "command"));
            default -> throw new IllegalArgumentException("unknown reward type " + type);
        };
    }

    private static List<Stack> stacks(JsonObject json) {
        var stacks = new ArrayList<Stack>();
        for (var element : list(json, "items")) {
            var item = element.getAsJsonObject();
            stacks.add(new Stack(text(item, "item"), item.has("count") ? number(item, "count") : 1, item.has("nbt") ? text(item, "nbt") : null));
        }
        if (stacks.isEmpty()) throw new IllegalArgumentException("a list of items is empty");
        return List.copyOf(stacks);
    }

    private static JsonArray list(JsonObject json, String key) {
        return json.has(key) ? json.getAsJsonArray(key) : new JsonArray();
    }
    private static String text(JsonObject json, String key) {
        if (!json.has(key) || json.get(key).getAsString().isBlank()) throw new IllegalArgumentException(key + " is missing in " + json);
        return json.get(key).getAsString();
    }
    private static int number(JsonObject json, String key) {
        int value = json.has(key) ? json.get(key).getAsInt() : 0;
        if (value < 1) throw new IllegalArgumentException(key + " must be at least 1 in " + json);
        return value;
    }

    private static void check(Chapter chapter, Names names, List<String> problems) {
        var ids = new HashSet<String>();
        if (!names.item(chapter.icon())) problems.add("no item " + chapter.icon());
        for (var quest : chapter.quests()) {
            if (!ids.add(quest.id())) problems.add("two quests are called " + quest.id());
        }
        for (var quest : chapter.quests()) {
            Consumer<String> problem = text -> problems.add(quest.id() + ": " + text);
            if (!names.item(quest.icon()) || quest.icon().startsWith("#")) problem.accept("no item " + quest.icon());
            for (var id : quest.after()) if (!ids.contains(id)) problem.accept("no quest " + id);
            if (quest.tasks().isEmpty()) problem.accept("no tasks");
            for (var task : quest.tasks()) {
                if (task instanceof Collect collect) check(collect.items(), true, names, problem);
                if (task instanceof Kill kill && !names.entity(kill.entity())) problem.accept("no entity " + kill.entity());
            }
            int choices = 0;
            for (var reward : quest.rewards()) {
                if (reward instanceof Items items) check(items.items(), false, names, problem);
                if (reward instanceof Choice choice) { check(choice.items(), false, names, problem); choices++; }
                if (reward instanceof Loot loot && !names.loot(loot.table())) problem.accept("no loot table " + loot.table());
            }
            if (choices > 1) problem.accept("more than one choice");
        }
        if (problems.isEmpty()) checkOrder(chapter.quests(), problems);
    }

    private static void check(Collection<Stack> stacks, boolean tags, Names names, Consumer<String> problem) {
        for (var stack : stacks) {
            if (!names.item(stack.item())) problem.accept("no item " + stack.item());
            else if (!tags && stack.item().startsWith("#")) problem.accept("a reward cannot be a tag: " + stack.item());
            if (stack.nbt() != null && !names.nbt(stack.nbt())) problem.accept("bad item data " + stack.nbt());
        }
    }

    /** Takes away quests whose requirements are met until none is left. What remains waits for itself. */
    private static void checkOrder(List<Quest> quests, List<String> problems) {
        var open = new ArrayList<>(quests);
        var done = new HashSet<String>();
        while (open.removeIf(quest -> done.containsAll(quest.after()) && done.add(quest.id()))) { }
        if (!open.isEmpty()) problems.add("quests wait for each other: " + open.stream().map(Quest::id).toList());
    }
}
