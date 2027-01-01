package forge.sevenkettles.mixin;

import forge.sevenkettles.CrownProtection;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(LivingEntity.class)
abstract class LivingEntityMixin {
    @Inject(method = "addEffect(Lnet/minecraft/world/effect/MobEffectInstance;Lnet/minecraft/world/entity/Entity;)Z",
            at = @At("HEAD"), cancellable = true)
    private void sevenKettlesAbsorbBrew(MobEffectInstance effect, Entity source, CallbackInfoReturnable<Boolean> result) {
        if ((Object) this instanceof ServerPlayer player && CrownProtection.absorb(player, effect, source)) {
            result.setReturnValue(false);
        }
    }
}
