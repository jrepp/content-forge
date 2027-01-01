// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.Gson;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;

// Local lab diagnostic only. The server never sends this file over the network.
public final class RuntimeRegistryExport {
    private static final Set<String> PASSABLE = Set.of(
        "forge_logistics:fluix_glass_cable",
        "forge_machinery:copper_flux_cable", "forge_machinery:mechanical_pipe", "forge_machinery:pressurized_tube",
        "forge_utilities:fire_dark", "forge_utilities:fire_frost", "forge_utilities:apple", "forge_utilities:sprout",
        "forge_utilities:spikes_iron", "forge_utilities:spikes_diamond", "forge_utilities:button_large",
        "forge_utilities:doorbell_simple");

    private final Path destination;
    private RuntimeRegistryExport(Path destination) { this.destination = destination; }

    private static <T extends Comparable<T>> String serialize(Property<T> property, Comparable<?> value) {
        return property.getName(property.getValueClass().cast(value));
    }

    static void configure() {
        var destination = System.getenv("CONTENT_FORGE_REGISTRY_EXPORT");
        if (destination == null || destination.isBlank()) return;
        var export = new RuntimeRegistryExport(Path.of(destination));
        ServerLifecycleEvents.SERVER_STARTED.register(server -> MinecraftForge.EVENT_BUS.register(export));
        ServerLifecycleEvents.SERVER_STOPPING.register(server -> MinecraftForge.EVENT_BUS.unregister(export));
    }

    @SubscribeEvent
    public void onTick(TickEvent.ServerTickEvent event) {
        if (event.phase != TickEvent.Phase.END) return;
        MinecraftForge.EVENT_BUS.unregister(this);
        var server = event.server;
        var blocks = new LinkedHashMap<String, Object>();
        var entities = new LinkedHashMap<String, Object>();
        var items = new LinkedHashMap<String, Integer>();
        for (var block : BuiltInRegistries.BLOCK) {
            var id = BuiltInRegistries.BLOCK.getKey(block);
            if (id.getNamespace().equals("minecraft")) continue;
            var states = new ArrayList<Map<String, String>>();
            int first = Block.getId(block.getStateDefinition().getPossibleStates().get(0));
            for (var state : block.getStateDefinition().getPossibleStates()) {
                if (Block.getId(state) != first + states.size()) throw new IllegalStateException(id.toString());
                var properties = new LinkedHashMap<String, String>();
                state.getValues().forEach((key, value) -> properties.put(key.getName(), serialize(key, value)));
                states.add(properties);
            }
            var base = block.defaultBlockState();
            blocks.put(id.toString(), Map.of("raw", BuiltInRegistries.BLOCK.getId(block), "first", first,
                "states", states, "luminance", base.getLightEmission(), "nonOpaque", !base.canOcclude(),
                "geometry", block instanceof RecoveredMaterials.FixedShape fixed ? (fixed.geometry.equals("cube") ? "generic" : fixed.geometry)
                    : block instanceof RecoveredDoors.Door door ? (door.sliding ? "sliding" : "door")
                    : block instanceof net.minecraft.world.level.block.TrapDoorBlock ? "hatch"
                    : block instanceof RecoveredMaterials.GlowPanel ? "glow_panel"
                    : id.getNamespace().equals("forge_utilities") && id.getPath().startsWith("plate_")
                        ? (id.getPath().endsWith("_angle") ? "passable" : "carpet")
                    : block instanceof RecoveredMaterials.Carpet ? "carpet"
                    : PASSABLE.contains(id.toString()) ? "passable"
                    : block instanceof RecoveredMaterials.Cable ? "passable"
                    : block instanceof RecoveredMaterials.Screen ? "screen"
                    : block instanceof RecoveredMaterials.Passable ? "passable"
                    : block instanceof net.minecraft.world.level.block.StairBlock ? "stairs"
                    : block instanceof net.minecraft.world.level.block.SlabBlock ? "slab" : "generic"));
        }
        for (var entity : BuiltInRegistries.ENTITY_TYPE) {
            var id = BuiltInRegistries.ENTITY_TYPE.getKey(entity);
            if (!id.getNamespace().equals("minecraft")) entities.put(id.toString(), Map.of(
                "raw", BuiltInRegistries.ENTITY_TYPE.getId(entity), "width", entity.getWidth(), "height", entity.getHeight(),
                "kind", entity.getCategory() == MobCategory.MISC ? "ENTITY" : "LIVING"));
        }
        for (var item : BuiltInRegistries.ITEM) {
            var id = BuiltInRegistries.ITEM.getKey(item);
            if (!id.getNamespace().equals("minecraft")) items.put(id.toString(), BuiltInRegistries.ITEM.getId(item));
        }
        var recipes = server.getRecipeManager().getRecipeIds().filter(id -> !id.getNamespace().equals("minecraft"))
            .map(Object::toString).sorted().toList();
        var file = destination;
        try {
            var temp = Files.createTempFile(file.getParent(), "registry-", ".tmp");
            Files.writeString(temp, new Gson().toJson(Map.of("minecraft", server.getServerVersion(), "blocks", blocks,
                "entities", entities, "items", items, "recipes", recipes)));
            Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
