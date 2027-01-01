package forge.ashenwinter;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricDefaultAttributeRegistry;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricEntityTypeBuilder;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.EntityDimensions;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.SpawnEggItem;

public final class AshenWinter implements ModInitializer {
    public static final String MOD_ID = "ashen_winter";

    public static final EntityType<AshRegent> ASH_REGENT = Registry.register(
            BuiltInRegistries.ENTITY_TYPE, id("ash_regent"),
            FabricEntityTypeBuilder.create(MobCategory.MONSTER, AshRegent::new)
                    .dimensions(EntityDimensions.fixed(1.75f, 3.6f))
                    .trackRangeBlocks(80)
                    .build());

    public static final EntityType<ShadowFireball> SHADOW_FIREBALL = Registry.register(
            BuiltInRegistries.ENTITY_TYPE, id("shadow_fireball"),
            FabricEntityTypeBuilder.<ShadowFireball>create(MobCategory.MISC, ShadowFireball::new)
                    .dimensions(EntityDimensions.fixed(1.4f, 1.4f))
                    .trackRangeBlocks(80)
                    .trackedUpdateRate(2)
                    .build());

    public static final EntityType<Raven> RAVEN = Registry.register(
            BuiltInRegistries.ENTITY_TYPE, id("raven"),
            FabricEntityTypeBuilder.create(MobCategory.CREATURE, Raven::new)
                    .dimensions(EntityDimensions.fixed(0.55f, 0.62f))
                    .trackRangeBlocks(64)
                    .build());

    public static final EntityType<FrostScorpion> FROST_SCORPION = Registry.register(
            BuiltInRegistries.ENTITY_TYPE, id("frost_scorpion"),
            FabricEntityTypeBuilder.create(MobCategory.AMBIENT, FrostScorpion::new)
                    .dimensions(EntityDimensions.fixed(0.8f, 0.46f))
                    .trackRangeBlocks(48)
                    .build());

    @Override
    public void onInitialize() {
        FabricDefaultAttributeRegistry.register(ASH_REGENT, AshRegent.createAttributes());
        FabricDefaultAttributeRegistry.register(RAVEN, Raven.createAttributes());
        FabricDefaultAttributeRegistry.register(FROST_SCORPION, FrostScorpion.createAttributes());
        Item egg = Registry.register(BuiltInRegistries.ITEM, id("ash_regent_spawn_egg"),
                new SpawnEggItem(ASH_REGENT, 0x221B28, 0xB1573A, new Item.Properties()));
        ItemGroupEvents.modifyEntriesEvent(CreativeModeTabs.SPAWN_EGGS).register(entries -> entries.accept(egg));
    }

    static ResourceLocation id(String path) {
        return new ResourceLocation(MOD_ID, path);
    }
}
