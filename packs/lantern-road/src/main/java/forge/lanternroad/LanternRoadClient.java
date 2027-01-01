package forge.lanternroad;

import com.mojang.blaze3d.vertex.PoseStack;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.rendering.v1.EntityRendererRegistry;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.resources.ResourceLocation;
import software.bernie.geckolib.model.GeoModel;
import software.bernie.geckolib.renderer.GeoEntityRenderer;

public final class LanternRoadClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Company.TYPES.forEach((role, type) -> EntityRendererRegistry.register(type,
                context -> new TravellerRenderer(context, role.width * .48f)));
    }

    private static final class TravellerRenderer extends GeoEntityRenderer<RoadMob> {
        TravellerRenderer(EntityRendererProvider.Context context, float radius) {
            super(context, new TravellerModel());
            shadowRadius = radius;
        }

        @Override
        protected void applyRotations(RoadMob mob, PoseStack matrices, float age, float yaw, float tickDelta) {
            // The authored rigs face positive Z at zero yaw.
            super.applyRotations(mob, matrices, age, yaw + 180, tickDelta);
        }

        @Override
        protected float getDeathMaxRotation(RoadMob mob) {
            return 0;
        }
    }

    private static final class TravellerModel extends GeoModel<RoadMob> {
        @Override
        public ResourceLocation getModelResource(RoadMob mob) {
            return LanternRoad.id("geo/" + mob.role.id + ".geo.json");
        }

        @Override
        public ResourceLocation getTextureResource(RoadMob mob) {
            return LanternRoad.id("textures/entity/" + mob.role.id + ".png");
        }

        @Override
        public ResourceLocation getAnimationResource(RoadMob mob) {
            return LanternRoad.id("animations/" + mob.role.id + ".animation.json");
        }
    }
}
