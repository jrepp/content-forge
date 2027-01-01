// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** The requests of docs/game-contract.md. They block, so never call them on the server's thread. */
final class Link {
    static final int CONTRACT = 1;
    private static final int ANSWER = 1 << 20;
    static final int FILE = 64 << 20;

    /** Content Forge would not take a report, and will not take it later either. */
    static final class Refused extends IOException {
        Refused(String message) { super(message); }
    }
    record Updates(String cursor, List<Hunt.Update> reports) {}
    record Pack(String id, String type, String version, String sha256, int size, String url) {}

    private final URI base;
    private final String token;
    /** Without redirects, so that the token goes nowhere else. */
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    private String etag;

    Link(String url, String token) {
        base = URI.create(url.endsWith("/") ? url : url + "/");
        var host = base.getHost();
        boolean local = host != null && List.of("127.0.0.1", "localhost", "[::1]").contains(host);
        if (host == null || !"https".equals(base.getScheme()) && !(local && "http".equals(base.getScheme()))) {
            throw new IllegalArgumentException("url has to start with https://, or with http:// on this computer");
        }
        if (token.isBlank() || !token.matches("[\\x21-\\x7e]+")) throw new IllegalArgumentException("there is no usable token");
        this.token = token;
    }

    /** What is sent about a report. Without the player. */
    static String body(Hunt.Report report, String reporter, String minecraft, Map<String, String> mods, JsonObject scene, Picture picture) {
        var subject = new JsonObject();
        subject.addProperty("type", report.subject.type());
        if (!report.subject.id().isEmpty()) subject.addProperty("id", report.subject.id());
        if (!report.subject.state().isEmpty()) subject.add("state", object(report.subject.state()));
        var game = new JsonObject();
        game.addProperty("minecraft", minecraft);
        game.add("mods", object(mods));
        var body = new JsonObject();
        body.addProperty("contract", CONTRACT);
        body.addProperty("id", report.id);
        body.addProperty("kind", report.kind.id());
        body.add("subject", subject);
        body.addProperty("text", report.text);
        body.addProperty("reporter", reporter);
        body.addProperty("created", Instant.ofEpochMilli(report.created).toString());
        body.add("game", game);
        if (scene != null) body.add("scene", scene);
        if (picture != null) body.add("picture", picture.announced());
        return body.toString();
    }

