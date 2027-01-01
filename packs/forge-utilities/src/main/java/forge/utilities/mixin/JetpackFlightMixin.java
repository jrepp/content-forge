// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.mixin;

import forge.utilities.Jetpack;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ServerGamePacketListenerImpl.class)
abstract class JetpackFlightMixin {
    @Shadow public ServerPlayer player;
    @Shadow private boolean clientIsFloating;

    // Only a server-confirmed burn on the preceding tick accounts for suspended movement.
    @Inject(method = "tick", at = @At("HEAD"))
    private void forgeUtilities$poweredFlight(CallbackInfo callback) {
        if (Jetpack.powered(player)) clientIsFloating = false;
    }
}
