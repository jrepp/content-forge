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
 * Items from restored machines and player inventories. They keep their identity and data.
 * They do nothing yet.
 */
final class RecoveredGoods {
    /** Do not invent a durability limit for a non-stackable, charge-powered tool. */
    record Spec(int wear, boolean single) {}

    static Map<String, Spec> read(Path world) {
        var file = world.resolve("recovered-items.json");
        var result = new TreeMap<String, Spec>();
        if (!Files.exists(file)) return result;
        try (var reader = Files.newBufferedReader(file)) {
            for (var entry : JsonParser.parseReader(reader).getAsJsonObject().entrySet()) {
                if (!entry.getKey().matches("(produce|stored)_[a-z0-9_]+")) throw new IllegalArgumentException("Unknown stored item");
                var wear = entry.getValue().getAsJsonObject().get("maxDamage");
                int limit = wear == null ? 0 : wear.getAsInt();
                if (limit < 0 || limit > Short.MAX_VALUE) throw new IllegalArgumentException("Invalid durability");
                var single = entry.getValue().getAsJsonObject().get("single");
                if (single != null && (!single.isJsonPrimitive() || !single.getAsJsonPrimitive().isBoolean()))
                    throw new IllegalArgumentException("Invalid stack policy");
                result.put(entry.getKey(), new Spec(limit, single != null && single.getAsBoolean()));
            }
            return result;
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    /** Call this after the blocks. A restored field may have registered its produce already. */
    static void register(Path world) {
        read(world).forEach((name, spec) -> {
            var id = new ResourceLocation("forge_unification", name);
            if (name.startsWith("produce_") && BuiltInRegistries.ITEM.containsKey(id)) return;
            var settings = new Item.Properties();
            if (spec.wear() > 0) settings.durability(spec.wear());
            else if (spec.single()) settings.stacksTo(1);
            Registry.register(BuiltInRegistries.ITEM, id, new Item(settings));
        });
    }

    private RecoveredGoods() {}
}
