// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification.quests;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.serialization.JsonOps;
import forge.unification.quests.QuestBook.Quest;
import forge.unification.quests.QuestBook.Reward;
import forge.unification.quests.QuestBook.Stack;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import static org.junit.jupiter.api.Assertions.*;

final class QuestRulesTest {
    private static final QuestBook.Names NAMES = new QuestBook.Names() {
        @Override public boolean item(String id) { return !id.contains("missing"); }
        @Override public boolean nbt(String nbt) { return nbt.startsWith("{"); }
        @Override public boolean entity(String id) { return !id.contains("missing"); }
        @Override public boolean loot(String id) { return !id.contains("missing"); }
    };

    private static final class Bag extends HashMap<String, Integer> implements QuestProgress.Inventory {
        Bag with(String item, int count) { put(item, count); return this; }
        @Override public int count(Stack stack) { return getOrDefault(stack.item(), 0); }
        @Override public int take(Stack stack, int count) {
            int taken = Math.min(count, count(stack));
            put(stack.item(), count(stack) - taken);
            return taken;
        }
    }

    private static QuestBook read(String quests, List<String> problems) {
        JsonObject json = JsonParser.parseString("{title: 'T', icon: 'i', quests: [" + quests + "]}").getAsJsonObject();
        return QuestBook.read(Map.of("t", json), NAMES, problems::add);
    }
    private static String quest(String id, String after, String tasks, String rewards) {
        return "{id: '" + id + "', title: 'T', text: 'x', icon: 'i', after: [" + after + "], tasks: [" + tasks + "], rewards: [" + rewards + "]}";
    }
    private static Quest quest(String tasks, String rewards) {
        var problems = new ArrayList<String>();
        var book = read(quest("q", "", tasks, rewards), problems);
        assertEquals(List.of(), problems);
        return book.quests().get("t/q");
    }
    private static QuestProgress reload(QuestProgress progress) {
        var json = QuestProgress.CODEC.encodeStart(JsonOps.INSTANCE, progress).getOrThrow(false, e -> {});
        return QuestProgress.CODEC.parse(JsonOps.INSTANCE, json).getOrThrow(false, e -> {});
    }

    static Stream<Arguments> faults() {
        var check = "{type: 'check'}";
        return Stream.of(
            Arguments.of("no item missing", quest("a", "", "{type: 'collect', items: [{item: 'missing'}]}", "")),
            Arguments.of("bad item data", quest("a", "", "{type: 'collect', items: [{item: 'i', nbt: 'x'}]}", "")),
            Arguments.of("no entity missing", quest("a", "", "{type: 'kill', entity: 'missing', count: 1}", "")),
            Arguments.of("no loot table missing", quest("a", "", check, "{type: 'loot', table: 'missing'}")),
            Arguments.of("cannot be a tag", quest("a", "", check, "{type: 'items', items: [{item: '#t'}]}")),
            Arguments.of("more than one choice", quest("a", "", check, "{type: 'choice', items: [{item: 'i'}]}, {type: 'choice', items: [{item: 'i'}]}")),
            Arguments.of("count must be at least 1", quest("a", "", "{type: 'collect', items: [{item: 'i', count: 0}]}", "")),
            Arguments.of("unknown task type", quest("a", "", "{type: 'dance'}", "")),
            Arguments.of("unknown reward type", quest("a", "", check, "{type: 'fame'}")),
            Arguments.of("no tasks", quest("a", "", "", "")),
            Arguments.of("no quest t/b", quest("a", "'b'", check, "")),
            Arguments.of("two quests are called", quest("a", "", check, "") + "," + quest("a", "", check, "")),
            Arguments.of("wait for each other", quest("a", "'b'", check, "") + "," + quest("b", "'a'", check, "")));
    }

    @ParameterizedTest @MethodSource("faults")
    void leavesOutChaptersWithFaults(String problem, String quests) {
        var problems = new ArrayList<String>();
        assertTrue(read(quests, problems).quests().isEmpty());
        assertTrue(problems.stream().anyMatch(p -> p.contains(problem)), problems.toString());
    }

