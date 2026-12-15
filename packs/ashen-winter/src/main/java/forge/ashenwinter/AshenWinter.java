package forge.ashenwinter;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricDefaultAttributeRegistry;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricEntityTypeBuilder;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.SpawnGroup;
import net.minecraft.entity.EntityDimensions;
import net.minecraft.item.Item;
import net.minecraft.item.ItemGroups;
import net.minecraft.item.SpawnEggItem;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;

public final class AshenWinter implements ModInitializer {
    public static final String MOD_ID = "ashen_winter";

    public static final EntityType<AshRegent> ASH_REGENT = Registry.register(
            Registries.ENTITY_TYPE, id("ash_regent"),
            FabricEntityTypeBuilder.create(SpawnGroup.MONSTER, AshRegent::new)
                    .dimensions(EntityDimensions.fixed(1.75f, 3.6f))
                    .trackRangeBlocks(80)
                    .build());

    public static final EntityType<ShadowFireball> SHADOW_FIREBALL = Registry.register(
            Registries.ENTITY_TYPE, id("shadow_fireball"),
            FabricEntityTypeBuilder.<ShadowFireball>create(SpawnGroup.MISC, ShadowFireball::new)
                    .dimensions(EntityDimensions.fixed(1.4f, 1.4f))
                    .trackRangeBlocks(80)
                    .trackedUpdateRate(2)
                    .build());

    public static final EntityType<Raven> RAVEN = Registry.register(
            Registries.ENTITY_TYPE, id("raven"),
            FabricEntityTypeBuilder.create(SpawnGroup.CREATURE, Raven::new)
                    .dimensions(EntityDimensions.fixed(0.55f, 0.62f))
                    .trackRangeBlocks(64)
                    .build());

    public static final EntityType<FrostScorpion> FROST_SCORPION = Registry.register(
            Registries.ENTITY_TYPE, id("frost_scorpion"),
            FabricEntityTypeBuilder.create(SpawnGroup.AMBIENT, FrostScorpion::new)
                    .dimensions(EntityDimensions.fixed(0.8f, 0.46f))
                    .trackRangeBlocks(48)
                    .build());

    @Override
    public void onInitialize() {
        FabricDefaultAttributeRegistry.register(ASH_REGENT, AshRegent.createAttributes());
        FabricDefaultAttributeRegistry.register(RAVEN, Raven.createAttributes());
        FabricDefaultAttributeRegistry.register(FROST_SCORPION, FrostScorpion.createAttributes());
        Item egg = Registry.register(Registries.ITEM, id("ash_regent_spawn_egg"),
                new SpawnEggItem(ASH_REGENT, 0x221B28, 0xB1573A, new Item.Settings()));
        ItemGroupEvents.modifyEntriesEvent(ItemGroups.SPAWN_EGGS).register(entries -> entries.add(egg));
    }

    static Identifier id(String path) {
        return new Identifier(MOD_ID, path);
    }
}
