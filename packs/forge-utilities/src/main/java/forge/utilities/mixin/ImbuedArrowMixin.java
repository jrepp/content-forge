// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.mixin;

import forge.utilities.cyclic.ImbueStation;
import net.minecraft.entity.projectile.PersistentProjectileEntity;
import net.minecraft.util.hit.EntityHitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PersistentProjectileEntity.class)
abstract class ImbuedArrowMixin {
    @Inject(method = "onEntityHit", at = @At("HEAD"))
    private void forgeUtilities$strike(EntityHitResult hit, CallbackInfo callback) {
        ImbueStation.strike((PersistentProjectileEntity) (Object) this, hit.getEntity());
    }
}
