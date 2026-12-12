package forge.sevenkettles.mixin;

import forge.sevenkettles.CrownProtection;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.server.network.ServerPlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(LivingEntity.class)
abstract class LivingEntityMixin {
    @Inject(method = "addStatusEffect(Lnet/minecraft/entity/effect/StatusEffectInstance;Lnet/minecraft/entity/Entity;)Z",
            at = @At("HEAD"), cancellable = true)
    private void sevenKettlesAbsorbBrew(StatusEffectInstance effect, Entity source, CallbackInfoReturnable<Boolean> result) {
        if ((Object) this instanceof ServerPlayerEntity player && CrownProtection.absorb(player, effect, source)) {
            result.setReturnValue(false);
        }
    }
}