    void report(String body) throws IOException, InterruptedException {
        var answer = send(request("api/game/reports").header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body)), ANSWER);
        int status = answer.statusCode();
        if (status == 400 || status == 413 || status == 422) throw new Refused("Content Forge refused a report");
        json(answer);
    }

    /** A picture that is refused is no reason to send the report again. */
    boolean picture(String report, Picture picture) throws IOException, InterruptedException {
        var answer = send(request("api/game/reports/" + report + "/picture").timeout(Duration.ofMinutes(2)).header("Content-Type", picture.type())
            .PUT(HttpRequest.BodyPublishers.ofByteArray(picture.bytes())), ANSWER, 150);
        int status = answer.statusCode();
        if (status == 400 || status == 413 || status == 415 || status == 422) return false;
        json(answer);
        return true;
    }

    Updates updates(String cursor) throws IOException, InterruptedException {
        var json = json(send(request("api/game/updates" + (cursor.isEmpty() ? "" : "?after=" + URLEncoder.encode(cursor, StandardCharsets.UTF_8))).GET(), ANSWER));
        var reports = new ArrayList<Hunt.Update>();
        if (json.get("reports") instanceof JsonArray array) {
            for (var element : array) {
                if (!(element instanceof JsonObject o) || reports.size() == 100) continue;
                reports.add(new Hunt.Update(Board.text(o, "id", 40), Board.text(o, "status", 20), Board.text(o, "note", 200), Board.number(o, "version")));
            }
        }
        var next = Board.text(json, "cursor", 200);
        return new Updates(next.isEmpty() ? cursor : next, reports);
    }

    /** Null when nothing changed since the last time. */
    Board board() throws IOException, InterruptedException {
        var request = request("api/game/board").GET();
        if (etag != null) request.header("If-None-Match", etag);
        var answer = send(request, ANSWER);
        if (answer.statusCode() == 304) return null;
        var board = Board.read(json(answer));
        etag = answer.headers().firstValue("ETag").orElse(null);
        return board;
    }

    List<Pack> content() throws IOException, InterruptedException {
        var packs = new ArrayList<Pack>();
        if (json(send(request("api/game/content").GET(), ANSWER)).get("packs") instanceof JsonArray array) {
            for (var element : array) {
                if (!(element instanceof JsonObject o) || packs.size() == 256) continue;
                var pack = new Pack(Board.text(o, "id", 64), Board.text(o, "type", 20), Board.text(o, "version", 40), Board.text(o, "sha256", 64), Board.number(o, "size"), Board.text(o, "url", 300));
                // These become a file name and an address
                if (pack.id.matches("[a-z][a-z0-9_]*") && pack.version.matches("[A-Za-z0-9][A-Za-z0-9.+_-]*") && pack.sha256.matches("[0-9a-f]{64}")
                    && pack.url.matches("/api/game/content/[A-Za-z0-9._+-]+")) packs.add(pack);
            }
        }
        return packs;
    }

    /** The bytes of a pack, but only when they are the ones that were announced. */
    byte[] download(Pack pack) throws IOException, InterruptedException {
        if (pack.size > FILE) throw new IOException("it is larger than " + (FILE >> 20) + " MB");
        var answer = send(request(pack.url.substring(1)).GET(), FILE);
        if (answer.statusCode() != 200) throw new IOException("Content Forge answered " + answer.statusCode());
        if (!Picture.sha256(answer.body()).equals(pack.sha256)) throw new IOException("the hash is wrong");
        return answer.body();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(base.resolve(path)).timeout(Duration.ofSeconds(20)).header("Authorization", "Bearer " + token).header("Accept", "application/json");
    }

    private HttpResponse<byte[]> send(HttpRequest.Builder request, int limit) throws IOException, InterruptedException { return send(request, limit, limit > ANSWER ? 300 : 30); }
    private HttpResponse<byte[]> send(HttpRequest.Builder request, int limit, int seconds) throws IOException, InterruptedException {
        var answer = http.sendAsync(request.build(), info -> new Limited(limit));
        try {
            // The timeout of a request ends with the headers, this one covers everything.
            return answer.get(seconds, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            throw new IOException(e.getCause() instanceof IOException cause && cause.getMessage() != null ? cause.getMessage() : "Content Forge cannot be reached");
        } catch (TimeoutException e) {
            throw new IOException("Content Forge took too long");
        } finally {
            answer.cancel(true);
        }
    }

    /** Collects an answer, but never more than the limit. */
    private static final class Limited implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> all = HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private long left;

        Limited(int limit) { left = limit; }
        @Override public CompletionStage<byte[]> getBody() { return all.getBody(); }
        @Override public void onSubscribe(Flow.Subscription s) {
            subscription = s;
            all.onSubscribe(s);
        }
        @Override public void onNext(List<ByteBuffer> bytes) {
            if (left < 0) return;
            for (var part : bytes) left -= part.remaining();
            if (left >= 0) {
                all.onNext(bytes);
                return;
            }
            subscription.cancel();
            all.onError(new IOException("the answer is too long"));
        }
        @Override public void onError(Throwable error) { if (left >= 0) all.onError(error); }
        @Override public void onComplete() { if (left >= 0) all.onComplete(); }
    }

    private static JsonObject json(HttpResponse<byte[]> answer) throws IOException {
        if (answer.statusCode() != 200 && answer.statusCode() != 201) throw new IOException("Content Forge answered " + answer.statusCode());
        try {
            var json = JsonParser.parseString(new String(answer.body(), StandardCharsets.UTF_8)).getAsJsonObject();
            if (Board.number(json, "contract") != CONTRACT) throw new IOException("Content Forge speaks another version of the contract");
            return json;
        } catch (JsonParseException | IllegalStateException e) {
            throw new IOException("the answer is not JSON");
        }
    }

    private static JsonObject object(Map<String, String> values) {
        var object = new JsonObject();
        values.forEach(object::addProperty);
        return object;
    }
}
