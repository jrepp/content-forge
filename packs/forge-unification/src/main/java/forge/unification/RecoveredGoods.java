// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.TreeMap;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;

/**
 * Items that restored machines hold but that no restored block brings along. They keep their identity and data.
 * They do nothing yet.
 */
final class RecoveredGoods {
    /** Reads the durability of each item by name. Zero means that it does not wear. */
    static Map<String, Integer> read(Path world) {
        var file = world.resolve("recovered-items.json");
        var result = new TreeMap<String, Integer>();
        if (!Files.exists(file)) return result;
        try (var reader = Files.newBufferedReader(file)) {
            for (var entry : JsonParser.parseReader(reader).getAsJsonObject().entrySet()) {
                if (!entry.getKey().matches("(produce|stored)_[a-z0-9_]+")) throw new IllegalArgumentException("Unknown stored item");
                var wear = entry.getValue().getAsJsonObject().get("maxDamage");
                int limit = wear == null ? 0 : wear.getAsInt();
                if (limit < 0 || limit > Short.MAX_VALUE) throw new IllegalArgumentException("Invalid durability");
                result.put(entry.getKey(), limit);
            }
            return result;
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    /** Call this after the blocks. A restored field may have registered its produce already. */
    static void register(Path world) {
        read(world).forEach((name, wear) -> {
            var id = new ResourceLocation("forge_unification", name);
            if (name.startsWith("produce_") && BuiltInRegistries.ITEM.containsKey(id)) return;
            var settings = new Item.Properties();
            Registry.register(BuiltInRegistries.ITEM, id, new Item(wear > 0 ? settings.durability(wear) : settings));
        });
    }

    private RecoveredGoods() {}
}
