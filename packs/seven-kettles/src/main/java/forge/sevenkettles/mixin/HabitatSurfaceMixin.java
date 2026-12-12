package forge.sevenkettles.mixin;

import java.util.Arrays;
import net.minecraft.registry.RegistryKey;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.util.Identifier;
import net.minecraft.world.biome.Biome;
import net.minecraft.world.biome.BiomeKeys;
import net.minecraft.world.gen.surfacebuilder.VanillaSurfaceRules;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;

@Mixin(VanillaSurfaceRules.class)
abstract class HabitatSurfaceMixin {
    @ModifyArg(method = "createDefaultRule", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/gen/surfacebuilder/MaterialRules;biome([Lnet/minecraft/registry/RegistryKey;)Lnet/minecraft/world/gen/surfacebuilder/MaterialRules$MaterialCondition;"))
    private static RegistryKey<Biome>[] sevenKettlesSurfaces(RegistryKey<Biome>[] biomes) {
        // Teach the vanilla checks about the related biomes. This preserves swamp
        // surface water and jagged peak snow/stone without replacing the noise settings.
        var keys = Arrays.asList(biomes);
        if (keys.contains(BiomeKeys.SWAMP) || keys.contains(BiomeKeys.MANGROVE_SWAMP)) {
            var expanded = Arrays.copyOf(biomes, biomes.length + 1);
            expanded[biomes.length] = RegistryKey.of(RegistryKeys.BIOME, new Identifier("seven_kettles", "desecrated_swamp"));
            return expanded;
        }
        if (keys.contains(BiomeKeys.JAGGED_PEAKS)) {
            var expanded = Arrays.copyOf(biomes, biomes.length + 1);
            expanded[biomes.length] = RegistryKey.of(RegistryKeys.BIOME, new Identifier("seven_kettles", "lonely_mountain"));
            return expanded;
        }
        return biomes;
    }
}
