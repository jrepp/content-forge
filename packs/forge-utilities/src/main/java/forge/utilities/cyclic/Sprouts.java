// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.AbstractBlock;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.CropBlock;
import net.minecraft.block.ShapeContext;
import net.minecraft.item.AliasedBlockItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemConvertible;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.random.Random;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;
import net.minecraft.world.WorldView;

/** The two plants of Cyclic. Their drops are in their loot tables. */
final class Sprouts {
    /** Hangs under leaves and ripens into an apple. */
    static final class Apple extends CropBlock {
        private static final int WAIT = 500;
        private static final double[] BOTTOM = {14.4, 12.8, 11.2, 8, 6.4, 4.8, 3.2, 3.2};

        Apple() { super(AbstractBlock.Settings.copy(Blocks.WHEAT)); }

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return createCuboidShape(4, BOTTOM[getAge(state)], 4, 12, 16, 12);
        }
        @Override public boolean canPlaceAt(BlockState state, WorldView world, BlockPos pos) {
            return world.getBlockState(pos.up()).isIn(BlockTags.LEAVES);
        }
        private void ripen(ServerWorld world, BlockPos pos, BlockState state) {
            if (isMature(state)) return;
            world.setBlockState(pos, withAge(getAge(state) + 1));
            world.scheduleBlockTick(pos, this, WAIT);
        }
        // The first random tick starts a steady growth.
        @Override public void randomTick(BlockState state, ServerWorld world, BlockPos pos, Random random) { ripen(world, pos, state); }
        @Override public void scheduledTick(BlockState state, ServerWorld world, BlockPos pos, Random random) { ripen(world, pos, state); }
        @Override public boolean canGrow(World world, Random random, BlockPos pos, BlockState state) { return random.nextFloat() < 0.35f; }
        @Override public void grow(ServerWorld world, Random random, BlockPos pos, BlockState state) { ripen(world, pos, state); }
        @Override protected ItemConvertible getSeedsItem() { return this; }
    }

    /** Grows on farmland into a surprise. */
    static final class Bean extends CropBlock {
        Bean() { super(AbstractBlock.Settings.copy(Blocks.WHEAT)); }

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return createCuboidShape(0, 0, 0, 16, 2 + getAge(state), 16);
        }
        @Override protected int getGrowthAmount(World world) { return 1; }
        @Override protected ItemConvertible getSeedsItem() { return Registries.ITEM.get(new Identifier("forge_utilities", "sprout_seed")); }
    }

    /** The magic bean, which plants the sprout. */
    static Item seed() { return new AliasedBlockItem(CyclicMachines.block("sprout"), new Item.Settings()); }

    private Sprouts() {}
}
