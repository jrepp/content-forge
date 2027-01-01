// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Behavior based on Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.Mth;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.BaseFireBlock;
import net.minecraft.world.level.block.state.BlockState;

final class FireStarter extends Machine {
    private static final int COST = 250;
    private static final int DELAY = 11;
    private static final int MAX_DISTANCE = 16;

    private enum Mode { NORMAL, DARK, FROST }
    private static final Mode[] MODES = Mode.values();
    private Mode mode = Mode.NORMAL;
    private int distance;
    private int elevation;

    FireStarter(BlockPos pos, BlockState state) {
        super(pos, state, 0);
        timer = DELAY;
    }

    @Override void tick(ServerLevel world) {
        if (!running()) return;
        var facing = getBlockState().getValue(MachineBlock.Level.FACING);
        var target = worldPosition.relative(facing, distance + 1).above(elevation);
        if (!world.isInWorldBounds(target) || !world.hasChunkAt(target) || !world.isEmptyBlock(target)) return;
        BlockState fire = switch (mode) {
            case NORMAL -> BaseFireBlock.getState(world, target);
            case DARK -> CyclicMachines.block("fire_dark").defaultBlockState();
            case FROST -> CyclicMachines.block("fire_frost").defaultBlockState();
        };
        if (!fire.canSurvive(world, target)) return;
        if (timer > 0) {
            timer--;
            setChanged();
        }
        if (timer == 0 && pay(COST)) {
            world.setBlockAndUpdate(target, fire);
            timer = DELAY;
            setChanged();
        }
    }

    @Override int rows() { return 2; }

    @Override void layout(Panel panel) {
        panel.redstone(0, 0);
        panel.energy(8, 0);
        panel.button(2, 0, () -> Panel.label(switch (mode) {
            case NORMAL -> Items.FLINT_AND_STEEL;
            case DARK -> Items.COAL;
            case FROST -> Items.SNOWBALL;
        }, switch (mode) {
            case NORMAL -> "Normal fire";
            case DARK -> "Dark fire";
            case FROST -> "Frost fire";
        }), () -> mode = MODES[(mode.ordinal() + 1) % MODES.length]);
        panel.button(3, 0, () -> Panel.label(Items.LADDER, "Vertical offset " + elevation),
            () -> elevation = elevation == 1 ? -1 : elevation + 1);
        panel.button(4, 0, () -> Panel.label(Items.ARROW, "Horizontal offset " + distance + " (decrease)"),
            () -> distance = Math.max(0, distance - 1));
        panel.button(5, 0, () -> Panel.label(Items.ARROW, "Horizontal offset " + distance + " (increase)"),
            () -> distance = Math.min(MAX_DISTANCE, distance + 1));
    }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        tag.putInt("Mode", mode.ordinal());
        tag.putInt("Distance", distance);
        tag.putInt("Elevation", elevation);
    }

    @Override public void load(CompoundTag tag) {
        super.load(tag);
        mode = MODES[Mth.clamp(tag.getInt("Mode"), 0, MODES.length - 1)];
        distance = Mth.clamp(tag.getInt("Distance"), 0, MAX_DISTANCE);
        elevation = Mth.clamp(tag.getInt("Elevation"), -1, 1);
    }
}
