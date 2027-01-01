package forge.lanternroad;

import net.fabricmc.api.ModInitializer;
import net.minecraft.resources.ResourceLocation;

public final class LanternRoad implements ModInitializer {
    public static ResourceLocation id(String path) { return new ResourceLocation("lantern_road", path); }

    @Override
    public void onInitialize() {
        Company.register();
        CroftBlocks.register();
        forge.kit.KitPlatform.population(id("company"), Company::spawnParty);
        forge.kit.KitPlatform.sites("lantern_road", "brackenbank_home", "copperkettle_inn", "aldersluice_mill");
    }
}
