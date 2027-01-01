// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/** Blows everything in front of it away, or pulls it in. Sneaking players are left alone. */
final class Fan extends Machine {
    private static final int MAX_RANGE = 32, MAX_SPEED = 10;
    private int range = 16, speed = 5;
    private boolean pull;

    Fan(BlockPos pos, BlockState state) {
        super(pos, state, 0);
        needsRedstone = true;
    }

    @Override void tick(ServerLevel world) {
        boolean on = running();
        BlockState state = getBlockState();
        if (state.getValue(MachineBlock.Lit.LIT) != on)
            world.setBlock(worldPosition, state.setValue(MachineBlock.Lit.LIT, on), Block.UPDATE_CLIENTS);
        if (!on) return;
        var facing = state.getValue(MachineBlock.Omni.FACING);
        int reach = 0;
        while (reach < range) {
            BlockPos next = worldPosition.relative(facing, reach + 1);
            if (!world.hasChunkAt(next) || world.getBlockState(next).isCollisionShapeFullBlock(world, next)) break;
            reach++;
        }
        if (reach == 0) return;
        Vec3 push = Vec3.atLowerCornerOf(facing.getNormal()).scale((pull ? -speed : speed) / 35.0);
        AABB air = AABB.encapsulatingFullBlocks(worldPosition.relative(facing), worldPosition.relative(facing, reach));
        for (Entity entity : world.getEntities(null, air)) {
            if (entity.isSpectator() || entity instanceof Player player && player.isShiftKeyDown()) continue;
            entity.addDeltaMovement(push);
            // A player moves on the client, so the server must tell it.
            entity.hurtMarked = true;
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

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        tag.putInt("Range", range);
        tag.putInt("Speed", speed);
        tag.putBoolean("Pull", pull);
    }
    @Override public void load(CompoundTag tag) {
        super.load(tag);
        if (tag.contains("Range")) range = Mth.clamp(tag.getInt("Range"), 1, MAX_RANGE);
        if (tag.contains("Speed")) speed = Mth.clamp(tag.getInt("Speed"), 1, MAX_SPEED);
        pull = tag.getBoolean("Pull");
    }
}
