// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.logistics;

import java.util.ArrayDeque;
import java.util.HashSet;
import net.fabricmc.fabric.api.transfer.v1.item.ItemStorage;
import net.fabricmc.fabric.api.transfer.v1.storage.StorageUtil;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.random.Random;
import net.minecraft.world.World;

/** A controller pulls from above and feeds the nearest accepting inventory below a cable. */
final class ItemRouter extends Block {
    private static final int PERIOD = 8;
    private static final int MAX_CABLES = 64;
    private final Block cable;

    ItemRouter(Settings settings, Block cable) {
        super(settings);
        this.cable = cable;
    }

    @Override public void onBlockAdded(BlockState state, World world, BlockPos pos, BlockState old, boolean notify) {
        super.onBlockAdded(state, world, pos, old, notify);
        if (!world.isClient && !old.isOf(this)) world.scheduleBlockTick(pos, this, PERIOD);
    }

    @Override public void scheduledTick(BlockState state, ServerWorld world, BlockPos pos, Random random) {
        world.scheduleBlockTick(pos, this, PERIOD);
        if (world.isReceivingRedstonePower(pos)) return;
        var source = ItemStorage.SIDED.find(world, pos.up(), Direction.DOWN);
        if (source == null) return;

        // Horizontal only. Source and destination can never be the same inventory.
        var queue = new ArrayDeque<BlockPos>();
        var visited = new HashSet<BlockPos>();
        queue.add(pos);
        visited.add(pos);
        int remaining = MAX_CABLES;
        while (!queue.isEmpty() && remaining > 0) {
            var here = queue.remove();
            for (var direction : Direction.Type.HORIZONTAL) {
                var next = here.offset(direction);
                if (!visited.add(next) || !world.isChunkLoaded(next) || !world.getBlockState(next).isOf(cable)) continue;
                var target = ItemStorage.SIDED.find(world, next.down(), Direction.UP);
                // Fabric commits extraction and insertion together, including sided inventory rules.
                if (target != null && StorageUtil.move(source, target, item -> true, 1, null) == 1) return;
                if (--remaining == 0) return;
                queue.add(next);
            }
        }
    }
}
