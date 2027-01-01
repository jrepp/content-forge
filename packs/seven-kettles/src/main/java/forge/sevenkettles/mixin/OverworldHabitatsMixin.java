package forge.sevenkettles.mixin;

import com.mojang.datafixers.util.Pair;
import java.util.ArrayList;
import net.minecraft.core.Holder;
import net.minecraft.core.HolderGetter;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.biome.Biomes;
import net.minecraft.world.level.biome.Climate.Parameter;
import net.minecraft.world.level.biome.Climate.ParameterList;
import net.minecraft.world.level.biome.Climate.ParameterPoint;
import net.minecraft.world.level.biome.MultiNoiseBiomeSourceParameterList;
import net.minecraft.world.level.biome.MultiNoiseBiomeSourceParameterList.Preset;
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
    private ParameterList<Holder<Biome>> parameters;

    @Inject(method = "<init>", at = @At("RETURN"))
    private void sevenKettlesHabitats(Preset preset, HolderGetter<Biome> biomes, CallbackInfo callback) {
        if (!Preset.OVERWORLD.equals(preset)) return;
        var swamp = biomes.get(sevenKettlesBiome("desecrated_swamp"));
        var mountain = biomes.get(sevenKettlesBiome("lonely_mountain"));
        var farm = biomes.get(sevenKettlesBiome("goat_farm"));
        // Built-in registry bootstrap can run before the pack's data registries exist.
        if (swamp.isEmpty() || mountain.isEmpty() || farm.isEmpty()) return;

        var habitats = new ArrayList<Pair<ParameterPoint, Holder<Biome>>>();
        for (var entry : parameters.values()) {
            var original = entry.getSecond();
            var climate = entry.getFirst();
            Holder<Biome> replacement;
            if (original.is(Biomes.SWAMP)) {
                replacement = swamp.get();
            } else if (original.is(Biomes.JAGGED_PEAKS)) {
                replacement = mountain.get();
            } else if (original.is(Biomes.MEADOW)) {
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
            habitats.add(Pair.of(sevenKettlesTemperature(climate, new Parameter(temperature.min(), split)), original));
            habitats.add(Pair.of(sevenKettlesTemperature(climate, new Parameter(split + 1, temperature.max())), replacement));
        }
        parameters = new ParameterList<>(habitats);
    }

    @Unique
    private static ResourceKey<Biome> sevenKettlesBiome(String path) {
        return ResourceKey.create(Registries.BIOME, new ResourceLocation("seven_kettles", path));
    }

    @Unique
    private static ParameterPoint sevenKettlesTemperature(ParameterPoint climate, Parameter temperature) {
        return new ParameterPoint(temperature, climate.humidity(), climate.continentalness(), climate.erosion(),
                climate.depth(), climate.weirdness(), climate.offset());
    }
}
