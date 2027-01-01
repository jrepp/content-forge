// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.mixin;

import forge.utilities.cyclic.SimpleBlocks;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.server.world.ServerWorld;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Cyclic muffled sounds on the client. This covers the sounds that the server sends. */
@Mixin(ServerWorld.class)
abstract class MuffledSoundMixin {
    @ModifyVariable(method = "playSound", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float forgeUtilities$muffle(float volume, PlayerEntity except, double x, double y, double z) {
        return SimpleBlocks.muffle((ServerWorld) (Object) this, x, y, z, volume);
    }

    @ModifyVariable(method = "playSoundFromEntity", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float forgeUtilities$muffleEntity(float volume, PlayerEntity except, Entity entity) {
        return SimpleBlocks.muffle((ServerWorld) (Object) this, entity.getX(), entity.getY(), entity.getZ(), volume);
    }
}
