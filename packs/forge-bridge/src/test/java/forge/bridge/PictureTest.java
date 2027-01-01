// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

class PictureTest {
    static final byte[] PNG = Arrays.copyOf(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}, 70_000);

    static byte[] message(String client, byte[] picture) {
        var json = client.getBytes(StandardCharsets.UTF_8);
        return ByteBuffer.allocate(4 + json.length + picture.length).putInt(json.length).put(json).put(picture).array();
    }
    private static Picture read(byte[] message) {
        var parts = new Picture.Parts();
        int count = (message.length + Picture.PART - 1) / Picture.PART;
        for (int i = 0; i < count; i++) assertEquals(i == count - 1, parts.add(i, count, Arrays.copyOfRange(message, i * Picture.PART, Math.min(message.length, (i + 1) * Picture.PART))));
        return parts.picture();
    }

    @Test void putsPartsTogether() {
        var picture = read(message("{\"name\":\"Minosoft\",\"fov\":70,\"eye\":[1,2.5,3],\"width\":\"wide\",\"evil\":{\"a\":1}}", PNG));
        assertArrayEquals(PNG, picture.bytes());
        assertEquals("image/png", picture.type());
        assertEquals("{\"name\":\"Minosoft\",\"fov\":70.0,\"eye\":[1.0,2.5,3.0]}", picture.client().toString());
        assertEquals(70_000, picture.announced().get("size").getAsInt());
    }

    @Test void refusesWhatIsOdd() {
        assertThrows(IllegalArgumentException.class, () -> read(message("{}", "<svg/>".getBytes())));
        assertThrows(IllegalArgumentException.class, () -> read(message("nonsense{", PNG)));
        assertThrows(IllegalArgumentException.class, () -> read(new byte[] {1, 2}));
        assertThrows(IllegalArgumentException.class, () -> read(new byte[] {127, 0, 0, 0, 1}));
        assertThrows(IllegalArgumentException.class, () -> new Picture.Parts().add(1, 2, new byte[1]));
        assertThrows(IllegalArgumentException.class, () -> new Picture.Parts().add(0, 0, new byte[1]));
        assertThrows(IllegalArgumentException.class, () -> new Picture.Parts().add(0, 1, new byte[Picture.PART + 1]));
    }

    @Test void stopsAtTheLimit() {
        var parts = new Picture.Parts();
        assertThrows(IllegalArgumentException.class, () -> {
            for (int i = 0; i < 1000; i++) parts.add(i, 1000, new byte[Picture.PART]);
        });
    }
}
