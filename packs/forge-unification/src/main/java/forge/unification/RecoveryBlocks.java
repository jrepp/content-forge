// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.List;
import java.util.ArrayList;
import net.minecraft.util.math.Direction;
import java.util.Set;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerChunkEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.block.BlockState;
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
    // Plans are immutable for one rehearsal. Index names once per dimension.
    static Set<String> plans(Path folder) {
        if (!Files.isDirectory(folder)) return Set.of();
        try (var files = Files.list(folder)) {
            return files.map(path -> path.getFileName().toString()).collect(java.util.stream.Collectors.toSet());
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static final Set<Identifier> CONDUITS = Set.of(
        new Identifier("forge_logistics:fluix_glass_cable"),
        new Identifier("forge_machinery:copper_flux_cable"),
        new Identifier("forge_machinery:mechanical_pipe"),
        new Identifier("forge_machinery:pressurized_tube"));

    private static boolean connects(BlockState state) {
        return state.getBlock() instanceof RecoveredMaterials.Screen || state.getBlock() instanceof RecoveredMaterials.Cable
            || CONDUITS.contains(Registries.BLOCK.getId(state.getBlock()));
    }

    // Flattened saves have no connection properties. Revisit adjacent edges when
    // another chunk arrives without requesting missing chunks from the generator.
    private static void reconnect(ServerWorld world, BlockPos pos) {
        var manager = world.getChunkManager();
        var current = manager.getWorldChunk(pos.getX() >> 4, pos.getZ() >> 4);
        if (current == null) return;
        var state = current.getBlockState(pos);
        if (!connects(state)) return;
        var result = state;
        for (var side : Direction.values()) {
            var other = pos.offset(side);
            var adjacent = manager.getWorldChunk(other.getX() >> 4, other.getZ() >> 4);
            if (adjacent != null)
                result = result.getStateForNeighborUpdate(side, adjacent.getBlockState(other), world, pos, other);
        }
        if (result != state) world.setBlockState(pos, result, Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
    }

    static void configure() {
        String root = System.getenv("CONTENT_FORGE_RECOVERY");
        if (root == null || root.isBlank()) return;
        var materials = RecoveredMaterials.register(Path.of(root));
        RecoveredGoods.register(Path.of(root));
        RecoveredClaims.configure(Path.of(root));
        RecoveredDrives.configure();
        var plans = new HashMap<Path, Set<String>>();
        var connections = new HashMap<ServerWorld, Map<ChunkPos, List<BlockPos>>>();
        var pending = new HashMap<ServerWorld, Set<ChunkPos>>();
        ServerChunkEvents.CHUNK_LOAD.register((world, chunk) -> {
            RecoveredDoors.restore(chunk);
            var positions = new ArrayList<BlockPos>();
            chunk.forEachBlockMatchingPredicate(RecoveryBlocks::connects,
                (pos, state) -> positions.add(pos.toImmutable()));
            if (!positions.isEmpty())
                connections.computeIfAbsent(world, ignored -> new HashMap<>()).put(chunk.getPos(), positions);
            pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk.getPos());
        });
        ServerChunkEvents.CHUNK_UNLOAD.register((world, chunk) -> {
            var index = connections.get(world);
            if (index != null) index.remove(chunk.getPos());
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
            var replacements = plans.computeIfAbsent(folder, RecoveryBlocks::plans);
            var furnishings = plans.computeIfAbsent(folder.resolveSibling("furnishings"), RecoveryBlocks::plans);
            var index = connections.computeIfAbsent(world, ignored -> new HashMap<>());
            var refresh = new HashSet<BlockPos>();
            for (var chunk : chunks) {

                // A chunk can be announced before it is available through the world.
                // Retain its plan until ready, without forcing a load during teardown.
                if (!world.isChunkLoaded(chunk.x, chunk.z)) {
                    pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk);
                    continue;
                }
                String name = chunk.x + "." + chunk.z + ".json";
                if (replacements.contains(name)) restore(world, chunk, folder.resolve(name), materials, index);
                if (furnishings.contains(name)) orient(world, chunk, folder.resolveSibling("furnishings").resolve(name));
                if (index.isEmpty()) continue;
                refresh.addAll(index.getOrDefault(chunk, List.of()));
                for (var side : Direction.Type.HORIZONTAL) {
                    var neighbor = new ChunkPos(chunk.x + side.getOffsetX(), chunk.z + side.getOffsetZ());
                    for (var pos : index.getOrDefault(neighbor, List.of()))
                        if (chunk.equals(new ChunkPos(pos.offset(side.getOpposite())))) refresh.add(pos);
                }
            }
            for (var pos : refresh) reconnect(world, pos);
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
                if ("kitchen".equals(row.get(4).getAsString())) {
                    if (state.getBlock() instanceof RecoveredMaterials.Kitchen) {
                        var kitchen = state.with(RecoveredMaterials.Kitchen.DYE, row.get(3).getAsInt());
                        if (kitchen != state) world.setBlockState(pos, kitchen, Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
                    }
                    continue;
                }
                if ("open_tank".equals(row.get(4).getAsString())) {
                    if (state.getBlock() instanceof RecoveredOpenBlocks.Tank
                            && world.getBlockEntity(pos) instanceof RecoveredOpenBlocks.Contents contents)
                        contents.restore(row.get(3).getAsInt());
                    continue;
                }
                if (row.get(4).getAsJsonPrimitive().isString() && row.get(4).getAsString().equals("panel")) {
                    if (state.getBlock() instanceof RecoveredMaterials.GlowPanel) {
                        var panel = state.with(RecoveredMaterials.GlowPanel.PANEL, row.get(3).getAsInt());
                        if (panel != state) world.setBlockState(pos, panel, Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
                    }
                    continue;
                }
                if (row.get(4).getAsJsonPrimitive().isString() && row.get(4).getAsString().equals("ae2_cable")) {
                    if (state.getBlock() instanceof Ae2Cable) {
                        var wire = Ae2Cable.WIRE.parse(row.get(3).getAsString()).orElseThrow();
                        var cable = state.with(Ae2Cable.WIRE, wire);
                        if (cable != state) world.setBlockState(pos, cable, Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
                    }
                    continue;
                }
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

    private static void restore(ServerWorld world, ChunkPos chunk, Path file, Set<Identifier> materials,
            Map<ChunkPos, List<BlockPos>> index) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                var id = new Identifier(row.get(3).getAsString());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255
                        || !(materials.contains(id) || Set.of("minecraft:light", "minecraft:bee_nest").contains(id.toString()) || Set.of("forge_smeltery",
                            "forge_agrarian", "forge_machinery", "forge_logistics", "forge_utilities").contains(id.getNamespace())))
                    throw new IllegalArgumentException("Invalid recovery entry");
                // Keep the plan through restarts. Never overwrite a revised or mined block.
                if (!world.getBlockState(pos).isOf(Blocks.STRUCTURE_VOID)) continue;
                var block = Registries.BLOCK.getOrEmpty(id).orElseThrow();
                boolean slope = materials.contains(id) && block instanceof StairsBlock;
                boolean machine = id.getNamespace().equals("forge_utilities");
                var state = slope ? RecoveredMaterials.shingle(block, row.get(4).getAsJsonObject())
                    : machine ? RecoveredMachines.state(block, row) : block.getDefaultState();
                // Recompute corners from adjacent stairs and allow existing slopes to update.
                // Reserved cells were invisible to the load-time section scan.
                // Refresh after all replacements, including late machines across borders.
                if (connects(state)) index.computeIfAbsent(chunk, ignored -> new ArrayList<>()).add(pos);
                if (slope) state = Block.postProcessState(state, world, pos);
                int flags = slope ? Block.NOTIFY_LISTENERS : Block.NOTIFY_LISTENERS | Block.FORCE_STATE;
                if (!world.setBlockState(pos, state, flags))
                    throw new IllegalStateException("Could not restore " + id);
                if (machine) RecoveredMachines.fill(world, pos, row);
                else if (!slope && row.size() == 5) {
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
