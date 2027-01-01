// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.BlockTags;
import net.minecraft.util.RandomSource;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemNameBlockItem;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.ItemLike;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** The two plants of Cyclic. Their drops are in their loot tables. */
final class Sprouts {
    /** Hangs under leaves and ripens into an apple. */
    static final class Apple extends CropBlock {
        private static final int WAIT = 500;
        private static final double[] BOTTOM = {14.4, 12.8, 11.2, 8, 6.4, 4.8, 3.2, 3.2};

        Apple() { super(BlockBehaviour.Properties.ofFullCopy(Blocks.WHEAT)); }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return box(4, BOTTOM[getAge(state)], 4, 12, 16, 12);
        }
        @Override public boolean canSurvive(BlockState state, LevelReader world, BlockPos pos) {
            return world.getBlockState(pos.above()).is(BlockTags.LEAVES);
        }
        private void ripen(ServerLevel world, BlockPos pos, BlockState state) {
            if (isMaxAge(state)) return;
            world.setBlockAndUpdate(pos, getStateForAge(getAge(state) + 1));
            world.scheduleTick(pos, this, WAIT);
        }
        // The first random tick starts a steady growth.
        @Override public void randomTick(BlockState state, ServerLevel world, BlockPos pos, RandomSource random) { ripen(world, pos, state); }
        @Override public void tick(BlockState state, ServerLevel world, BlockPos pos, RandomSource random) { ripen(world, pos, state); }
        @Override public boolean isBonemealSuccess(Level world, RandomSource random, BlockPos pos, BlockState state) { return random.nextFloat() < 0.35f; }
        @Override public void performBonemeal(ServerLevel world, RandomSource random, BlockPos pos, BlockState state) { ripen(world, pos, state); }
        @Override protected ItemLike getBaseSeedId() { return this; }
    }

    /** Grows on farmland into a surprise. */
    static final class Bean extends CropBlock {
        Bean() { super(BlockBehaviour.Properties.ofFullCopy(Blocks.WHEAT)); }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return box(0, 0, 0, 16, 2 + getAge(state), 16);
        }
        @Override protected int getBonemealAgeIncrease(Level world) { return 1; }
        @Override protected ItemLike getBaseSeedId() { return BuiltInRegistries.ITEM.get(new ResourceLocation("forge_utilities", "sprout_seed")); }
    }

    /** The magic bean, which plants the sprout. */
    static Item seed() { return new ItemNameBlockItem(CyclicMachines.block("sprout"), new Item.Properties()); }

    private Sprouts() {}
}
