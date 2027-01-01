package forge.kit;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings;

/** A single-piece jigsaw site. The caller chooses an origin, validates terrain and reserves the footprint. */
public record Site(ResourceLocation id) {
    public record Piece(ResourceLocation template, int weight) {
        public Piece {
            if (weight < 1 || weight > 150) throw new IllegalArgumentException("Invalid weight for " + template);
        }
    }

    private JsonObject data(ServerLevel world, String folder, ResourceLocation key) throws IOException {
        var file = new ResourceLocation(key.getNamespace(), "worldgen/" + folder + "/" + key.getPath() + ".json");
        try (var reader = world.getServer().getResourceManager().getResourceOrThrow(file).openAsReader()) {
            return JsonParser.parseReader(reader).getAsJsonObject();
        }
    }

    public record Plan(ResourceLocation structure, List<Piece> pieces) {
        public Plan {
            pieces = List.copyOf(pieces);
            if (pieces.isEmpty() || pieces.size() > 128) throw new IllegalArgumentException("Invalid pool for " + structure);
        }
        public ResourceLocation choose(long seed) {
            int ticket = RandomSource.create(seed).nextInt(pieces.stream().mapToInt(Piece::weight).sum());
            for (var piece : pieces) if ((ticket -= piece.weight()) < 0) return piece.template();
            throw new IllegalStateException("Invalid pool weights");
        }
    }

    /** Read on demand so a Content Forge worldgen export can change weights and templates. */
    public Plan resolve(ServerLevel world) throws IOException {
        var structures = data(world,"structure_set",id).getAsJsonArray("structures");
        if (structures.size() != 1) throw new IllegalArgumentException("Expected a single structure for " + id);
        var structure = new ResourceLocation(structures.get(0).getAsJsonObject().get("structure").getAsString());
        var config = data(world,"structure",structure);
        if (!"minecraft:jigsaw".equals(config.get("type").getAsString()) || config.get("size").getAsInt() != 1)
            throw new IllegalArgumentException("Expected a single-piece jigsaw for " + id);
        var pool = new ResourceLocation(config.get("start_pool").getAsString());
        var options = new ArrayList<Piece>();
        for (var row : data(world,"template_pool",pool).getAsJsonArray("elements")) {
            var entry = row.getAsJsonObject();
            var element = entry.getAsJsonObject("element");
            if (!"minecraft:single_pool_element".equals(element.get("element_type").getAsString())
                    || !"minecraft:empty".equals(element.get("processors").getAsString())
                    || !"rigid".equals(element.get("projection").getAsString()))
                throw new IllegalArgumentException("Unsupported placement rules in " + pool);
            var template = new ResourceLocation(element.get("location").getAsString());
            options.add(new Piece(template, entry.get("weight").getAsInt()));
        }
        return new Plan(structure, options);
    }

    public boolean eligible(ServerLevel world, BlockPos pos) throws IOException {
        var structure = world.registryAccess().registryOrThrow(Registries.STRUCTURE).getOrThrow(net.minecraft.resources.ResourceKey.create(Registries.STRUCTURE, resolve(world).structure()));
        return structure.biomes().contains(world.getBiome(pos));
    }

    /** Explicit placement only. No callback fires on chunk load, and this never spawns a party. */
    public boolean place(ServerLevel world, BlockPos origin, Rotation rotation, long seed) throws IOException {
        var template = world.getStructureManager().get(resolve(world).choose(seed)).orElseThrow();
        var settings = new StructurePlaceSettings().setRotation(rotation).setRandom(RandomSource.create(seed));
        return template.placeInWorld(world, origin, origin, settings, RandomSource.create(seed), 2);
    }
}
