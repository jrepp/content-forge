// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.ForkJoinPool;
import java.util.concurrent.atomic.AtomicInteger;
import net.minecraft.SharedConstants;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.util.datafix.DataFixTypes;
import net.minecraft.util.datafix.DataFixers;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.chunk.storage.RegionFile;

/** Offline only. 1.20.4 FeatureUpdater rejects unknown worlds during pre-1493 upgrades.
 * Run the same flattening step first, without trying to import vanilla structure indices. */
public final class RecoveryUpgrade {
    private static final int FLATTENED = 1493;
    private static int upgrade(Path file, java.util.Map<Integer, String> names) throws IOException {
        String[] parts = file.getFileName().toString().split("\\.");
        int x = 32 * Integer.parseInt(parts[1]), z = 32 * Integer.parseInt(parts[2]);
        Path folder = file.getParent();
        Path temp = Files.createTempDirectory(folder, ".upgrade-");
        Path copy = temp.resolve(file.getFileName());
        Files.copy(file, copy);
        int count = 0;
        try (var region = new RegionFile(copy, temp, false)) {
            for (int slot = 0; slot < 1024; slot++) {
                ChunkPos pos = new ChunkPos(x + slot % 32, z + slot / 32);
                if (!region.hasChunk(pos)) continue;
                try (var stream = region.getChunkDataInputStream(pos)) {
                    if (stream == null) throw new IOException("Unreadable legacy sector");
                    var input = NbtIo.read(stream, NbtAccounter.create(64L << 20));
                    int version = input.getInt("DataVersion");
                    if (version == FLATTENED) { count++; continue; }
                    if (version != 1343) throw new IOException("Expected an unplayed 1.12.2 rehearsal");
                    var cells = RecoveryPalette.extract(input.getCompound("Level"));
                    var fixed = DataFixTypes.CHUNK.update(DataFixers.getDataFixer(), input, version, FLATTENED);
                    var level = fixed.getCompound("Level");
                    if (!level.contains("Sections") || level.getInt("xPos") != pos.x || level.getInt("zPos") != pos.z)
                        throw new IOException("Unexpected flattened chunk");
                    RecoveryPalette.apply(level, cells, names);
                    level.putBoolean("hasLegacyStructureData", false);
                    fixed.putInt("DataVersion", FLATTENED);
                    try (var out = region.getChunkDataOutputStream(pos)) {
                        NbtIo.write(fixed, out);
                    }
                    count++;
                }
            }
        }
        try (var files = Files.list(temp)) {
            if (files.count() != 1) throw new IOException("External chunk sectors require separate migration");
        }
        Files.move(copy, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        Files.delete(temp);
        return count;
    }

    public static void main(String[] args) throws Exception {
        Path world = Path.of(System.getenv("CONTENT_FORGE_UPGRADE")).toRealPath();
        if (!Files.isRegularFile(world.resolve("level.dat")) || Files.exists(world.resolve("session.lock"))
                || !Files.isRegularFile(world.resolve("../../conversion.json")))
            throw new IOException("Expected a fresh converted preview");
        SharedConstants.tryDetectVersion();
        DataFixers.getDataFixer();
        AtomicInteger regions = new AtomicInteger();
        var names = RecoveryPalette.read(world.resolve("legacy-states.json"));
        var pool = new ForkJoinPool(5);
        try (var paths = Files.walk(names.isEmpty() ? world.resolve("dimensions/artemis") : world, 5)) {
            var files = paths.filter(p -> p.getParent().endsWith("region")
                && p.getFileName().toString().matches("r\\.-?\\d+\\.-?\\d+\\.mca")).toList();
            int count = pool.submit(() -> files.parallelStream().mapToInt(file -> {
                try {
                    int result = upgrade(file, names);
                    if (regions.incrementAndGet() % 20 == 0) System.out.println("Regions upgraded " + regions);
                    return file.startsWith(world.resolve("dimensions/artemis")) ? result : 0;
                } catch (IOException problem) {
                    throw new UncheckedIOException(problem);
                }
            }).sum()).get();
            if (count == 0) throw new IOException("Empty extra dimensions");
            System.out.println("Custom terrain upgraded " + count);
            Files.writeString(world.resolve("custom-upgrade.json"), "{\"chunks\":" + count + "}");
        } finally {
            pool.shutdown();
        }
    }
}
