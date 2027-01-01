// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Plate rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** The Aerial Faith Plate. Throws living things in a set direction. Its settings have the names Cyclic saved, in blocks and items. */
final class VectorPlate extends Machine {
    private int pitch = 45, yaw = 90, power = 60;
    private boolean sound = true;

    VectorPlate(BlockPos pos, BlockState state) { super(pos, state, 0); }

    void launch(LivingEntity entity) {
        entity.fallDistance = 0;
        if (!running() || entity.getY() - worldPosition.getY() > 0.0626 || entity.isSpectator() || entity.isPassenger()) return;
        if (sound) level.playSound(null, worldPosition, SoundEvents.FIREWORK_ROCKET_LAUNCH, SoundSource.BLOCKS, 0.5f, 1);
        if (pitch > 0) entity.teleportTo(worldPosition.getX() + 0.5, entity.getY(), worldPosition.getZ() + 0.5);
        double up = Math.toRadians(pitch), turn = Math.toRadians(yaw), strength = power / 100.0;
        Plates.fling(entity, new Vec3(-Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)).scale(strength));
    }

    private void aim(CompoundTag tag) {
        if (tag.contains("vectorAngle")) pitch = Mth.clamp(tag.getInt("vectorAngle"), 0, 90);
        if (tag.contains("vectorYaw")) yaw = Math.floorMod(tag.getInt("vectorYaw"), 360);
        if (tag.contains("vectorPower")) power = Mth.clamp(tag.getInt("vectorPower"), 1, 300);
        if (tag.contains("sound")) sound = tag.getInt("sound") == 1;
        if (tag.contains("redst")) needsRedstone = tag.getInt("redst") == 1;
    }

    @Override int rows() { return 1; }
    @Override void layout(Panel panel) {
        panel.redstone(0, 0);
        panel.button(1, 0, () -> Panel.label(sound ? Items.NOTE_BLOCK : Items.WHITE_WOOL, sound ? "Sound" : "Silent"), () -> sound ^= true);
        panel.button(2, 0, () -> Panel.label(Items.RED_DYE, "Pitch " + pitch + ", less"), () -> pitch = Math.max(0, pitch - 5));
        panel.button(3, 0, () -> Panel.label(Items.LIME_DYE, "Pitch " + pitch + ", more"), () -> pitch = Math.min(90, pitch + 5));
        panel.button(4, 0, () -> Panel.label(Items.COMPASS, "Yaw " + yaw + ", turn left"), () -> yaw = Math.floorMod(yaw - 15, 360));
        panel.button(5, 0, () -> Panel.label(Items.COMPASS, "Yaw " + yaw + ", turn right"), () -> yaw = Math.floorMod(yaw + 15, 360));
        panel.button(7, 0, () -> Panel.label(Items.RED_DYE, "Strength " + power + ", less"), () -> power = Math.max(1, power - 10));
        panel.button(8, 0, () -> Panel.label(Items.LIME_DYE, "Strength " + power + ", more"), () -> power = Math.min(300, power + 10));
    }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        tag.putInt("vectorAngle", pitch);
        tag.putInt("vectorYaw", yaw);
        tag.putInt("vectorPower", power);
        tag.putInt("sound", sound ? 1 : 0);
        tag.putInt("redst", needsRedstone ? 1 : 0);
    }
    @Override public void load(CompoundTag tag) {
        super.load(tag);
        aim(tag);
    }

    static final class Plate extends MachineBlock {
        Plate() { super(VectorPlate::new); }

        @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(net.minecraft.world.level.Level world, BlockState state, BlockEntityType<T> type) { return null; }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return Plates.THIN; }

        @Override public void entityInside(BlockState state, net.minecraft.world.level.Level world, BlockPos pos, Entity entity) {
            if (!world.isClientSide && entity instanceof LivingEntity living && world.getBlockEntity(pos) instanceof VectorPlate plate) plate.launch(living);
        }

        private static boolean copy(net.minecraft.world.level.Level world, BlockPos pos, ItemStack stack) {
            if (world.isClientSide || !stack.hasTag() || !(world.getBlockEntity(pos) instanceof VectorPlate plate)) return false;
            plate.aim(stack.getTag());
            plate.setChanged();
            return true;
        }

        @Override public void setPlacedBy(net.minecraft.world.level.Level world, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack) { copy(world, pos, stack); }

        /** Hitting a plate with another one copies the settings of the one in hand. */
        @Override public void attack(BlockState state, net.minecraft.world.level.Level world, BlockPos pos, Player player) {
            ItemStack held = player.getMainHandItem();
            if (!player.isShiftKeyDown() && Block.byItem(held.getItem()) == this && copy(world, pos, held))
                player.displayClientMessage(Component.literal("Plate data copied into block"), true);
        }
    }
}
