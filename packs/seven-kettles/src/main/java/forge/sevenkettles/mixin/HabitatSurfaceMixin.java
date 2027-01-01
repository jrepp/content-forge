package forge.sevenkettles.mixin;

import java.util.Arrays;
import net.minecraft.core.registries.Registries;
import net.minecraft.data.worldgen.SurfaceRuleData;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.biome.Biomes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;

@Mixin(SurfaceRuleData.class)
abstract class HabitatSurfaceMixin {
    @ModifyArg(method = "overworldLike", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/level/levelgen/SurfaceRules;isBiome([Lnet/minecraft/resources/ResourceKey;)Lnet/minecraft/world/level/levelgen/SurfaceRules$ConditionSource;"))
    private static ResourceKey<Biome>[] sevenKettlesSurfaces(ResourceKey<Biome>[] biomes) {
        // Teach the vanilla checks about the related biomes. This preserves swamp
        // surface water and jagged peak snow/stone without replacing the noise settings.
        var keys = Arrays.asList(biomes);
        if (keys.contains(Biomes.SWAMP) || keys.contains(Biomes.MANGROVE_SWAMP)) {
            var expanded = Arrays.copyOf(biomes, biomes.length + 1);
            expanded[biomes.length] = ResourceKey.create(Registries.BIOME, new ResourceLocation("seven_kettles", "desecrated_swamp"));
            return expanded;
        }
        if (keys.contains(Biomes.JAGGED_PEAKS)) {
            var expanded = Arrays.copyOf(biomes, biomes.length + 1);
            expanded[biomes.length] = ResourceKey.create(Registries.BIOME, new ResourceLocation("seven_kettles", "lonely_mountain"));
            return expanded;
        }
        return biomes;
    }
}
