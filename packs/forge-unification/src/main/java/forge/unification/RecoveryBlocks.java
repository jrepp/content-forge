// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerChunkEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.ChunkPos;
import net.minecraft.world.World;

/** Private rehearsal only. Vanilla first upgrades numeric sections, then we fill reserved cells. */
final class RecoveryBlocks {
    static void configure() {
        String root = System.getenv("CONTENT_FORGE_RECOVERY");
        if (root == null || root.isBlank()) return;
        RecoveredClaims.configure(Path.of(root));
        RecoveredDrives.configure();
        var pending = new HashMap<ServerWorld, Set<ChunkPos>>();
        ServerChunkEvents.CHUNK_LOAD.register((world, chunk) ->
            pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk.getPos()));
        ServerTickEvents.END_WORLD_TICK.register(world -> {
            var chunks = pending.remove(world);
            if (chunks == null) return;
            String dimension;
            if (world.getRegistryKey().equals(World.OVERWORLD)) dimension = "";
            else if (world.getRegistryKey().equals(World.NETHER)) dimension = "DIM-1";
            else if (world.getRegistryKey().equals(World.END)) dimension = "DIM1";
            else if (world.getRegistryKey().getValue().getNamespace().equals("artemis")
                    && world.getRegistryKey().getValue().getPath().matches("[a-z0-9_]+"))
                dimension = "dimensions/artemis/" + world.getRegistryKey().getValue().getPath();
            else return;
            Path folder = Path.of(root, dimension, "replacements");
            for (var chunk : chunks) {
                Path file = folder.resolve(chunk.x + "." + chunk.z + ".json");
                if (Files.isRegularFile(file) && world.isChunkLoaded(chunk.x, chunk.z))
                    restore(world, chunk, file);
            }
        });
    }

    private static void restore(ServerWorld world, ChunkPos chunk, Path file) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                var id = new Identifier(row.get(3).getAsString());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255
                        || !(Set.of("minecraft:light", "minecraft:bee_nest").contains(id.toString()) || Set.of("forge_smeltery",
                            "forge_agrarian", "forge_machinery", "forge_logistics").contains(id.getNamespace())))
                    throw new IllegalArgumentException("Invalid recovery entry");
                // Keep the plan through restarts. Never overwrite a revised or mined block.
                if (!world.getBlockState(pos).isOf(Blocks.STRUCTURE_VOID)) continue;
                var block = Registries.BLOCK.getOrEmpty(id).orElseThrow();
                if (!world.setBlockState(pos, block.getDefaultState(), Block.NOTIFY_LISTENERS | Block.FORCE_STATE))
                    throw new IllegalStateException("Could not restore " + id);
                if (row.size() == 5) {
                    if (!Set.of("forge_machinery:liquid_tank", "forge_machinery:gas_tank").contains(id.toString()))
                        throw new IllegalArgumentException("Unexpected tank data");
                    var tank = world.getBlockEntity(pos);
                    if (tank == null) throw new IllegalStateException("Missing restored tank");
                    var contents = row.get(4).getAsJsonObject();
                    var tag = new NbtCompound();
                    tag.putString("Medium", contents.get("Medium").getAsString());
                    tag.putInt("Volume", contents.get("Volume").getAsInt());
                    tag.putInt("Capacity", contents.get("Capacity").getAsInt());
                    tank.readNbt(tag);
                    tank.markDirty();
                    var actual = tank.createNbt();
                    if (!actual.equals(tag)) throw new IllegalStateException("Restored tank did not round trip");
                }
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }
}
