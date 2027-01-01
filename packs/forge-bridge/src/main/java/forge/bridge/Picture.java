// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HexFormat;

/** What a player saw, and what their client says about its camera. */
record Picture(JsonObject client, String type, byte[] bytes) {
    static final int MOST = 8 << 20, PART = 30_000;
    private static final int CLIENT = 4096;

    /** Puts the parts together as they come in. Anything odd ends it, as the client is not trusted. */
    static final class Parts {
        private byte[] all = new byte[0];
        private int next, size;

        /** Returns whether that was the last one. */
        boolean add(int part, int parts, byte[] bytes) {
            if (part != next || parts < 1 || part >= parts || bytes.length == 0 || bytes.length > PART || size + bytes.length > MOST + CLIENT + 4) {
                throw new IllegalArgumentException("a part that does not fit");
            }
            if (size + bytes.length > all.length) all = Arrays.copyOf(all, Math.max(all.length * 2, size + bytes.length));
            System.arraycopy(bytes, 0, all, size, bytes.length);
            size += bytes.length;
            return ++next == parts;
        }

        Picture picture() {
            var in = ByteBuffer.wrap(all, 0, size);
            if (in.remaining() < 4) throw new IllegalArgumentException("too short");
            int length = in.getInt();
            if (length < 2 || length > CLIENT || length > in.remaining()) throw new IllegalArgumentException("a wrong length");
            var text = new byte[length];
            in.get(text);
            var bytes = new byte[in.remaining()];
            in.get(bytes);
            var type = type(bytes);
            if (type == null || bytes.length > MOST) throw new IllegalArgumentException("not a picture");
            try {
                return new Picture(client(JsonParser.parseString(new String(text, StandardCharsets.UTF_8)).getAsJsonObject()), type, bytes);
            } catch (JsonParseException | IllegalStateException e) {
                throw new IllegalArgumentException("not JSON");
            }
        }
    }

    static String type(byte[] bytes) {
        if (starts(bytes, 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n')) return "image/png";
        return starts(bytes, 0xff, 0xd8, 0xff) ? "image/jpeg" : null;
    }
    private static boolean starts(byte[] bytes, int... with) {
        if (bytes.length < with.length) return false;
        for (int i = 0; i < with.length; i++) if ((bytes[i] & 0xff) != with[i]) return false;
        return true;
    }

    /** Only what the contract knows. */
    private static JsonObject client(JsonObject json) {
        var client = new JsonObject();
        for (var name : new String[] {"name", "version"}) if (!Board.text(json, name, 64).isEmpty()) client.addProperty(name, Board.text(json, name, 64));
        for (var name : new String[] {"width", "height", "fov", "yaw", "pitch"}) {
            var value = number(json.get(name));
            if (value != null) client.addProperty(name, value);
        }
        if (json.get("eye") instanceof JsonArray eye && eye.size() == 3) {
            var out = new JsonArray();
            for (var element : eye) if (number(element) != null) out.add(number(element));
            if (out.size() == 3) client.add("eye", out);
        }
        return client;
    }
    private static Double number(com.google.gson.JsonElement value) {
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) return null;
        double number = value.getAsDouble();
        return Double.isFinite(number) ? number : null;
    }

    JsonObject announced() {
        var json = new JsonObject();
        json.addProperty("type", type);
        json.addProperty("size", bytes.length);
        json.addProperty("sha256", sha256(bytes));
        return json;
    }

    static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
