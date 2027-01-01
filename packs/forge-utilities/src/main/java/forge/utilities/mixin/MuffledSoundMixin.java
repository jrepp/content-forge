// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.mixin;

import forge.utilities.cyclic.SimpleBlocks;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Cyclic muffled sounds on the client. This covers the sounds that the server sends. */
@Mixin(ServerLevel.class)
abstract class MuffledSoundMixin {
    @ModifyVariable(method = "playSeededSound(Lnet/minecraft/world/entity/player/Player;DDDLnet/minecraft/core/Holder;Lnet/minecraft/sounds/SoundSource;FFJ)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float forgeUtilities$muffle(float volume, Player except, double x, double y, double z) {
        return SimpleBlocks.muffle((ServerLevel) (Object) this, x, y, z, volume);
    }

    @ModifyVariable(method = "playSeededSound(Lnet/minecraft/world/entity/player/Player;Lnet/minecraft/world/entity/Entity;Lnet/minecraft/core/Holder;Lnet/minecraft/sounds/SoundSource;FFJ)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float forgeUtilities$muffleEntity(float volume, Player except, Entity entity) {
        return SimpleBlocks.muffle((ServerLevel) (Object) this, entity.getX(), entity.getY(), entity.getZ(), volume);
    }
}