    @Test void waitsForEarlierQuests() {
        var problems = new ArrayList<String>();
        var book = read(quest("b", "'a'", "{type: 'check'}", "") + "," + quest("a", "", "{type: 'check'}", ""), problems);
        Quest a = book.quests().get("t/a"), b = book.quests().get("t/b");
        var progress = new QuestProgress();
        assertFalse(progress.check(b));
        assertTrue(progress.check(a));
        assertTrue(progress.check(b));
        assertFalse(progress.check(b), "already complete");
        assertTrue(progress.complete("t/b"));
    }

    @Test void remembersCarriedItemsOneByOneAndKeepsThem() {
        var quest = quest("{type: 'collect', items: [{item: 'a', count: 2}, {item: 'b'}]}", "");
        var progress = new QuestProgress();
        assertFalse(progress.carry(quest, new Bag().with("a", 1)), "not enough");
        assertTrue(progress.carry(quest, new Bag().with("a", 2)));
        assertFalse(progress.complete("t/q"));
        var bag = new Bag().with("b", 3);
        assertFalse(progress.deliver(quest, bag));
        progress = reload(progress);
        assertEquals(2, progress.count(quest, 0, 0));
        assertTrue(progress.carry(quest, bag));
        assertTrue(progress.complete("t/q"));
        assertEquals(3, bag.get("b"));
    }

    @Test void takesDeliveredItemsInPartsAndNeverTooMany() {
        var quest = quest("{type: 'collect', consume: true, items: [{item: 'a', count: 5}]}", "");
        var progress = new QuestProgress();
        assertFalse(progress.carry(quest, new Bag().with("a", 9)), "only handing over counts");
        assertTrue(progress.deliver(quest, new Bag().with("a", 3)));
        progress = reload(progress);
        var bag = new Bag().with("a", 9);
        assertTrue(progress.deliver(quest, bag));
        assertEquals(7, bag.get("a"));
        assertTrue(progress.complete("t/q"));
        assertFalse(progress.deliver(quest, bag));
        assertEquals(7, bag.get("a"));
    }

    @Test void countsKillsAndVisits() {
        var quest = quest("{type: 'kill', entity: 'cow', count: 2}, {type: 'visit', dimension: 'd', x: 0, y: 0, z: 0, range: 5}", "");
        var progress = new QuestProgress();
        assertFalse(progress.kill(quest, "pig"));
        assertTrue(progress.kill(quest, "cow"));
        assertFalse(progress.visit(quest, "other", 0, 0, 0));
        assertFalse(progress.visit(quest, "d", 4, 4, 0));
        assertTrue(progress.visit(quest, "d", 3, 4, 0));
        assertFalse(progress.complete("t/q"));
        assertTrue(progress.kill(quest, "cow"));
        assertTrue(progress.complete("t/q"));
    }

    @Test void claimsOnce() {
        var quest = quest("{type: 'check'}", "{type: 'items', items: [{item: 'a'}]}, {type: 'choice', items: [{item: 'b'}, {item: 'c'}]}");
        var progress = new QuestProgress();
        var given = new ArrayList<List<Reward>>();
        assertFalse(progress.claim(quest, 1, given::add), "not complete");
        progress.check(quest);
        assertFalse(progress.claim(quest, -1, given::add), "no choice");
        assertFalse(progress.claim(quest, 2, given::add), "no such choice");
        assertFalse(progress.claim(quest, 1, rewards -> false), "no room");
        assertThrows(IllegalStateException.class, () -> progress.claim(quest, 1, rewards -> { throw new IllegalStateException(); }));
        assertEquals(List.of(), given);
        assertTrue(progress.claim(quest, 1, rewards -> {
            assertFalse(progress.claim(quest, 1, given::add), "a reward cannot claim again");
            return given.add(rewards);
        }));
        assertFalse(progress.claim(quest, 0, given::add));
        assertFalse(reload(progress).claim(quest, 0, given::add));
        assertEquals(List.of(List.of(new QuestBook.Items(List.of(new Stack("a", 1, null))), new QuestBook.Items(List.of(new Stack("c", 1, null))))), given);
    }
}
