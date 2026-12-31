// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import net.minecraft.block.Blocks;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;
import net.minecraft.world.World;

final class TeleportationWand extends Item {
    private static final boolean RESTORED = !System.getenv().getOrDefault("CONTENT_FORGE_RECOVERY", "").isBlank();
    private static final int RANGE = RESTORED ? 30 : 32;
    private static final int XP_COST = 4;
    TeleportationWand() { super(new Settings().maxCount(1)); }

    @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        var stack = user.getStackInHand(hand);
        if (world.isClient) return TypedActionResult.success(stack);
        if (!(user instanceof ServerPlayerEntity player) || !player.isAlive() || player.isSpectator()
                || player.hasVehicle() || player.isSleeping() || player.getItemCooldownManager().isCoolingDown(this))
            return TypedActionResult.fail(stack);
        Vec3d target = landing(world, player);
        if (target == null) {
            player.sendMessage(Text.literal("Aim at a clear, solid floor within " + RANGE + " blocks"), true);
            return TypedActionResult.fail(stack);
        }
        ItemStack pearl = player.getInventory().main.stream().filter(s -> s.isOf(Items.ENDER_PEARL) && !s.isEmpty())
            .findFirst().orElse(player.getOffHandStack());
        // The saved pack uses XP points, independent of the legacy item's RF tag.
        if (RESTORED && !player.isCreative() && player.experienceLevel == 0
                && Math.round(player.experienceProgress * player.getNextLevelExperience()) < XP_COST) {
            player.sendMessage(Text.literal("Teleportation requires 4 XP points"), true);
            return TypedActionResult.fail(stack);
        }
        if (!RESTORED && !player.isCreative() && (!pearl.isOf(Items.ENDER_PEARL) || pearl.isEmpty())) {
            player.sendMessage(Text.literal("Teleportation requires one ender pearl"), true);
            return TypedActionResult.fail(stack);
        }
        player.requestTeleport(target.x, target.y, target.z);
        player.setVelocity(Vec3d.ZERO);
        player.velocityModified = true;
        player.fallDistance = 0;
        if (!player.isCreative()) {
            if (RESTORED) {
                player.addExperience(-XP_COST);
                // Normalize fractional level progress after subtraction so XP commands and the HUD agree.
                player.setExperiencePoints(Math.round(player.experienceProgress * player.getNextLevelExperience()));
            }
            else pearl.decrement(1);
        }
        player.getItemCooldownManager().set(this, 40);
        world.playSound(null, player.getBlockPos(), SoundEvents.ENTITY_ENDERMAN_TELEPORT, SoundCategory.PLAYERS, 0.7f, 1.1f);
        return TypedActionResult.success(stack);
    }

    private static Vec3d landing(World world, ServerPlayerEntity player) {
        var eye = player.getEyePos();
        var step = player.getRotationVec(1);
        // Check each short segment before raycasting so a click never loads distant terrain.
        for (int i = 0; i < RANGE; i++) {
            var start = eye.add(step.multiply(i));
            var end = start.add(step);
            var segment = new Box(start, end).expand(0.001);
            if (!world.isRegionLoaded(BlockPos.ofFloored(segment.minX, segment.minY, segment.minZ),
                    BlockPos.ofFloored(segment.maxX, segment.maxY, segment.maxZ))) return null;
            var hit = world.raycast(new RaycastContext(start, end, RaycastContext.ShapeType.COLLIDER,
                RaycastContext.FluidHandling.ANY, player));
            if (hit.getType() == HitResult.Type.MISS) continue;
            if (hit.getSide() != Direction.UP) return null;
            var pos = hit.getBlockPos();
            var floor = world.getBlockState(pos);
            if (!floor.isFullCube(world, pos) || !floor.getFluidState().isEmpty() || floor.isOf(Blocks.MAGMA_BLOCK)
                    || floor.isOf(Blocks.CACTUS) || floor.isOf(Blocks.POWDER_SNOW)) return null;
            var feet = pos.up();
            var dest = Vec3d.ofBottomCenter(feet);
            var box = new Box(dest.x - 0.3, dest.y, dest.z - 0.3, dest.x + 0.3, dest.y + 1.8, dest.z + 0.3);
            if (world.isOutOfHeightLimit(feet.up()) || !world.getWorldBorder().contains(feet)
                    || !world.isAir(feet) || !world.isAir(feet.up()) || !world.isSpaceEmpty(player, box)
                    || !world.getOtherEntities(player, box).isEmpty() || player.squaredDistanceTo(dest) > RANGE * RANGE
                    || player.getBlockPos().equals(feet)) return null;
            return dest;
        }
        return null;
    }
}
