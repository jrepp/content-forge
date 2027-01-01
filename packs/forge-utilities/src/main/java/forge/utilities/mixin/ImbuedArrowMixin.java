// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.mixin;

import forge.utilities.cyclic.ImbueStation;
import net.minecraft.world.entity.projectile.AbstractArrow;
import net.minecraft.world.phys.EntityHitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(AbstractArrow.class)
abstract class ImbuedArrowMixin {
    @Inject(method = "onHitEntity", at = @At("HEAD"))
    private void forgeUtilities$strike(EntityHitResult hit, CallbackInfo callback) {
        ImbueStation.strike((AbstractArrow) (Object) this, hit.getEntity());
    }
}
