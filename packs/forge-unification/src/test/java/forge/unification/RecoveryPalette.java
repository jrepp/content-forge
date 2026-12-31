// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;

/** Insert names only after the vanilla numeric data fixer has finished.
 * Version 1493 uses continuous packing, including entries spanning two longs. */
final class RecoveryPalette {
    static Map<Integer, String> read(Path file) throws IOException {
        if (!Files.exists(file)) return Map.of();
        var names = new HashMap<Integer, String>();
        try (var reader = Files.newBufferedReader(file)) {
            for (var row : JsonParser.parseReader(reader).getAsJsonObject().entrySet()) {
                int raw = Integer.parseInt(row.getKey());
                String name = row.getValue().getAsJsonObject().get("id").getAsString();
                if (raw <= 0 || raw >= 1 << 20 || !name.matches("forge_unification:recovered_legacy_[a-f0-9]{20}")
                        || names.put(raw, name) != null) throw new IOException("Invalid legacy block identity");
            }
        }
        if (names.isEmpty()) throw new IOException("Empty legacy palette");
        return Map.copyOf(names);
    }

    static Map<Integer, int[]> extract(NbtCompound level) throws IOException {
        var sections = new HashMap<Integer, int[]>();
        for (var entry : level.getList("Sections", NbtElement.COMPOUND_TYPE)) {
            var section = (NbtCompound) entry;
            if (!section.contains("ForgePalette")) continue;
            int[] cells = section.getIntArray("ForgePalette");
            section.remove("ForgePalette");
            if (cells.length != 4096 || sections.put(section.getInt("Y"), cells) != null)
                throw new IOException("Invalid recovered section");
        }
        return sections;
    }

    static void apply(NbtCompound level, Map<Integer, int[]> sections, Map<Integer, String> names) throws IOException {
        if (sections.isEmpty()) return;
        for (var entry : level.getList("Sections", NbtElement.COMPOUND_TYPE)) {
            var section = (NbtCompound) entry;
            var cells = sections.remove(section.getInt("Y"));
            if (cells == null) continue;
            var palette = section.getList("Palette", NbtElement.COMPOUND_TYPE);
            var packed = section.getLongArray("BlockStates");
            int bits = packed.length / 64;
            if (palette.isEmpty() || bits < 4 || bits > 12 || packed.length != bits * 64)
                throw new IOException("Unexpected flattened section");
            var indices = new HashMap<Integer, Integer>();
            for (int i = 0; i < cells.length; i++) {
                int raw = cells[i];
                if (raw == 0) {
                    int word = i * bits >>> 6, shift = i * bits & 63;
                    long value = packed[word] >>> shift;
                    if (shift + bits > 64) value |= packed[word + 1] << (64 - shift);
                    cells[i] = (int) value & ((1 << bits) - 1);
                } else {
                    Integer index = indices.get(raw);
                    if (index == null) {
                        var name = names.get(raw);
                        if (name == null) throw new IOException("Unregistered recovered state");
                        index = palette.size();
                        var block = new NbtCompound();
                        block.putString("Name", name);
                        palette.add(block);
                        indices.put(raw, index);
                    }
                    cells[i] = index;
                }
            }
            int width = Math.max(4, 32 - Integer.numberOfLeadingZeros(palette.size() - 1));
            if (width > 12) throw new IOException("Oversized recovered palette");
            long[] result = new long[64 * width];
            for (int i = 0; i < cells.length; i++) {
                int word = i * width >>> 6, shift = i * width & 63;
                result[word] |= (long) cells[i] << shift;
                if (shift + width > 64) result[word + 1] |= (long) cells[i] >>> (64 - shift);
            }
            section.putLongArray("BlockStates", result);
        }
        if (!sections.isEmpty()) throw new IOException("Missing recovered section after flattening");
    }
}
