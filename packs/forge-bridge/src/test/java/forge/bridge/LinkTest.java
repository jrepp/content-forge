// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import static org.junit.jupiter.api.Assertions.*;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import forge.bridge.Hunt.Kind;
import forge.bridge.Hunt.Subject;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class LinkTest {
    private final List<String> asked = new ArrayList<>();
    private HttpServer server;
    private Link link;
    private int status = 200;
    private byte[] answer = {};

    @BeforeEach void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", in -> {
            var body = in.getRequestBody().readAllBytes();
            var headers = in.getRequestHeaders();
            asked.add(in.getRequestMethod() + " " + in.getRequestURI() + " " + headers.getFirst("Authorization") + " " + headers.getFirst("If-None-Match") + " " + body.length);
            in.getResponseHeaders().add("ETag", "\"v1\"");
            in.sendResponseHeaders(status, status == 304 ? -1 : answer.length);
            if (status != 304) in.getResponseBody().write(answer);
            in.close();
        });
        server.start();
        link = new Link("http://127.0.0.1:" + server.getAddress().getPort(), "cf_secret");
    }
    @AfterEach void stop() { server.stop(0); }
    private void answers(int status, String body) {
        this.status = status;
        answer = body.getBytes(StandardCharsets.UTF_8);
    }

    @ParameterizedTest @ValueSource(strings = {"http://example.com", "ftp://example.com", "example.com", "", "http://127.0.0.1.example.com"})
    void sendsTheTokenOnlyWhereItIsSafe(String url) { assertThrows(IllegalArgumentException.class, () -> new Link(url, "cf_secret")); }
    @Test void needsAToken() {
        assertThrows(IllegalArgumentException.class, () -> new Link("https://example.com", " "));
        assertThrows(IllegalArgumentException.class, () -> new Link("https://example.com", "a\nb"));
    }

    @Test void readsUpdates() throws Exception {
        answers(200, "{\"contract\":1,\"cursor\":\"9\",\"new\":1,\"reports\":[{\"id\":\"x\",\"status\":\"fixed\",\"note\":\"\u00a7kDone\",\"version\":3},7]}");
        assertEquals(new Link.Updates("9", List.of(new Hunt.Update("x", "fixed", "Done", 3))), link.updates("a b&c"));
        assertEquals("GET /api/game/updates?after=a+b%26c Bearer cf_secret null 0", asked.get(0));
    }

    @Test void asksForTheBoardOnlyWhenItChanged() throws Exception {
        answers(200, "{\"contract\":1,\"motd\":\"Hello\",\"focus\":[{\"title\":\"Smelters\",\"until\":\"2027-01-02T00:00:00Z\",\"subjects\":[\"forge_machinery:*\"]},{\"title\":\"\"}]}");
        var board = link.board();
        assertEquals("Hello", board.motd());
        assertEquals(1, board.focus().size());
        var smelter = new Subject("block", "forge_machinery:alloy_smelter", Map.of());
        assertTrue(board.inFocus(smelter, Instant.parse("2027-01-01T00:00:00Z")));
        assertFalse(board.inFocus(smelter, Instant.parse("2027-01-03T00:00:00Z")));
        assertFalse(board.inFocus(Subject.NONE, Instant.EPOCH));
        answers(304, "");
        assertNull(link.board());
        assertTrue(asked.get(1).contains("\"v1\""));
    }

    @Test void tellsWrongFromLater() {
        answers(400, "{}");
        assertThrows(Link.Refused.class, () -> link.report("{}"));
        for (int later : new int[] {401, 404, 429, 500, 302}) {
            answers(later, "{}");
            var error = assertThrows(IOException.class, () -> link.report("{}"));
            assertFalse(error instanceof Link.Refused);
        }
        answers(200, "{\"contract\":2}");
        assertThrows(IOException.class, () -> link.report("{}"));
        answers(200, "<html>");
        assertThrows(IOException.class, () -> link.report("{}"));
    }

    @Test void sendsPictures() throws Exception {
        var picture = new Picture(new JsonObject(), "image/png", PictureTest.PNG);
        answers(200, "{\"contract\":1}");
        assertTrue(link.picture("some-id", picture));
        assertEquals("PUT /api/game/reports/some-id/picture Bearer cf_secret null 70000", asked.get(0));
        answers(415, "{}");
        assertFalse(link.picture("some-id", picture));
    }

    @Test void takesOnlyContentWithTheRightHash() throws Exception {
        var hash = Picture.sha256("pack".getBytes());
        answers(200, """
            {"contract":1,"packs":[{"id":"a","type":"resourcepack","version":"1","sha256":"%s","size":4,"url":"/api/game/content/a-1.zip"},
            {"id":"b","type":"mod","version":"../1","sha256":"%s","size":4,"url":"/api/game/content/b"},
            {"id":"c","type":"mod","version":"1","sha256":"%s","size":4,"url":"https://example.com/c"}]}""".formatted(hash, hash, hash));
        var packs = link.content();
        assertEquals(List.of("a"), packs.stream().map(Link.Pack::id).toList());
        answers(200, "pack");
        assertEquals("pack", new String(link.download(packs.get(0))));
        answers(200, "evil");
        assertThrows(IOException.class, () -> link.download(packs.get(0)));
    }

    @Test void stopsReadingWhatIsTooLong() {
        status = 200;
        answer = new byte[(1 << 20) + 1];
        assertEquals("the answer is too long", assertThrows(IOException.class, () -> link.updates("")).getMessage());
    }

    @Test void neverSendsThePlayer() {
        var hunt = Hunt.create(new byte[32]);
        hunt.hunter("player-uuid", "Somebody");
        var report = hunt.add("player-uuid", Kind.VISUAL, new Subject("block", "a:b", Map.of("lit", "true")), new Hunt.Place("minecraft:overworld", 1, 2, 3, 0, 0), "odd", false, false, 0);
        var text = Link.body(report, hunt.reporter("player-uuid"), "1.20.4", Map.of("a", "1"), new JsonObject(), null);
        assertFalse(text.contains("player-uuid") || text.contains("Somebody"));
        var json = JsonParser.parseString(text).getAsJsonObject();
        assertEquals("1970-01-01T00:00:00Z", json.get("created").getAsString());
        assertEquals("true", json.getAsJsonObject("subject").getAsJsonObject("state").get("lit").getAsString());
    }
}
