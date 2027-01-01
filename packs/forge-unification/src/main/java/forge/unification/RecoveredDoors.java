// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonObject;
import java.util.ArrayList;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockSetType;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.DoorBlock;
import net.minecraft.block.ShapeContext;
import net.minecraft.block.TrapdoorBlock;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.block.enums.BlockHalf;
import net.minecraft.block.enums.DoorHinge;
import net.minecraft.block.enums.DoubleBlockHalf;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.chunk.WorldChunk;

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
            super(AbstractBlock.Settings.copy(Blocks.STONE));
            this.canonical = canonical;
            this.family = family;
            this.meta = meta;
            this.hatch = hatch;
        }

        @Override public BlockState getPlacementState(net.minecraft.item.ItemPlacementContext context) {
            return target == null ? null : target.getPlacementState(context);
        }

        BlockState recoveredState() {
            if (target instanceof Door door && !hatch)
                return door.getDefaultState().with(DoorBlock.FACING, RecoveredDoors.FACING[meta & 3])
                    .with(DoorBlock.OPEN, (meta & 4) != 0);
            if (target instanceof Hatch hatchBlock && hatch)
                return hatchBlock.getDefaultState().with(TrapdoorBlock.FACING, HATCH[meta & 3])
                    .with(TrapdoorBlock.OPEN, (meta & 4) != 0)
                    .with(TrapdoorBlock.HALF, (meta & 8) == 0 ? BlockHalf.BOTTOM : BlockHalf.TOP);
            throw new IllegalStateException("Unresolved recovered door alias " + canonical);
        }
    }

    static final class Hatch extends TrapdoorBlock {
        final String family;
        Hatch(String family, int meta) {
            super(BlockSetType.OAK, AbstractBlock.Settings.copy(Blocks.OAK_TRAPDOOR));
            this.family = family;
            setDefaultState(getDefaultState().with(FACING, HATCH[meta & 3]).with(OPEN, (meta & 4) != 0)
                .with(HALF, (meta & 8) == 0 ? BlockHalf.BOTTOM : BlockHalf.TOP));
        }
    }

    private static final class Upper extends Block {
        final String family;
        final int meta;
        Upper(String family, int meta) {
            super(AbstractBlock.Settings.create().nonOpaque().noCollision());
            this.family = family;
            this.meta = meta;
        }
    }

    static final class Door extends DoorBlock {
        final boolean sliding;

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            if (!sliding || !state.get(OPEN)) return super.getOutlineShape(state, world, pos, context);
            // The retracted jamb is the intersection of the closed and swinging leaf planes.
            var facing = state.get(FACING);
            var side = state.get(HINGE) == DoorHinge.LEFT ? facing.rotateYCounterclockwise() : facing.rotateYClockwise();
            int x = facing == Direction.WEST || side == Direction.EAST ? 13 : 0;
            int z = facing == Direction.NORTH || side == Direction.SOUTH ? 13 : 0;
            return Block.createCuboidShape(x, 0, z, x + 3, 16, z + 3);
        }

        final String family;
        final boolean anchor;
        Door(String family, int meta, boolean anchor, String movement) {
            super(BlockSetType.OAK, AbstractBlock.Settings.copy(Blocks.OAK_DOOR));
            this.family = family;
            this.anchor = anchor;
            sliding = movement == null ? legacySliding(family) : movement.equals("sliding");
            setDefaultState(getDefaultState().with(FACING, RecoveredDoors.FACING[meta & 3]).with(OPEN, (meta & 4) != 0));
        }

        private static boolean legacySliding(String family) {
            return family.endsWith("_sliding_door") || family.equals("malisisdoors:shoji_door")
                || family.startsWith("malisisdoors:curtain_") || family.equals("malisisdoors:hitechdoor")
                || family.equals("malisisdoors:forcefielddoor");
        }
    }

    static void restore(WorldChunk chunk) {
        var positions = new ArrayList<BlockPos>();
        chunk.forEachBlockMatchingPredicate(state -> state.getBlock() instanceof Alias
            || (state.getBlock() instanceof Door && state.get(DoorBlock.HALF) == DoubleBlockHalf.LOWER),
            (pos, state) -> positions.add(pos.toImmutable()));
        for (var pos : positions) {
            BlockState lower = chunk.getBlockState(pos);
            if (lower.getBlock() instanceof Alias alias) {
                lower = alias.recoveredState();
                chunk.setBlockState(pos, lower, false);
                if (alias.hatch) continue;
            }
            Door door = (Door) lower.getBlock();
            var above = chunk.getBlockState(pos.up());
            if (above.getBlock() instanceof Upper top && top.family.equals(door.family)) {
                lower = lower.with(DoorBlock.HINGE, (top.meta & 1) == 0 ? DoorHinge.LEFT : DoorHinge.RIGHT)
                    .with(DoorBlock.POWERED, (top.meta & 2) != 0);
                chunk.setBlockState(pos, lower, false);
            } else if (!door.anchor || !above.isAir() || chunk.isOutOfHeightLimit(pos.up())) continue;
            chunk.setBlockState(pos.up(), lower.with(DoorBlock.HALF, DoubleBlockHalf.UPPER), false);
        }
    }
}
