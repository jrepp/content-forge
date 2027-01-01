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
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraft.block.Block;
import net.minecraft.entity.SpawnGroup;
import net.minecraft.registry.Registries;
import net.minecraft.state.property.Property;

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
        return property.name(property.getType().cast(value));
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
        for (var block : Registries.BLOCK) {
            var id = Registries.BLOCK.getId(block);
            if (id.getNamespace().equals("minecraft")) continue;
            var states = new ArrayList<Map<String, String>>();
            int first = Block.getRawIdFromState(block.getStateManager().getStates().get(0));
            for (var state : block.getStateManager().getStates()) {
                if (Block.getRawIdFromState(state) != first + states.size()) throw new IllegalStateException(id.toString());
                var properties = new LinkedHashMap<String, String>();
                state.getEntries().forEach((key, value) -> properties.put(key.getName(), serialize(key, value)));
                states.add(properties);
            }
            var base = block.getDefaultState();
            blocks.put(id.toString(), Map.of("raw", Registries.BLOCK.getRawId(block), "first", first,
                "states", states, "luminance", base.getLuminance(), "nonOpaque", !base.isOpaque(),
                "geometry", block instanceof RecoveredMaterials.FixedShape fixed ? fixed.geometry
                    : block instanceof RecoveredDoors.Door door ? (door.sliding ? "sliding" : "door")
                    : block instanceof net.minecraft.block.TrapdoorBlock ? "hatch"
                    : block instanceof RecoveredMaterials.GlowPanel ? "glow_panel"
                    : id.getNamespace().equals("forge_utilities") && id.getPath().startsWith("plate_")
                        ? (id.getPath().endsWith("_angle") ? "passable" : "carpet")
                    : block instanceof RecoveredMaterials.Carpet ? "carpet"
                    : PASSABLE.contains(id.toString()) ? "passable"
                    : block instanceof RecoveredMaterials.Cable ? "passable"
                    : block instanceof RecoveredMaterials.Screen ? "screen"
                    : block instanceof RecoveredMaterials.Passable ? "passable"
                    : block instanceof net.minecraft.block.StairsBlock ? "stairs"
                    : block instanceof net.minecraft.block.SlabBlock ? "slab" : "generic"));
        }
        for (var entity : Registries.ENTITY_TYPE) {
            var id = Registries.ENTITY_TYPE.getId(entity);
            if (!id.getNamespace().equals("minecraft")) entities.put(id.toString(), Map.of(
                "raw", Registries.ENTITY_TYPE.getRawId(entity), "width", entity.getWidth(), "height", entity.getHeight(),
                "kind", entity.getSpawnGroup() == SpawnGroup.MISC ? "ENTITY" : "LIVING"));
        }
        for (var item : Registries.ITEM) {
            var id = Registries.ITEM.getId(item);
            if (!id.getNamespace().equals("minecraft")) items.put(id.toString(), Registries.ITEM.getRawId(item));
        }
        var recipes = server.getRecipeManager().keys().filter(id -> !id.getNamespace().equals("minecraft"))
            .map(Object::toString).sorted().toList();
        var file = destination;
        try {
            var temp = Files.createTempFile(file.getParent(), "registry-", ".tmp");
            Files.writeString(temp, new Gson().toJson(Map.of("minecraft", server.getVersion(), "blocks", blocks,
                "entities", entities, "items", items, "recipes", recipes)));
            Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
