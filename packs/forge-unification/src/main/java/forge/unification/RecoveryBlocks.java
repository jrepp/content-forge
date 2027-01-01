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
import java.util.Set;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerChunkEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.StairBlock;
import net.minecraft.world.level.block.state.BlockState;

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

    private static final Set<ResourceLocation> CONDUITS = Set.of(
        new ResourceLocation("forge_logistics:fluix_glass_cable"),
        new ResourceLocation("forge_machinery:copper_flux_cable"),
        new ResourceLocation("forge_machinery:mechanical_pipe"),
        new ResourceLocation("forge_machinery:pressurized_tube"));

    private static boolean connects(BlockState state) {
        return state.getBlock() instanceof RecoveredMaterials.Screen || state.getBlock() instanceof RecoveredMaterials.Cable
            || CONDUITS.contains(BuiltInRegistries.BLOCK.getKey(state.getBlock()));
    }

    // Flattened saves have no connection properties. Revisit adjacent edges when
    // another chunk arrives without requesting missing chunks from the generator.
    private static void reconnect(ServerLevel world, BlockPos pos) {
        var manager = world.getChunkSource();
        var current = manager.getChunkNow(pos.getX() >> 4, pos.getZ() >> 4);
        if (current == null) return;
        var state = current.getBlockState(pos);
        if (!connects(state)) return;
        var result = state;
        for (var side : Direction.values()) {
            var other = pos.relative(side);
            var adjacent = manager.getChunkNow(other.getX() >> 4, other.getZ() >> 4);
            if (adjacent != null)
                result = result.updateShape(side, adjacent.getBlockState(other), world, pos, other);
        }
        if (result != state) world.setBlock(pos, result, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
    }

    static void configure() {
        String root = System.getenv("CONTENT_FORGE_RECOVERY");
        if (root == null || root.isBlank()) return;
        var materials = RecoveredMaterials.register(Path.of(root));
        RecoveredGoods.register(Path.of(root));
        RecoveredClaims.configure(Path.of(root));
        RecoveredDrives.configure();
        var plans = new HashMap<Path, Set<String>>();
        var connections = new HashMap<ServerLevel, Map<ChunkPos, List<BlockPos>>>();
        var pending = new HashMap<ServerLevel, Set<ChunkPos>>();
        ServerChunkEvents.CHUNK_LOAD.register((world, chunk) -> {
            RecoveredDoors.restore(chunk);
            var positions = new ArrayList<BlockPos>();
            chunk.findBlocks(RecoveryBlocks::connects,
                (pos, state) -> positions.add(pos.immutable()));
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
            if (world.dimension().equals(Level.OVERWORLD)) dimension = "";
            else if (world.dimension().equals(Level.NETHER)) dimension = "DIM-1";
            else if (world.dimension().equals(Level.END)) dimension = "DIM1";
            else if (world.dimension().location().getNamespace().equals("artemis")
                    && world.dimension().location().getPath().matches("[a-z0-9_]+"))
                dimension = "dimensions/artemis/" + world.dimension().location().getPath();
            else return;
            Path folder = Path.of(root, dimension, "replacements");
            var replacements = plans.computeIfAbsent(folder, RecoveryBlocks::plans);
            var furnishings = plans.computeIfAbsent(folder.resolveSibling("furnishings"), RecoveryBlocks::plans);
            var index = connections.computeIfAbsent(world, ignored -> new HashMap<>());
            var refresh = new HashSet<BlockPos>();
            for (var chunk : chunks) {

                // A chunk can be announced before it is available through the world.
                // Retain its plan until ready, without forcing a load during teardown.
                if (!world.hasChunk(chunk.x, chunk.z)) {
                    pending.computeIfAbsent(world, ignored -> new HashSet<>()).add(chunk);
                    continue;
                }
                String name = chunk.x + "." + chunk.z + ".json";
                if (replacements.contains(name)) restore(world, chunk, folder.resolve(name), materials, index);
                if (furnishings.contains(name)) orient(world, chunk, folder.resolveSibling("furnishings").resolve(name));
                if (index.isEmpty()) continue;
                refresh.addAll(index.getOrDefault(chunk, List.of()));
                for (var side : Direction.Plane.HORIZONTAL) {
                    var neighbor = new ChunkPos(chunk.x + side.getStepX(), chunk.z + side.getStepZ());
                    for (var pos : index.getOrDefault(neighbor, List.of()))
                        if (chunk.equals(new ChunkPos(pos.relative(side.getOpposite())))) refresh.add(pos);
                }
            }
            for (var pos : refresh) reconnect(world, pos);
        });
    }

    private static void orient(ServerLevel world, ChunkPos chunk, Path file) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255)
                    throw new IllegalArgumentException("Invalid furniture position");
                var state = world.getBlockState(pos);
                if ("shape_base".equals(row.get(4).getAsString())) {
                    if (state.getBlock() instanceof RecoveredMaterials.ShapeBase) {
                        var shape = state.setValue(RecoveredMaterials.ShapeBase.BASE, row.get(3).getAsInt());
                        if (shape != state) world.setBlock(pos, shape, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
                    }
                    continue;
                }
                if ("botania_flower".equals(row.get(4).getAsString())) {
                    if (state.getBlock() instanceof RecoveredMaterials.SpecialFlower) {
                        var flower = state.setValue(RecoveredMaterials.SpecialFlower.FLOWER, row.get(3).getAsInt());
                        if (flower != state) world.setBlock(pos, flower, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
                    }
                    continue;
                }
                if (state.getBlock() instanceof RecoveredMaterials.SavedPart part) {
                    String kind = row.get(4).getAsString();
                    boolean matches = switch (kind) {
                        case "quark_chest" -> part instanceof RecoveredMaterials.ChestPart;
                        case "watermill" -> part instanceof RecoveredMaterials.WheelPart;
                        case "woodenpost" -> part instanceof RecoveredMaterials.PostPart;
                        case "biblio_seat" -> part instanceof RecoveredMaterials.SeatPart;
                        case "biblio_table" -> part instanceof RecoveredMaterials.TablePart;
                        case "biblio_light", "biblio_case", "belljar" -> part instanceof RecoveredMaterials.OrientedPart;
                        case "fluidpipe", "itempipe", "duct" -> part instanceof RecoveredMaterials.MachinePart;
                        case "kitchen_fridge" -> part instanceof RecoveredMaterials.FridgePart;
                        case "kitchen_oven" -> part instanceof RecoveredMaterials.OvenPart;
                        case "kitchen_milk_jar", "kitchen_cow_jar" -> part instanceof RecoveredMaterials.MilkPart;
                        case "mekanism" -> part instanceof RecoveredMaterials.MachinePart || part instanceof RecoveredMaterials.Conductor;
                        default -> false;
                    };
                    if (!matches) continue;
                    int value = row.get(3).getAsInt();
                    if (part.property().getPossibleValues().contains(value)) {
                        var model = state.setValue(part.property(), value);
                        if (model != state) world.setBlock(pos, model, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
                    }
                    continue;
                }
                if ("kitchen".equals(row.get(4).getAsString())) {
                    if (state.getBlock() instanceof RecoveredMaterials.Kitchen) {
                        var kitchen = state.setValue(RecoveredMaterials.Kitchen.DYE, row.get(3).getAsInt());
                        if (kitchen != state) world.setBlock(pos, kitchen, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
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
                        var panel = state.setValue(RecoveredMaterials.GlowPanel.PANEL, row.get(3).getAsInt());
                        if (panel != state) world.setBlock(pos, panel, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
                    }
                    continue;
                }
                if (row.get(4).getAsJsonPrimitive().isString() && row.get(4).getAsString().equals("ae2_cable")) {
                    if (state.getBlock() instanceof Ae2Cable) {
                        var wire = Ae2Cable.WIRE.getValue(row.get(3).getAsString()).orElseThrow();
                        var cable = state.setValue(Ae2Cable.WIRE, wire);
                        if (cable != state) world.setBlock(pos, cable, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
                    }
                    continue;
                }
                if (!(state.getBlock() instanceof RecoveredMaterials.Furniture)) continue;
                // Custom wood cases may retain their original four-turn fallback.
                // The lowest two bits of a BiblioCraft mount encode the same turn.
                int turn = row.get(3).getAsInt();
                if (row.get(4).getAsString().startsWith("biblio_")) turn &= 3;
                var result = state.setValue(RecoveredMaterials.Furniture.TURN, turn);
                if (state.getBlock() instanceof RecoveredMaterials.Bookcase)
                    result = result.setValue(RecoveredMaterials.Bookcase.FILLED, row.get(4).getAsBoolean());
                if (state != result)
                    world.setBlock(pos, result, Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static void restore(ServerLevel world, ChunkPos chunk, Path file, Set<ResourceLocation> materials,
            Map<ChunkPos, List<BlockPos>> index) {
        try (var reader = Files.newBufferedReader(file)) {
            for (var element : JsonParser.parseReader(reader).getAsJsonArray()) {
                var row = element.getAsJsonArray();
                var pos = new BlockPos(row.get(0).getAsInt(), row.get(1).getAsInt(), row.get(2).getAsInt());
                var id = new ResourceLocation(row.get(3).getAsString());
                if (!chunk.equals(new ChunkPos(pos)) || pos.getY() < 0 || pos.getY() > 255
                        || !(materials.contains(id) || Set.of("minecraft:light", "minecraft:bee_nest").contains(id.toString()) || Set.of("forge_smeltery",
                            "forge_agrarian", "forge_machinery", "forge_logistics", "forge_utilities").contains(id.getNamespace())))
                    throw new IllegalArgumentException("Invalid recovery entry");
                // Keep the plan through restarts. Never overwrite a revised or mined block.
                if (!world.getBlockState(pos).is(Blocks.STRUCTURE_VOID)) continue;
                var block = BuiltInRegistries.BLOCK.getOptional(id).orElseThrow();
                boolean slope = materials.contains(id) && block instanceof StairBlock;
                boolean machine = id.getNamespace().equals("forge_utilities");
                var state = slope ? RecoveredMaterials.shingle(block, row.get(4).getAsJsonObject())
                    : machine ? RecoveredMachines.state(block, row) : block.defaultBlockState();
                // Recompute corners from adjacent stairs and allow existing slopes to update.
                // Reserved cells were invisible to the load-time section scan.
                // Refresh after all replacements, including late machines across borders.
                if (connects(state)) index.computeIfAbsent(chunk, ignored -> new ArrayList<>()).add(pos);
                if (slope) state = Block.updateFromNeighbourShapes(state, world, pos);
                int flags = slope ? Block.UPDATE_CLIENTS : Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE;
                if (!world.setBlock(pos, state, flags))
                    throw new IllegalStateException("Could not restore " + id);
                if (machine) RecoveredMachines.fill(world, pos, row);
                else if (!slope && row.size() == 5) {
                    if (!Set.of("forge_machinery:liquid_tank", "forge_machinery:gas_tank").contains(id.toString()))
                        throw new IllegalArgumentException("Unexpected tank data");
                    var tank = world.getBlockEntity(pos);
                    if (tank == null) throw new IllegalStateException("Missing restored tank");
                    var contents = row.get(4).getAsJsonObject();
                    var tag = new CompoundTag();
                    tag.putString("Medium", contents.get("Medium").getAsString());
                    tag.putInt("Volume", contents.get("Volume").getAsInt());
                    tag.putInt("Capacity", contents.get("Capacity").getAsInt());
                    tank.load(tag);
                    tank.setChanged();
                    var actual = tank.saveWithoutMetadata();
                    if (!actual.equals(tag)) throw new IllegalStateException("Restored tank did not round trip");
                }
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }
}
