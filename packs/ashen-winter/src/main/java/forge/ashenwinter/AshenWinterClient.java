package forge.ashenwinter;

import com.mojang.blaze3d.vertex.PoseStack;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.rendering.v1.EntityRendererRegistry;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.client.renderer.entity.NoopRenderer;
import net.minecraft.resources.ResourceLocation;
import software.bernie.geckolib.model.GeoModel;
import software.bernie.geckolib.renderer.GeoEntityRenderer;

public final class AshenWinterClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        EntityRendererRegistry.register(AshenWinter.ASH_REGENT, AshRegentRenderer::new);
        EntityRendererRegistry.register(AshenWinter.SHADOW_FIREBALL, NoopRenderer::new);
        EntityRendererRegistry.register(AshenWinter.RAVEN,
                context -> new WildlifeRenderer<Raven>(context, "raven", 0.22f));
        EntityRendererRegistry.register(AshenWinter.FROST_SCORPION,
                context -> new WildlifeRenderer<FrostScorpion>(context, "frost_scorpion", 0.32f));
    }

    private static final class AshRegentRenderer extends GeoEntityRenderer<AshRegent> {
        AshRegentRenderer(EntityRendererProvider.Context context) {
            super(context, new AshRegentModel());
            shadowRadius = 0.95f;
        }

        @Override
        protected void applyRotations(AshRegent regent, PoseStack matrices, float age, float yaw, float tickDelta) {
            // The authored rig faces positive Z at zero yaw.
            super.applyRotations(regent, matrices, age, yaw + 180, tickDelta);
        }
    }

    private static final class AshRegentModel extends GeoModel<AshRegent> {
        @Override
        public ResourceLocation getModelResource(AshRegent regent) {
            return AshenWinter.id("geo/ash_regent.geo.json");
        }

        @Override
        public ResourceLocation getTextureResource(AshRegent regent) {
            return AshenWinter.id("textures/entity/ash_regent.png");
        }

        @Override
        public ResourceLocation getAnimationResource(AshRegent regent) {
            return AshenWinter.id("animations/ash_regent.animation.json");
        }
    }

    private static final class WildlifeRenderer<T extends WinterWildlife> extends GeoEntityRenderer<T> {
        WildlifeRenderer(EntityRendererProvider.Context context, String model, float shadow) {
            super(context, new WildlifeModel<T>(model));
            shadowRadius = shadow;
        }

        @Override
        protected void applyRotations(T wildlife, PoseStack matrices, float age, float yaw, float tickDelta) {
            super.applyRotations(wildlife, matrices, age, yaw + 180, tickDelta);
        }
    }

    private static final class WildlifeModel<T extends WinterWildlife> extends GeoModel<T> {
        private final ResourceLocation geometry;
        private final ResourceLocation texture;
        private final ResourceLocation animations;

        WildlifeModel(String name) {
            geometry = AshenWinter.id("geo/" + name + ".geo.json");
            texture = AshenWinter.id("textures/entity/" + name + ".png");
            animations = AshenWinter.id("animations/" + name + ".animation.json");
        }

        @Override
        public ResourceLocation getModelResource(T wildlife) {
            return geometry;
        }

        @Override
        public ResourceLocation getTextureResource(T wildlife) {
            return texture;
        }

        @Override
        public ResourceLocation getAnimationResource(T wildlife) {
            return animations;
        }
    }
}
