// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

/** Blows everything in front of it away, or pulls it in. Sneaking players are left alone. */
final class Fan extends Machine {
    private static final int MAX_RANGE = 32, MAX_SPEED = 10;
    private int range = 16, speed = 5;
    private boolean pull;

    Fan(BlockPos pos, BlockState state) {
        super(pos, state, 0);
        needsRedstone = true;
    }

    @Override void tick(ServerWorld world) {
        boolean on = running();
        BlockState state = getCachedState();
        if (state.get(MachineBlock.Lit.LIT) != on)
            world.setBlockState(pos, state.with(MachineBlock.Lit.LIT, on), Block.NOTIFY_LISTENERS);
        if (!on) return;
        var facing = state.get(MachineBlock.Omni.FACING);
        int reach = 0;
        while (reach < range) {
            BlockPos next = pos.offset(facing, reach + 1);
            if (!world.isChunkLoaded(next) || world.getBlockState(next).isFullCube(world, next)) break;
            reach++;
        }
        if (reach == 0) return;
        Vec3d push = Vec3d.of(facing.getVector()).multiply((pull ? -speed : speed) / 35.0);
        Box air = Box.enclosing(pos.offset(facing), pos.offset(facing, reach));
        for (Entity entity : world.getOtherEntities(null, air)) {
            if (entity.isSpectator() || entity instanceof PlayerEntity player && player.isSneaking()) continue;
            entity.addVelocity(push);
            // A player moves on the client, so the server must tell it.
            entity.velocityModified = true;
        }
    }

    @Override int rows() { return 1; }
    @Override void layout(Panel panel) {
        panel.redstone(0, 0);
        panel.button(1, 0, () -> Panel.label(pull ? Items.STICKY_PISTON : Items.PISTON, pull ? "Pulls" : "Pushes"), () -> pull ^= true);
        panel.button(3, 0, () -> Panel.label(Items.RED_DYE, "Range " + range + ", less"), () -> range = Math.max(1, range - 1));
        panel.button(4, 0, () -> Panel.label(Items.LIME_DYE, "Range " + range + ", more"), () -> range = Math.min(MAX_RANGE, range + 1));
        panel.button(6, 0, () -> Panel.label(Items.RED_DYE, "Speed " + speed + ", less"), () -> speed = Math.max(1, speed - 1));
        panel.button(7, 0, () -> Panel.label(Items.LIME_DYE, "Speed " + speed + ", more"), () -> speed = Math.min(MAX_SPEED, speed + 1));
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putInt("Range", range);
        tag.putInt("Speed", speed);
        tag.putBoolean("Pull", pull);
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        if (tag.contains("Range")) range = MathHelper.clamp(tag.getInt("Range"), 1, MAX_RANGE);
        if (tag.contains("Speed")) speed = MathHelper.clamp(tag.getInt("Speed"), 1, MAX_SPEED);
        pull = tag.getBoolean("Pull");
    }
}
