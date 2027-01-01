// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.mojang.serialization.Codec;
import com.mojang.serialization.codecs.RecordCodecBuilder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** All reports of this server and what their hunters earned. Every rule is here, free of Minecraft and of the network. */
public final class Hunt {
    public static final int TEXT = 500, AN_HOUR = 10, NEWS = 20;
    /** Time to add words to a report that was made with the menu. */
    public static final long DRAFT = 30_000;
    private static final long HOUR = 3_600_000;
    private static final int CONFIRMED = 1, ACCEPTED = 5, FIXED = 10;

    public enum Kind {
        VISUAL("Looks wrong"), BEHAVIOR("Does not work"), MISSING("Something is missing"), TEXT("Wrong text"), IDEA("An idea");

        final String title;
        Kind(String title) { this.title = title; }
        String id() { return name().toLowerCase(java.util.Locale.ROOT); }
        static Optional<Kind> of(String id) {
            for (var kind : values()) if (kind.id().equals(id)) return Optional.of(kind);
            return Optional.empty();
        }
        static final Codec<Kind> CODEC = Codec.STRING.xmap(id -> of(id).orElse(IDEA), Kind::id);
    }

    /** What a report is about. Never has saved data of the block or item. */
    public record Subject(String type, String id, Map<String, String> state) {
        static final Subject NONE = new Subject("none", "", Map.of());
        static final Codec<Subject> CODEC = RecordCodecBuilder.create(i -> i.group(
            Codec.STRING.fieldOf("type").forGetter(Subject::type),
            Codec.STRING.fieldOf("id").forGetter(Subject::id),
            Codec.unboundedMap(Codec.STRING, Codec.STRING).optionalFieldOf("state", Map.of()).forGetter(Subject::state)
        ).apply(i, Subject::new));

        boolean same(Subject other) { return type.equals(other.type) && id.equals(other.id); }
        String namespace() { return id.contains(":") ? id.substring(0, id.indexOf(':')) : ""; }
    }

    /** Where it was. Stays on this server. */
    public record Place(String dimension, double x, double y, double z, float yaw, float pitch) {
        static final Codec<Place> CODEC = RecordCodecBuilder.create(i -> i.group(
            Codec.STRING.fieldOf("dimension").forGetter(Place::dimension),
            Codec.DOUBLE.fieldOf("x").forGetter(Place::x), Codec.DOUBLE.fieldOf("y").forGetter(Place::y), Codec.DOUBLE.fieldOf("z").forGetter(Place::z),
            Codec.FLOAT.optionalFieldOf("yaw", 0f).forGetter(Place::yaw), Codec.FLOAT.optionalFieldOf("pitch", 0f).forGetter(Place::pitch)
        ).apply(i, Place::new));
    }

    public static final class Report {
        static final Codec<Report> CODEC = RecordCodecBuilder.create(i -> i.group(
            Codec.INT.fieldOf("number").forGetter(r -> r.number),
            Codec.STRING.fieldOf("id").forGetter(r -> r.id),
            Codec.STRING.fieldOf("player").forGetter(r -> r.player),
            Kind.CODEC.fieldOf("kind").forGetter(r -> r.kind),
            Subject.CODEC.fieldOf("subject").forGetter(r -> r.subject),
            Place.CODEC.fieldOf("place").forGetter(r -> r.place),
            Codec.STRING.optionalFieldOf("text", "").forGetter(r -> r.text),
            Codec.LONG.fieldOf("created").forGetter(r -> r.created),
            Codec.LONG.optionalFieldOf("due", 0L).forGetter(r -> r.due),
            Codec.BOOL.optionalFieldOf("sent", false).forGetter(r -> r.sent),
            Codec.BOOL.optionalFieldOf("focus", false).forGetter(r -> r.focus),
            Codec.STRING.optionalFieldOf("status", "open").forGetter(r -> r.status),
            Codec.STRING.optionalFieldOf("note", "").forGetter(r -> r.note),
            Codec.LONG.optionalFieldOf("version", -1L).forGetter(r -> r.version),
            Codec.STRING.listOf().optionalFieldOf("paid", List.of()).forGetter(r -> r.paid)
        ).apply(i, Report::new));

