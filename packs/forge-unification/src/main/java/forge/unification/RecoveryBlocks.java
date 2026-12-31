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
import net.minecraft.block.StairsBlock;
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
        var materials = RecoveredMaterials.register(Path.of(root));
        RecoveredClaims.configure(Path.of(root));
        RecoveredDrives.configure();
        var pending = new HashMap<ServerWorld, Set<ChunkPos>>();
        ServerChunkEvents.CHUNK_LOAD.register((world, chunk) ->
            pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk.getPos()));
        ServerChunkEvents.CHUNK_UNLOAD.register((world, chunk) -> {
            var chunks = pending.get(world);
            if (chunks != null) chunks.remove(chunk.getPos());
        });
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
            var refresh = new HashSet<ChunkPos>();
            for (var chunk : chunks) {
                Path file = folder.resolve(chunk.x + "." + chunk.z + ".json");
                Path furniture = folder.resolveSibling("furnishings").resolve(file.getFileName());

                // A chunk can be announced before it is available through the world.
                // Retain its plan until ready, without forcing a load during teardown.
                if (!world.isChunkLoaded(chunk.x, chunk.z)) {
                    pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk);
                    continue;
                }
                refresh.add(chunk);
                for (var side : net.minecraft.util.math.Direction.Type.HORIZONTAL)
                    refresh.add(new ChunkPos(chunk.x + side.getOffsetX(), chunk.z + side.getOffsetZ()));
                if (Files.isRegularFile(file)) restore(world, chunk, file, materials);
                if (Files.isRegularFile(furniture)) orient(world, chunk, furniture);
            }
            for (var chunk : refresh) RecoveredMaterials.Screen.reconnect(world, chunk);
        });
    }

    private static void orient(ServerWorld world, ChunkPos chunk, Path file) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255)
                    throw new IllegalArgumentException("Invalid furniture position");
                var state = world.getBlockState(pos);
                if (!(state.getBlock() instanceof RecoveredMaterials.Furniture)) continue;
                var result = state.with(RecoveredMaterials.Furniture.TURN, row.get(3).getAsInt());
                if (state.getBlock() instanceof RecoveredMaterials.Bookcase)
                    result = result.with(RecoveredMaterials.Bookcase.FILLED, row.get(4).getAsBoolean());
                if (state != result)
                    world.setBlockState(pos, result, Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static void restore(ServerWorld world, ChunkPos chunk, Path file, Set<Identifier> materials) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                var id = new Identifier(row.get(3).getAsString());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255
                        || !(materials.contains(id) || Set.of("minecraft:light", "minecraft:bee_nest").contains(id.toString()) || Set.of("forge_smeltery",
                            "forge_agrarian", "forge_machinery", "forge_logistics").contains(id.getNamespace())))
                    throw new IllegalArgumentException("Invalid recovery entry");
                // Keep the plan through restarts. Never overwrite a revised or mined block.
                if (!world.getBlockState(pos).isOf(Blocks.STRUCTURE_VOID)) continue;
                var block = Registries.BLOCK.getOrEmpty(id).orElseThrow();
                boolean slope = materials.contains(id) && block instanceof StairsBlock;
                var state = slope ? RecoveredMaterials.shingle(block, row.get(4).getAsJsonObject()) : block.getDefaultState();
                // Recompute corners from adjacent stairs and allow existing slopes to update.
                if (slope) state = Block.postProcessState(state, world, pos);
                int flags = slope ? Block.NOTIFY_LISTENERS : Block.NOTIFY_LISTENERS | Block.FORCE_STATE;
                if (!world.setBlockState(pos, state, flags))
                    throw new IllegalStateException("Could not restore " + id);
                if (!slope && row.size() == 5) {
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
