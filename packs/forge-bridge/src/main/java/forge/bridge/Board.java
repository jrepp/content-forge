// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/** What Content Forge wants players to know. Read carefully, as it comes from outside. */
public record Board(String motd, List<Focus> focus, List<Work> working, List<Change> changes) {
    public record Focus(String title, String text, Instant until, List<String> subjects) {
        boolean covers(Hunt.Subject subject) {
            return subjects.stream().anyMatch(s -> s.equals(subject.id()) || s.endsWith(":*") && !subject.namespace().isEmpty() && s.equals(subject.namespace() + ":*"));
        }
    }
    public record Work(String title, String subject, String by) {}
    public record Change(String title, String subject, String version, String date, int reports) {}

    static final Board EMPTY = new Board("", List.of(), List.of(), List.of());

    static Board read(JsonObject json) {
        return new Board(text(json, "motd", 120),
            list(json, "focus", 6, o -> {
                Instant until;
                try {
                    until = Instant.parse(text(o, "until", 40));
                } catch (DateTimeParseException e) {
                    until = Instant.MAX;
                }
                var subjects = new ArrayList<String>();
                if (o.get("subjects") instanceof JsonArray array) for (var s : array) if (s.isJsonPrimitive() && subjects.size() < 64) subjects.add(Hunt.clean(s.getAsString(), 128));
                return new Focus(text(o, "title", 60), text(o, "text", 200), until, List.copyOf(subjects));
            }),
            list(json, "working", 8, o -> new Work(text(o, "title", 60), text(o, "subject", 128), text(o, "by", 10))),
            list(json, "changes", 16, o -> new Change(text(o, "title", 60), text(o, "subject", 128), text(o, "version", 40), text(o, "date", 10), number(o, "reports"))));
    }

    List<Focus> focus(Instant now) { return focus.stream().filter(f -> f.until().isAfter(now)).toList(); }
    boolean inFocus(Hunt.Subject subject, Instant now) { return focus(now).stream().anyMatch(f -> f.covers(subject)); }

    private static <T> List<T> list(JsonObject json, String name, int limit, Function<JsonObject, T> read) {
        var out = new ArrayList<T>();
        if (json.get(name) instanceof JsonArray array) {
            for (var element : array) {
                if (out.size() == limit) break;
                if (element instanceof JsonObject object && !text(object, "title", 60).isEmpty()) out.add(read.apply(object));
            }
        }
        return List.copyOf(out);
    }
    static String text(JsonObject json, String name, int length) {
        JsonElement value = json.get(name);
        return value != null && value.isJsonPrimitive() ? Hunt.clean(value.getAsString(), length) : "";
    }
    static int number(JsonObject json, String name) {
        try {
            return json.has(name) ? Math.max(0, json.get(name).getAsInt()) : 0;
        } catch (RuntimeException e) {
            return 0;
        }
    }
}