        final int number;
        final String id, player;
        final Kind kind;
        final Subject subject;
        final Place place;
        final long created;
        final boolean focus;
        String text, status, note;
        long due, version;
        boolean sent;
        /** On its way right now, so it cannot change any more. Not saved. */
        boolean sending;
        /** Waits until then for a picture. Not saved. */
        long hold;
        final List<String> paid;

        Report(int number, String id, String player, Kind kind, Subject subject, Place place, String text, long created, long due, boolean sent,
               boolean focus, String status, String note, long version, List<String> paid) {
            this.number = number;
            this.id = id;
            this.player = player;
            this.kind = kind;
            this.subject = subject;
            this.place = place;
            this.text = text;
            this.created = created;
            this.due = due;
            this.sent = sent;
            this.focus = focus;
            this.status = status;
            this.note = note;
            this.version = version;
            this.paid = new ArrayList<>(paid);
        }

        boolean settled() { return status.equals("fixed") || status.equals("declined") || status.equals("refused"); }
    }

    public static final class Hunter {
        static final Codec<Hunter> CODEC = RecordCodecBuilder.create(i -> i.group(
            Codec.STRING.fieldOf("name").forGetter(h -> h.name),
            Codec.INT.optionalFieldOf("points", 0).forGetter(h -> h.points),
            Codec.STRING.listOf().optionalFieldOf("prizes", List.of()).forGetter(h -> h.prizes),
            Codec.STRING.listOf().optionalFieldOf("news", List.of()).forGetter(h -> h.news)
        ).apply(i, Hunter::new));

        String name;
        int points;
        /** Loot tables to give, each with the number of its report, and lines to show when the player is there. */
        final List<String> prizes, news;

        Hunter(String name, int points, List<String> prizes, List<String> news) {
            this.name = name;
            this.points = points;
            this.prizes = new ArrayList<>(prizes);
            this.news = new ArrayList<>(news);
        }
    }

    /** What the server learned about a report. */
    public record Update(String id, String status, String note, long version) {}

    static final Codec<Hunt> CODEC = RecordCodecBuilder.create(i -> i.group(
        Codec.STRING.fieldOf("secret").forGetter(h -> h.secret),
        Codec.INT.fieldOf("next").forGetter(h -> h.next),
        Codec.STRING.optionalFieldOf("cursor", "").forGetter(h -> h.cursor),
        Report.CODEC.listOf().fieldOf("reports").forGetter(h -> h.reports),
        Codec.unboundedMap(Codec.STRING, Hunter.CODEC).fieldOf("hunters").forGetter(h -> h.hunters)
    ).apply(i, Hunt::new));

    private final String secret;
    private int next;
    String cursor;
    private final List<Report> reports;
    private final Map<String, Hunter> hunters;

    private Hunt(String secret, int next, String cursor, List<Report> reports, Map<String, Hunter> hunters) {
        this.secret = secret;
        this.next = next;
        this.cursor = cursor;
        this.reports = new ArrayList<>(reports);
        this.hunters = new HashMap<>(hunters);
    }

    /** @param secret makes the codes of this server's players, and has to be random */
    static Hunt create(byte[] secret) { return new Hunt(Base64.getEncoder().encodeToString(secret), 1, "", List.of(), Map.of()); }

    /** The same for each report of a player, and useless to anyone without the secret. */
    String reporter(String player) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(Base64.getDecoder().decode(secret), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(player.getBytes(StandardCharsets.UTF_8))).substring(0, 22);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    Hunter hunter(String player, String name) {
        var hunter = hunters.computeIfAbsent(player, key -> new Hunter(name, 0, List.of(), List.of()));
        hunter.name = name;
        return hunter;
    }

    /** Why the player cannot report this now, or null. */
    String refuses(String player, Kind kind, Subject subject, long now) {
        if (subject.type().equals("none") && kind != Kind.IDEA && kind != Kind.VISUAL) return "Look at something, or hold it.";
        for (var report : reports) {
            if (!report.player.equals(player)) continue;
            if (!report.settled() && report.kind == kind && kind != Kind.IDEA && !subject.type().equals("none") && report.subject.same(subject)) return "You already reported that as number " + report.number + ".";
        }
        if (reports.stream().filter(r -> r.player.equals(player) && now - r.created < HOUR).count() >= AN_HOUR) return "That was a lot for one hour. Try again later.";
        return null;
    }

