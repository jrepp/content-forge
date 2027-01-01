// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import java.util.ArrayDeque;
import java.util.HashSet;
import net.fabricmc.fabric.api.transfer.v1.item.ItemStorage;
import net.fabricmc.fabric.api.transfer.v1.storage.StorageUtil;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;

/** A controller pulls from above and feeds the nearest accepting inventory below a cable. */
final class ItemRouter extends Block {
    private static final int PERIOD = 8;
    private static final int MAX_CABLES = 64;
    private final Block cable;

    ItemRouter(Properties settings, Block cable) {
        super(settings);
        this.cable = cable;
    }

    @Override public void onPlace(BlockState state, Level world, BlockPos pos, BlockState old, boolean notify) {
        super.onPlace(state, world, pos, old, notify);
        if (!world.isClientSide && !old.is(this)) world.scheduleTick(pos, this, PERIOD);
    }

    @Override public void tick(BlockState state, ServerLevel world, BlockPos pos, RandomSource random) {
        world.scheduleTick(pos, this, PERIOD);
        if (world.hasNeighborSignal(pos)) return;
        var source = ItemStorage.SIDED.find(world, pos.above(), Direction.DOWN);
        if (source == null) return;

        // Horizontal only. Source and destination can never be the same inventory.
        var queue = new ArrayDeque<BlockPos>();
        var visited = new HashSet<BlockPos>();
        queue.add(pos);
        visited.add(pos);
        int remaining = MAX_CABLES;
        while (!queue.isEmpty() && remaining > 0) {
            var here = queue.remove();
            for (var direction : Direction.Plane.HORIZONTAL) {
                var next = here.relative(direction);
                if (!visited.add(next) || !world.hasChunkAt(next) || !world.getBlockState(next).is(cable)) continue;
                var target = ItemStorage.SIDED.find(world, next.below(), Direction.UP);
                // Fabric commits extraction and insertion together, including sided inventory rules.
                if (target != null && StorageUtil.move(source, target, item -> true, 1, null) == 1) return;
                if (--remaining == 0) return;
                queue.add(next);
            }
        }
    }
}
