// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Recipes from Mekanism for Minecraft 1.12.2, MIT. See META-INF/LICENSE-mekanism.txt.
package forge.machinery;

import com.google.gson.Gson;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Objects;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/**
 * What a machine makes of one item, and of one more to infuse it with if infusion is set. These are not recipes of the
 * game, because those are sent to clients, which would have to know their type.
 */
record MachineRecipe(String machine, Item input, Item infusion, Item result, int count) {
    private static final class Spec {
        static final class Entry {
            String machine, input, infusion, result;
            int count;
        }
        List<Entry> recipes;
    }

    /** Reads all recipes once the items are registered. An unknown item stops the server. */
    static List<MachineRecipe> load() {
        try (var stream = Objects.requireNonNull(MachineRecipe.class.getResourceAsStream("/forge_machinery-machines.json"))) {
            var spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Spec.class);
            return spec.recipes.stream().map(e -> new MachineRecipe(e.machine, item(e.input),
                e.infusion == null ? null : item(e.infusion), item(e.result), e.count)).toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Item item(String id) {
        return BuiltInRegistries.ITEM.getOptional(new ResourceLocation(id)).orElseThrow(() -> new IllegalStateException("Unknown item " + id));
    }

    boolean matches(ItemStack in, ItemStack extra) {
        return in.is(input) && (infusion == null || extra.is(infusion));
    }
}
