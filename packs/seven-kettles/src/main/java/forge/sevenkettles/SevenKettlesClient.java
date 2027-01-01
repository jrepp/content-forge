package forge.sevenkettles;

import net.fabricmc.api.ClientModInitializer;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import java.util.Arrays;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.fabricmc.fabric.api.client.rendering.v1.EntityRendererRegistry;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.resources.ResourceLocation;
import software.bernie.geckolib.cache.object.BakedGeoModel;
import software.bernie.geckolib.model.GeoModel;
import software.bernie.geckolib.renderer.GeoEntityRenderer;
import software.bernie.geckolib.renderer.layer.AutoGlowingGeoLayer;

public final class SevenKettlesClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        DojoCapture.register();
        byte[] expected = DojoProtocol.manifestProof();
        ClientPlayNetworking.registerGlobalReceiver(DojoProtocol.HELLO, (client, handler, buffer, sender) -> {
            byte[] received = new byte[expected.length];
            boolean validLength = buffer.readableBytes() == received.length;
            if (validLength) buffer.readBytes(received);
            boolean matches = validLength && Arrays.equals(expected, received);
            if (!matches) client.execute(() -> handler.getConnection().disconnect(
                    net.minecraft.network.chat.Component.literal("Seven Kettles content or tracked-data schema does not match the server.")));
        });
        SevenKettles.TYPES.forEach((tier, type) ->
                EntityRendererRegistry.register(type, context -> {
                    var renderer = new GeoEntityRenderer<>(context, new WitchModel());
                    return renderer.addRenderLayer(new AutoGlowingGeoLayer<>(renderer) {
                        @Override
                        public void render(PoseStack matrices, CourtWitch witch, BakedGeoModel model,
                                           RenderType baseLayer, MultiBufferSource buffers, VertexConsumer vertices,
                                           float tickDelta, int light, int overlay) {
                            ResourceLocation base = getTextureResource(witch);
                            ResourceLocation mask = base.withPath(path -> path.replaceFirst("\\.png$", "_glowmask.png"));
                            if (Minecraft.getInstance().getResourceManager().getResource(mask).isEmpty()) return;
                            super.render(matrices, witch, model, baseLayer, buffers, vertices, tickDelta, light, overlay);
                            DojoCapture.recordGlow(witch.tier.id, witch.level().getGameTime());
                        }
                    });
                }));
    }

    private static final class WitchModel extends GeoModel<CourtWitch> {
        @Override
        public ResourceLocation getModelResource(CourtWitch witch) {
            return SevenKettles.id("geo/" + witch.tier.id + ".geo.json");
        }

        @Override
        public ResourceLocation getTextureResource(CourtWitch witch) {
            return SevenKettles.id("textures/entity/" + witch.tier.id + ".png");
        }

        @Override
        public ResourceLocation getAnimationResource(CourtWitch witch) {
            return SevenKettles.id("animations/" + witch.tier.id + ".animation.json");
        }
    }
}
