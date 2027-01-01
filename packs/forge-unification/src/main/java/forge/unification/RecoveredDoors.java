// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonObject;
import java.util.ArrayList;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.DoorBlock;
import net.minecraft.world.level.block.TrapDoorBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockSetType;
import net.minecraft.world.level.block.state.properties.DoorHingeSide;
import net.minecraft.world.level.block.state.properties.DoubleBlockHalf;
import net.minecraft.world.level.block.state.properties.Half;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Translate the split 1.12 door metadata once, before the chunk is sent. */
final class RecoveredDoors {
    private static final Direction[] FACING = {Direction.EAST, Direction.SOUTH, Direction.WEST, Direction.NORTH};
    private static final Direction[] HATCH = {Direction.NORTH, Direction.SOUTH, Direction.WEST, Direction.EAST};

    static Block create(JsonObject spec) {
        int meta = spec.get("meta").getAsInt();
        if (meta < 0 || meta > 15) throw new IllegalArgumentException("Invalid door metadata");
        String family = spec.get("door").getAsString();
        String surface = spec.get("surface").getAsString();
        boolean hatch = surface.equals("hatch");
        String movement = spec.has("movement") ? spec.get("movement").getAsString() : null;
        if (movement != null && (hatch ? !movement.equals("hatch")
                : !movement.equals("door") && !movement.equals("sliding")))
            throw new IllegalArgumentException("Invalid door movement");
        if (!hatch && (meta & 8) != 0) {
            if (spec.has("canonical")) throw new IllegalArgumentException("Upper marker cannot be an alias");
            return new Upper(family, meta);
        }
        if (spec.has("canonical")) return new Alias(spec.get("canonical").getAsString(), family, meta, hatch);
        return hatch ? new Hatch(family, meta) : new Door(family, meta, spec.get("anchor").getAsBoolean(), movement);
    }

    /** A stable legacy ID that places as, and is migrated to, its canonical block. */
    static final class Alias extends Block {
        final String canonical;
        final String family;
        final int meta;
        final boolean hatch;
        Block target;

        Alias(String canonical, String family, int meta, boolean hatch) {
            super(BlockBehaviour.Properties.ofFullCopy(Blocks.STONE));
            this.canonical = canonical;
            this.family = family;
            this.meta = meta;
            this.hatch = hatch;
        }

        @Override public BlockState getStateForPlacement(net.minecraft.world.item.context.BlockPlaceContext context) {
            return target == null ? null : target.getStateForPlacement(context);
        }

        BlockState recoveredState() {
            if (target instanceof Door door && !hatch)
                return door.defaultBlockState().setValue(DoorBlock.FACING, RecoveredDoors.FACING[meta & 3])
                    .setValue(DoorBlock.OPEN, (meta & 4) != 0);
            if (target instanceof Hatch hatchBlock && hatch)
                return hatchBlock.defaultBlockState().setValue(TrapDoorBlock.FACING, HATCH[meta & 3])
                    .setValue(TrapDoorBlock.OPEN, (meta & 4) != 0)
                    .setValue(TrapDoorBlock.HALF, (meta & 8) == 0 ? Half.BOTTOM : Half.TOP);
            throw new IllegalStateException("Unresolved recovered door alias " + canonical);
        }
    }

    static final class Hatch extends TrapDoorBlock {
        final String family;
        Hatch(String family, int meta) {
            super(BlockSetType.OAK, BlockBehaviour.Properties.ofFullCopy(Blocks.OAK_TRAPDOOR));
            this.family = family;
            registerDefaultState(defaultBlockState().setValue(FACING, HATCH[meta & 3]).setValue(OPEN, (meta & 4) != 0)
                .setValue(HALF, (meta & 8) == 0 ? Half.BOTTOM : Half.TOP));
        }
    }

    private static final class Upper extends Block {
        final String family;
        final int meta;
        Upper(String family, int meta) {
            super(BlockBehaviour.Properties.of().noOcclusion().noCollission());
            this.family = family;
            this.meta = meta;
        }
    }

    static final class Door extends DoorBlock {
        final boolean sliding;

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            if (!sliding || !state.getValue(OPEN)) return super.getShape(state, world, pos, context);
            // The retracted jamb is the intersection of the closed and swinging leaf planes.
            var facing = state.getValue(FACING);
            var side = state.getValue(HINGE) == DoorHingeSide.LEFT ? facing.getCounterClockWise() : facing.getClockWise();
            int x = facing == Direction.WEST || side == Direction.EAST ? 13 : 0;
            int z = facing == Direction.NORTH || side == Direction.SOUTH ? 13 : 0;
            return Block.box(x, 0, z, x + 3, 16, z + 3);
        }

        final String family;
        final boolean anchor;
        Door(String family, int meta, boolean anchor, String movement) {
            super(BlockSetType.OAK, BlockBehaviour.Properties.ofFullCopy(Blocks.OAK_DOOR));
            this.family = family;
            this.anchor = anchor;
            sliding = movement == null ? legacySliding(family) : movement.equals("sliding");
            registerDefaultState(defaultBlockState().setValue(FACING, RecoveredDoors.FACING[meta & 3]).setValue(OPEN, (meta & 4) != 0));
        }

        private static boolean legacySliding(String family) {
            return family.endsWith("_sliding_door") || family.equals("malisisdoors:shoji_door")
                || family.startsWith("malisisdoors:curtain_") || family.equals("malisisdoors:hitechdoor")
                || family.equals("malisisdoors:forcefielddoor");
        }
    }

    static void restore(LevelChunk chunk) {
        var positions = new ArrayList<BlockPos>();
        chunk.findBlocks(state -> state.getBlock() instanceof Alias
            || (state.getBlock() instanceof Door && state.getValue(DoorBlock.HALF) == DoubleBlockHalf.LOWER),
            (pos, state) -> positions.add(pos.immutable()));
        for (var pos : positions) {
            BlockState lower = chunk.getBlockState(pos);
            if (lower.getBlock() instanceof Alias alias) {
                lower = alias.recoveredState();
                chunk.setBlockState(pos, lower, false);
                if (alias.hatch) continue;
            }
            Door door = (Door) lower.getBlock();
            var above = chunk.getBlockState(pos.above());
            if (above.getBlock() instanceof Upper top && top.family.equals(door.family)) {
                lower = lower.setValue(DoorBlock.HINGE, (top.meta & 1) == 0 ? DoorHingeSide.LEFT : DoorHingeSide.RIGHT)
                    .setValue(DoorBlock.POWERED, (top.meta & 2) != 0);
                chunk.setBlockState(pos, lower, false);
            } else if (!door.anchor || !above.isAir() || chunk.isOutsideBuildHeight(pos.above())) continue;
            chunk.setBlockState(pos.above(), lower.setValue(DoorBlock.HALF, DoubleBlockHalf.UPPER), false);
        }
    }
}