    Report add(String player, Kind kind, Subject subject, Place place, String text, boolean focus, boolean draft, long now) {
        var report = new Report(next++, UUID.randomUUID().toString(), player, kind, subject, place, clean(text, TEXT), now, draft ? now + DRAFT : now, false, focus, "open", "", -1, List.of());
        reports.add(report);
        return report;
    }

    /** Adds words as long as the report is here. */
    boolean describe(Report report, String text, long now) {
        if (report.sent || report.sending) return false;
        report.text = clean(text, TEXT);
        report.due = now;
        return true;
    }

    Optional<Report> due(long now) { return reports.stream().filter(r -> !r.sent && r.due <= now && r.hold <= now && !r.settled()).findFirst(); }
    boolean waits(String id) { return reports.stream().anyMatch(r -> r.id.equals(id) && !r.sent && !r.settled()); }
    long waiting() { return reports.stream().filter(r -> !r.sent && !r.settled()).count(); }
    Optional<Report> report(int number) { return reports.stream().filter(r -> r.number == number).findFirst(); }
    /** The newest first. */
    List<Report> reports(String player) { return reports.stream().filter(r -> r.player.equals(player)).sorted(Comparator.comparingInt((Report r) -> -r.number)).toList(); }
    List<Hunter> best(int count) {
        return hunters.values().stream().filter(h -> h.points > 0).sorted(Comparator.comparingInt((Hunter h) -> -h.points).thenComparing(h -> h.name)).limit(count).toList();
    }

    /** Content Forge will not take it, so it is not sent again. */
    void refused(Report report) {
        report.sent = true;
        report.status = "refused";
        tell(hunters.get(report.player), "Report " + report.number + " could not be delivered.");
    }

    private static void tell(Hunter hunter, String line) {
        hunter.news.add(line);
        while (hunter.news.size() > NEWS) hunter.news.remove(0);
    }

    /** Takes a new status and pays for it once. Returns the player to tell, if there is news. */
    Optional<String> update(Update update) {
        var report = reports.stream().filter(r -> r.id.equals(update.id())).findFirst().orElse(null);
        if (report == null || update.version() <= report.version) return Optional.empty();
        report.sent = true;
        report.version = update.version();
        var note = clean(update.note(), 200);
        if (update.status().equals(report.status) && note.equals(report.note)) return Optional.empty();
        int points = switch (update.status()) {
            case "confirmed" -> pay(report, "confirmed", CONFIRMED);
            case "accepted" -> pay(report, "accepted", ACCEPTED);
            case "fixed" -> pay(report, "accepted", ACCEPTED) + pay(report, "fixed", FIXED);
            case "open", "declined" -> 0;
            default -> -1; // from a newer contract
        };
        if (points < 0) return Optional.empty();
        report.status = update.status();
        report.note = note;
        var hunter = hunters.get(report.player);
        if (hunter == null || update.status().equals("open")) return Optional.empty();
        tell(hunter, "Report " + report.number + " is " + report.status + (points > 0 ? ": +" + points + (points == 1 ? " point" : " points") : "") + (note.isEmpty() ? "" : ". " + note));
        return Optional.of(report.player);
    }

    private int pay(Report report, String what, int points) {
        var hunter = hunters.get(report.player);
        if (hunter == null || report.paid.contains(what)) return 0;
        report.paid.add(what);
        int earned = report.focus ? points * 2 : points;
        hunter.points += earned;
        if (!what.equals("confirmed")) hunter.prizes.add(what + "/" + report.number);
        return earned;
    }

    static String rank(int points) {
        return points >= 150 ? "Legend" : points >= 75 ? "Master Hunter" : points >= 30 ? "Bug Hunter" : points >= 10 ? "Bug Catcher" : points >= 1 ? "Bug Spotter" : "Newcomer";
    }

    /** Plain text of one line: no colors, control characters or invisible marks. */
    static String clean(String text, int length) {
        var plain = text.replaceAll("\u00a7.?", "").replaceAll("[\\p{Cntrl}\\p{Cf}\\s]+", " ").strip();
        if (plain.length() <= length) return plain;
        return plain.substring(0, Character.isHighSurrogate(plain.charAt(length - 1)) ? length - 1 : length);
    }
}
