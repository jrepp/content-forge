package forge.lanternroad;

import net.fabricmc.api.ModInitializer;
import net.minecraft.util.Identifier;

public final class LanternRoad implements ModInitializer {
    public static Identifier id(String path) { return new Identifier("lantern_road", path); }

    @Override
    public void onInitialize() {
        Company.register();
        CroftBlocks.register();
        forge.kit.KitPlatform.population(id("company"), Company::spawnParty);
        forge.kit.KitPlatform.sites("lantern_road", "brackenbank_home", "copperkettle_inn", "aldersluice_mill");
    }
}
