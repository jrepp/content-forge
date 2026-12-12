package forge.kit;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.structure.StructurePlacementData;
import net.minecraft.util.BlockRotation;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.random.Random;

/** A single-piece jigsaw site. The caller chooses an origin, validates terrain and reserves the footprint. */
public record Site(Identifier id) {
    public record Piece(Identifier template, int weight) {
        public Piece {
            if (weight < 1 || weight > 150) throw new IllegalArgumentException("Invalid weight for " + template);
        }
    }

    private JsonObject data(ServerWorld world, String folder, Identifier key) throws IOException {
        var file = new Identifier(key.getNamespace(), "worldgen/" + folder + "/" + key.getPath() + ".json");
        try (var reader = world.getServer().getResourceManager().getResourceOrThrow(file).getReader()) {
            return JsonParser.parseReader(reader).getAsJsonObject();
        }
    }

    public record Plan(Identifier structure, List<Piece> pieces) {
        public Plan {
            pieces = List.copyOf(pieces);
            if (pieces.isEmpty() || pieces.size() > 128) throw new IllegalArgumentException("Invalid pool for " + structure);
        }
        public Identifier choose(long seed) {
            int ticket = Random.create(seed).nextInt(pieces.stream().mapToInt(Piece::weight).sum());
            for (var piece : pieces) if ((ticket -= piece.weight()) < 0) return piece.template();
            throw new IllegalStateException("Invalid pool weights");
        }
    }

    /** Read on demand so a Content Forge worldgen export can change weights and templates. */
    public Plan resolve(ServerWorld world) throws IOException {
        var structures = data(world,"structure_set",id).getAsJsonArray("structures");
        if (structures.size() != 1) throw new IllegalArgumentException("Expected a single structure for " + id);
        var structure = new Identifier(structures.get(0).getAsJsonObject().get("structure").getAsString());
        var config = data(world,"structure",structure);
        if (!"minecraft:jigsaw".equals(config.get("type").getAsString()) || config.get("size").getAsInt() != 1)
            throw new IllegalArgumentException("Expected a single-piece jigsaw for " + id);
        var pool = new Identifier(config.get("start_pool").getAsString());
        var options = new ArrayList<Piece>();
        for (var row : data(world,"template_pool",pool).getAsJsonArray("elements")) {
            var entry = row.getAsJsonObject();
            var element = entry.getAsJsonObject("element");
            if (!"minecraft:single_pool_element".equals(element.get("element_type").getAsString())
                    || !"minecraft:empty".equals(element.get("processors").getAsString())
                    || !"rigid".equals(element.get("projection").getAsString()))
                throw new IllegalArgumentException("Unsupported placement rules in " + pool);
            var template = new Identifier(element.get("location").getAsString());
            options.add(new Piece(template, entry.get("weight").getAsInt()));
        }
        return new Plan(structure, options);
    }

    public boolean eligible(ServerWorld world, BlockPos pos) throws IOException {
        var structure = world.getRegistryManager().get(RegistryKeys.STRUCTURE).getOrThrow(net.minecraft.registry.RegistryKey.of(RegistryKeys.STRUCTURE, resolve(world).structure()));
        return structure.getValidBiomes().contains(world.getBiome(pos));
    }

    /** Explicit placement only. No callback fires on chunk load, and this never spawns a party. */
    public boolean place(ServerWorld world, BlockPos origin, BlockRotation rotation, long seed) throws IOException {
        var template = world.getStructureTemplateManager().getTemplate(resolve(world).choose(seed)).orElseThrow();
        var settings = new StructurePlacementData().setRotation(rotation).setRandom(Random.create(seed));
        return template.place(world, origin, origin, settings, Random.create(seed), 2);
    }
}
