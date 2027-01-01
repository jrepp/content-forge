// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import static org.junit.jupiter.api.Assertions.*;

import com.mojang.serialization.JsonOps;
import forge.bridge.Hunt.Kind;
import forge.bridge.Hunt.Place;
import forge.bridge.Hunt.Subject;
import forge.bridge.Hunt.Update;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class HuntTest {
    private static final Subject SMELTER = new Subject("block", "forge_machinery:alloy_smelter", Map.of("lit", "true"));
    private static final Place HERE = new Place("minecraft:overworld", 1, 2, 3, 90, 10);
    private static final long NOW = 10_000_000;

    private final Hunt hunt = Hunt.create(new byte[32]);
    private Hunt.Report add(String player, boolean focus) {
        hunt.hunter(player, "Name of " + player);
        return hunt.add(player, Kind.VISUAL, SMELTER, HERE, "", focus, false, NOW);
    }

    @ParameterizedTest @CsvSource({
        "confirmed, 1, 0", "accepted, 5, 1", "fixed, 15, 2", "declined, 0, 0", "open, 0, 0", "something_new, 0, 0"
    })
    void paysForWhatCameOfAReport(String status, int points, int prizes) {
        var plain = add("a", false);
        var focused = add("b", true);
        for (var report : List.of(plain, focused)) hunt.update(new Update(report.id, status, "", 1));
        assertEquals(points, hunt.hunter("a", "a").points);
        assertEquals(points * 2, hunt.hunter("b", "b").points);
        assertEquals(prizes, hunt.hunter("b", "b").prizes.size());
    }

    @Test void paysEachStepOnce() {
        var report = add("a", false);
        int version = 0;
        for (var status : List.of("confirmed", "accepted", "open", "accepted", "fixed", "accepted", "fixed")) hunt.update(new Update(report.id, status, "", ++version));
        assertEquals(16, hunt.hunter("a", "a").points);
        assertEquals(List.of("accepted/1", "fixed/1"), hunt.hunter("a", "a").prizes);
    }

    @Test void ignoresOldAndUnknownUpdates() {
        var report = add("a", false);
        assertEquals("a", hunt.update(new Update(report.id, "fixed", "Done", 5)).orElseThrow());
        assertTrue(hunt.update(new Update(report.id, "open", "", 4)).isEmpty());
        assertTrue(hunt.update(new Update("other", "fixed", "", 9)).isEmpty());
        assertEquals("fixed", report.status);
    }

    @Test void takesAReportOnceWhileItIsOpen() {
        var report = add("a", false);
        assertNotNull(hunt.refuses("a", Kind.VISUAL, new Subject("block", SMELTER.id(), Map.of()), NOW));
        assertNull(hunt.refuses("a", Kind.BEHAVIOR, SMELTER, NOW));
        assertNull(hunt.refuses("b", Kind.VISUAL, SMELTER, NOW));
        hunt.update(new Update(report.id, "fixed", "", 1));
        assertNull(hunt.refuses("a", Kind.VISUAL, SMELTER, NOW));
        assertNotNull(hunt.refuses("a", Kind.BEHAVIOR, Subject.NONE, NOW));
        assertNull(hunt.refuses("a", Kind.VISUAL, Subject.NONE, NOW));
    }

    @Test void limitsAnHour() {
        for (int i = 0; i < Hunt.AN_HOUR; i++) hunt.add("a", Kind.IDEA, Subject.NONE, HERE, "", false, false, NOW);
        assertNotNull(hunt.refuses("a", Kind.IDEA, Subject.NONE, NOW + 1));
        assertNull(hunt.refuses("a", Kind.IDEA, Subject.NONE, NOW + 3_600_000));
    }

    @Test void waitsForWordsAndForThePicture() {
        hunt.hunter("a", "a");
        var report = hunt.add("a", Kind.VISUAL, SMELTER, HERE, "", false, true, NOW);
        assertTrue(hunt.due(NOW).isEmpty());
        assertTrue(hunt.due(NOW + Hunt.DRAFT).isPresent());
        report.hold = NOW + 100;
        assertTrue(hunt.describe(report, "purple", NOW));
        assertTrue(hunt.due(NOW).isEmpty());
        report.hold = 0;
        assertSame(report, hunt.due(NOW).orElseThrow());
        report.sending = true;
        assertFalse(hunt.describe(report, "late", NOW));
        assertEquals("purple", report.text);
    }

    @Test void aRefusedReportIsNotSentAgain() {
        var report = add("a", false);
        hunt.refused(report);
        assertTrue(hunt.due(NOW).isEmpty());
        assertEquals(0, hunt.waiting());
        assertNull(hunt.refuses("a", Kind.VISUAL, SMELTER, NOW));
    }

    @Test void survivesSaving() {
        var report = add("a", true);
        hunt.update(new Update(report.id, "accepted", "Thanks", 3));
        hunt.cursor = "17";
        var json = Hunt.CODEC.encodeStart(JsonOps.INSTANCE, hunt).getOrThrow(false, error -> {});
        var again = Hunt.CODEC.parse(JsonOps.INSTANCE, json).getOrThrow(false, error -> {});
        assertEquals(json, Hunt.CODEC.encodeStart(JsonOps.INSTANCE, again).getOrThrow(false, error -> {}));
        assertEquals("17", again.cursor);
        again.update(new Update(report.id, "fixed", "", 4));
        assertEquals(30, again.hunter("a", "a").points);
        assertEquals(hunt.reporter("a"), again.reporter("a"));
    }

    @Test void codesHidePlayers() {
        assertTrue(hunt.reporter("a").matches("[A-Za-z0-9_-]{22}"));
        assertNotEquals(hunt.reporter("a"), hunt.reporter("b"));
        assertNotEquals(hunt.reporter("a"), Hunt.create(new byte[] {1}).reporter("a"));
    }

    @Test void cleansText() {
        Map.of("a  b", "a b", "\u00a7cred", "red", "one\ntwo", "one two", "a\u202eb", "a b", " x ", "x", "", "")
            .forEach((text, clean) -> assertEquals(clean, Hunt.clean(text, 50)));
    }
    @Test void neverCutsACharacterInHalf() {
        assertEquals("a", Hunt.clean("a\ud83d\ude00", 2));
        assertEquals("a\ud83d\ude00", Hunt.clean("a\ud83d\ude00", 3));
    }
}
