package forge.sevenkettles.mixin;

import com.mojang.datafixers.util.Pair;
import java.util.ArrayList;
import net.minecraft.registry.RegistryEntryLookup;
import net.minecraft.registry.RegistryKey;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.registry.entry.RegistryEntry;
import net.minecraft.util.Identifier;
import net.minecraft.world.biome.Biome;
import net.minecraft.world.biome.BiomeKeys;
import net.minecraft.world.biome.source.MultiNoiseBiomeSourceParameterList;
import net.minecraft.world.biome.source.MultiNoiseBiomeSourceParameterList.Preset;
import net.minecraft.world.biome.source.util.MultiNoiseUtil.Entries;
import net.minecraft.world.biome.source.util.MultiNoiseUtil.NoiseHypercube;
import net.minecraft.world.biome.source.util.MultiNoiseUtil.ParameterRange;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MultiNoiseBiomeSourceParameterList.class)
abstract class OverworldHabitatsMixin {
    @Shadow @Final @Mutable
    private Entries<RegistryEntry<Biome>> entries;

    @Inject(method = "<init>", at = @At("RETURN"))
    private void sevenKettlesHabitats(Preset preset, RegistryEntryLookup<Biome> biomes, CallbackInfo callback) {
        if (!Preset.OVERWORLD.equals(preset)) return;
        var swamp = biomes.getOptional(sevenKettlesBiome("desecrated_swamp"));
        var mountain = biomes.getOptional(sevenKettlesBiome("lonely_mountain"));
        var farm = biomes.getOptional(sevenKettlesBiome("goat_farm"));
        // Built-in registry bootstrap can run before the pack's data registries exist.
        if (swamp.isEmpty() || mountain.isEmpty() || farm.isEmpty()) return;

        var habitats = new ArrayList<Pair<NoiseHypercube, RegistryEntry<Biome>>>();
        for (var entry : entries.getEntries()) {
            var original = entry.getSecond();
            var climate = entry.getFirst();
            RegistryEntry<Biome> replacement;
            if (original.matchesKey(BiomeKeys.SWAMP)) {
                replacement = swamp.get();
            } else if (original.matchesKey(BiomeKeys.JAGGED_PEAKS)) {
                replacement = mountain.get();
            } else if (original.matchesKey(BiomeKeys.MEADOW)) {
                replacement = farm.get();
            } else {
                habitats.add(entry);
                continue;
            }
            // Keep the lower two thirds of each vanilla temperature band. The matching
            // humidity, terrain, depth and other parameters keep each habitat in its niche.
            var temperature = climate.temperature();
            long split = temperature.min() + (temperature.max() - temperature.min()) * 2 / 3;
            if (split == temperature.max()) {
                habitats.add(entry);
                continue;
            }
            habitats.add(Pair.of(sevenKettlesTemperature(climate, new ParameterRange(temperature.min(), split)), original));
            habitats.add(Pair.of(sevenKettlesTemperature(climate, new ParameterRange(split + 1, temperature.max())), replacement));
        }
        entries = new Entries<>(habitats);
    }

    @Unique
    private static RegistryKey<Biome> sevenKettlesBiome(String path) {
        return RegistryKey.of(RegistryKeys.BIOME, new Identifier("seven_kettles", path));
    }

    @Unique
    private static NoiseHypercube sevenKettlesTemperature(NoiseHypercube climate, ParameterRange temperature) {
        return new NoiseHypercube(temperature, climate.humidity(), climate.continentalness(), climate.erosion(),
                climate.depth(), climate.weirdness(), climate.offset());
    }
}
