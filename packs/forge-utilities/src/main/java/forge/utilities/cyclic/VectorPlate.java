// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Plate rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.ShapeContext;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityTicker;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;

/** The Aerial Faith Plate. Throws living things in a set direction. Its settings have the names Cyclic saved, in blocks and items. */
final class VectorPlate extends Machine {
    private int pitch = 45, yaw = 90, power = 60;
    private boolean sound = true;

    VectorPlate(BlockPos pos, BlockState state) { super(pos, state, 0); }

    void launch(LivingEntity entity) {
        entity.fallDistance = 0;
        if (!running() || entity.getY() - pos.getY() > 0.0626 || entity.isSpectator() || entity.hasVehicle()) return;
        if (sound) world.playSound(null, pos, SoundEvents.ENTITY_FIREWORK_ROCKET_LAUNCH, SoundCategory.BLOCKS, 0.5f, 1);
        if (pitch > 0) entity.requestTeleport(pos.getX() + 0.5, entity.getY(), pos.getZ() + 0.5);
        double up = Math.toRadians(pitch), turn = Math.toRadians(yaw), strength = power / 100.0;
        Plates.fling(entity, new Vec3d(-Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)).multiply(strength));
    }

    private void load(NbtCompound tag) {
        if (tag.contains("vectorAngle")) pitch = MathHelper.clamp(tag.getInt("vectorAngle"), 0, 90);
        if (tag.contains("vectorYaw")) yaw = Math.floorMod(tag.getInt("vectorYaw"), 360);
        if (tag.contains("vectorPower")) power = MathHelper.clamp(tag.getInt("vectorPower"), 1, 300);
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

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putInt("vectorAngle", pitch);
        tag.putInt("vectorYaw", yaw);
        tag.putInt("vectorPower", power);
        tag.putInt("sound", sound ? 1 : 0);
        tag.putInt("redst", needsRedstone ? 1 : 0);
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        load(tag);
    }

    static final class Plate extends MachineBlock {
        Plate() { super(VectorPlate::new); }

        @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(World world, BlockState state, BlockEntityType<T> type) { return null; }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return Plates.THIN; }

        @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
            if (!world.isClient && entity instanceof LivingEntity living && world.getBlockEntity(pos) instanceof VectorPlate plate) plate.launch(living);
        }

        private static boolean copy(World world, BlockPos pos, ItemStack stack) {
            if (world.isClient || !stack.hasNbt() || !(world.getBlockEntity(pos) instanceof VectorPlate plate)) return false;
            plate.load(stack.getNbt());
            plate.markDirty();
            return true;
        }

        @Override public void onPlaced(World world, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack) { copy(world, pos, stack); }

        /** Hitting a plate with another one copies the settings of the one in hand. */
        @Override public void onBlockBreakStart(BlockState state, World world, BlockPos pos, PlayerEntity player) {
            ItemStack held = player.getMainHandStack();
            if (!player.isSneaking() && Block.getBlockFromItem(held.getItem()) == this && copy(world, pos, held))
                player.sendMessage(Text.literal("Plate data copied into block"), true);
        }
    }
}
