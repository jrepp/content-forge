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
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Equipable;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;

/**
 * Items from restored machines and player inventories. They keep their identity and data.
 * Only explicitly ported equipment enables stats. Other identities are storage-only.
 */
final class RecoveredGoods {
    /** Do not invent a durability limit for a non-stackable, charge-powered tool. */
    record Spec(int wear, boolean single, EquipmentSlot equipment, RecoveredTinkers.Kind tinker) {
        Spec(int wear, boolean single, EquipmentSlot equipment) { this(wear, single, equipment, null); }
    }

    private static final class Equipment extends Item implements Equipable {
        private final EquipmentSlot slot;

        Equipment(Properties settings, EquipmentSlot slot) {
            super(settings);
            this.slot = slot;
        }

        @Override public EquipmentSlot getEquipmentSlot() { return slot; }

        @Override public InteractionResultHolder<ItemStack> use(Level world, Player player, InteractionHand hand) {
            return swapWithEquipmentSlot(this, world, player, hand);
        }
    }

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
                boolean unique = single != null && single.getAsBoolean();
                var equipment = entry.getValue().getAsJsonObject().get("equipment");
                EquipmentSlot slot = null;
                if (equipment != null) {
                    if (!unique || !equipment.isJsonPrimitive()) throw new IllegalArgumentException("Invalid equipment");
                    slot = switch (equipment.getAsString()) {
                        case "feet" -> EquipmentSlot.FEET;
                        case "legs" -> EquipmentSlot.LEGS;
                        case "chest" -> EquipmentSlot.CHEST;
                        case "head" -> EquipmentSlot.HEAD;
                        default -> throw new IllegalArgumentException("Invalid equipment slot");
                    };
                }
                var row = entry.getValue().getAsJsonObject();
                var cargo = RecoveredContainers.Kind.forItem(entry.getKey());
                if (cargo != null && (!unique || limit != 0 || slot != null
                        || !row.has("recovery") || !"carrier".equals(row.get("recovery").getAsString())
                        || !row.has("source") || !(cargo.source + "@" + cargo.variant).equals(row.get("source").getAsString())))
                    throw new IllegalArgumentException("Invalid archived container");
                RecoveredTinkers.Kind tinker = null;
                if (row.has("recovery") && "tinker".equals(row.get("recovery").getAsString())) {
                    tinker = RecoveredTinkers.Kind.resolve(entry.getKey(), row.get("source").getAsString());
                    if (!unique || limit != 0 || slot != tinker.equipment())
                        throw new IllegalArgumentException("Incorrect Tinker equipment registration");
                }
                result.put(entry.getKey(), new Spec(limit, unique, slot, tinker));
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
            if (spec.tinker() != null) {
                Registry.register(BuiltInRegistries.ITEM, id, RecoveredTinkers.create(spec.tinker()));
                return;
            }
            var cargo = RecoveredContainers.Kind.forItem(name);
            if (cargo != null) {
                Registry.register(BuiltInRegistries.ITEM, id, new RecoveredContainers.ArchiveItem(cargo));
                return;
            }
            var settings = new Item.Properties();
            if (spec.wear() > 0) settings.durability(spec.wear());
            else if (spec.single()) settings.stacksTo(1);
            var item = spec.equipment() == null ? new Item(settings) : new Equipment(settings, spec.equipment());
            Registry.register(BuiltInRegistries.ITEM, id, item);
        });
    }

    private RecoveredGoods() {}
}
