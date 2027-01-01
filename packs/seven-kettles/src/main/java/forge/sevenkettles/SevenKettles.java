package forge.sevenkettles;

import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricDefaultAttributeRegistry;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.item.ArmorItem;
import net.minecraft.world.item.ArmorMaterials;
import net.minecraft.world.item.Item;

public final class SevenKettles implements ModInitializer {
    static final Map<Tier, EntityType<CourtWitch>> TYPES = new EnumMap<>(Tier.class);
    static final Map<String, Item> ITEMS = new LinkedHashMap<>();

    static ResourceLocation id(String path) {
        return new ResourceLocation("seven_kettles", path);
    }

    @Override
    public void onInitialize() {
        for (Tier tier : Tier.values()) {
            var type = Registry.register(BuiltInRegistries.ENTITY_TYPE, id(tier.id),
                    EntityType.Builder.<CourtWitch>of((entityType, world) ->
                                    new CourtWitch(entityType, world, tier), MobCategory.MONSTER)
                            .sized(tier == Tier.MIDNIGHT ? 2.4f : 0.75f, tier.height)
                            .clientTrackingRange(10).noSummon().noSave().build(id(tier.id).toString()));
            TYPES.put(tier, type);
            forge.kit.KitPlatform.behavior(type, CourtWitch::tickEncounter);
            FabricDefaultAttributeRegistry.register(type, CourtWitch.attributes(tier));
            if (!tier.harvest.isEmpty()) registerItem(tier.harvest, new Item(new Item.Properties()));
            if (!tier.counter.isEmpty()) registerItem(tier.counter, new Item(new Item.Properties().stacksTo(1)));
        }
        registerItem("midnight_crown", new ArmorItem(ArmorMaterials.GOLD, ArmorItem.Type.HELMET,
                new Item.Properties().stacksTo(1)));
        registerItem("everfull_kettle", new EverfullKettle());
        forge.kit.KitPlatform.sites("seven_kettles", "witch_hut", "tallow_aunt_hut", "briar_midwife_hut",
                "glass_widow_hut", "bellweather_hut", "housewalker_hut", "mother_midnight_hut", "blood_court");
        CabinKit.register();
        WitchHall.register();
        Dojo.register();
        Dojo.registerCounters();
        TemporaryCourt.register();
        DojoProtocol.register();
    }

    private static void registerItem(String path, Item item) {
        ITEMS.put(path, Registry.register(BuiltInRegistries.ITEM, id(path), item));
    }
}
