// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

final class TeleportationWand extends Item {
    private static final boolean RESTORED = !System.getenv().getOrDefault("CONTENT_FORGE_RECOVERY", "").isBlank();
    private static final int RANGE = RESTORED ? 30 : 32;
    private static final int XP_COST = 4;
    TeleportationWand() { super(new Properties().stacksTo(1)); }

    @Override public InteractionResultHolder<ItemStack> use(Level world, Player user, InteractionHand hand) {
        var stack = user.getItemInHand(hand);
        if (world.isClientSide) return InteractionResultHolder.success(stack);
        if (!(user instanceof ServerPlayer player) || !player.isAlive() || player.isSpectator()
                || player.isPassenger() || player.isSleeping() || player.getCooldowns().isOnCooldown(this))
            return InteractionResultHolder.fail(stack);
        Vec3 target = landing(world, player);
        if (target == null) {
            player.displayClientMessage(Component.literal("Aim at a clear, solid floor within " + RANGE + " blocks"), true);
            return InteractionResultHolder.fail(stack);
        }
        ItemStack pearl = player.getInventory().items.stream().filter(s -> s.is(Items.ENDER_PEARL) && !s.isEmpty())
            .findFirst().orElse(player.getOffhandItem());
        // The saved pack uses XP points, independent of the legacy item's RF tag.
        if (RESTORED && !player.isCreative() && player.experienceLevel == 0
                && Math.round(player.experienceProgress * player.getXpNeededForNextLevel()) < XP_COST) {
            player.displayClientMessage(Component.literal("Teleportation requires 4 XP points"), true);
            return InteractionResultHolder.fail(stack);
        }
        if (!RESTORED && !player.isCreative() && (!pearl.is(Items.ENDER_PEARL) || pearl.isEmpty())) {
            player.displayClientMessage(Component.literal("Teleportation requires one ender pearl"), true);
            return InteractionResultHolder.fail(stack);
        }
        player.teleportTo(target.x, target.y, target.z);
        player.setDeltaMovement(Vec3.ZERO);
        player.hurtMarked = true;
        player.fallDistance = 0;
        if (!player.isCreative()) {
            if (RESTORED) {
                player.giveExperiencePoints(-XP_COST);
                // Normalize fractional level progress after subtraction so XP commands and the HUD agree.
                player.setExperiencePoints(Math.round(player.experienceProgress * player.getXpNeededForNextLevel()));
            }
            else pearl.shrink(1);
        }
        player.getCooldowns().addCooldown(this, 40);
        world.playSound(null, player.blockPosition(), SoundEvents.ENDERMAN_TELEPORT, SoundSource.PLAYERS, 0.7f, 1.1f);
        return InteractionResultHolder.success(stack);
    }

    private static Vec3 landing(Level world, ServerPlayer player) {
        var eye = player.getEyePosition();
        var step = player.getViewVector(1);
        // Check each short segment before raycasting so a click never loads distant terrain.
        for (int i = 0; i < RANGE; i++) {
            var start = eye.add(step.scale(i));
            var end = start.add(step);
            var segment = new AABB(start, end).inflate(0.001);
            if (!world.hasChunksAt(BlockPos.containing(segment.minX, segment.minY, segment.minZ),
                    BlockPos.containing(segment.maxX, segment.maxY, segment.maxZ))) return null;
            var hit = world.clip(new ClipContext(start, end, ClipContext.Block.COLLIDER,
                ClipContext.Fluid.ANY, player));
            if (hit.getType() == HitResult.Type.MISS) continue;
            if (hit.getDirection() != Direction.UP) return null;
            var pos = hit.getBlockPos();
            var floor = world.getBlockState(pos);
            if (!floor.isCollisionShapeFullBlock(world, pos) || !floor.getFluidState().isEmpty() || floor.is(Blocks.MAGMA_BLOCK)
                    || floor.is(Blocks.CACTUS) || floor.is(Blocks.POWDER_SNOW)) return null;
            var feet = pos.above();
            var dest = Vec3.atBottomCenterOf(feet);
            var box = new AABB(dest.x - 0.3, dest.y, dest.z - 0.3, dest.x + 0.3, dest.y + 1.8, dest.z + 0.3);
            if (world.isOutsideBuildHeight(feet.above()) || !world.getWorldBorder().isWithinBounds(feet)
                    || !world.isEmptyBlock(feet) || !world.isEmptyBlock(feet.above()) || !world.noCollision(player, box)
                    || !world.getEntities(player, box).isEmpty() || player.distanceToSqr(dest) > RANGE * RANGE
                    || player.blockPosition().equals(feet)) return null;
            return dest;
        }
        return null;
    }
}
