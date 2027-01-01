// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ShapeContext;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.BooleanProperty;
import net.minecraft.state.property.DirectionProperty;
import net.minecraft.state.property.Properties;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.util.shape.VoxelShapes;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;
import net.minecraft.world.WorldAccess;
import net.minecraft.world.WorldView;

/** Spikes that redstone pushes out. Diamond ones hurt as a player does, so kills give experience and rare drops. */
final class Spikes extends Block {
    static final DirectionProperty FACING = Properties.FACING;
    static final BooleanProperty ACTIVATED = BooleanProperty.of("activated");
    private static final VoxelShape[] FLAT = new VoxelShape[6];
    static {
        for (Direction d : Direction.values()) {
            int x = d.getOffsetX(), y = d.getOffsetY(), z = d.getOffsetZ();
            FLAT[d.getId()] = createCuboidShape(x < 0 ? 15 : 0, y < 0 ? 15 : 0, z < 0 ? 15 : 0, x > 0 ? 1 : 16, y > 0 ? 1 : 16, z > 0 ? 1 : 16);
        }
    }
    private final boolean diamond;

    Spikes(boolean diamond) {
        super(AbstractBlock.Settings.copy(Blocks.IRON_BLOCK).strength(1.5f, 6).nonOpaque().noCollision());
        this.diamond = diamond;
        setDefaultState(getDefaultState().with(FACING, Direction.UP).with(ACTIVATED, false));
    }

    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING, ACTIVATED); }

    @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
        return state.get(ACTIVATED) ? VoxelShapes.fullCube() : FLAT[state.get(FACING).getId()];
    }

    @Override public BlockState getPlacementState(ItemPlacementContext context) {
        BlockState state = getDefaultState().with(FACING, context.getSide())
            .with(ACTIVATED, context.getWorld().isReceivingRedstonePower(context.getBlockPos()));
        return state.canPlaceAt(context.getWorld(), context.getBlockPos()) ? state : null;
    }

    @Override public boolean canPlaceAt(BlockState state, WorldView world, BlockPos pos) {
        BlockPos base = pos.offset(state.get(FACING).getOpposite());
        return world.getBlockState(base).isSideSolidFullSquare(world, base, state.get(FACING));
    }

    @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState other, WorldAccess world, BlockPos pos, BlockPos from) {
        return state.canPlaceAt(world, pos) ? state : Blocks.AIR.getDefaultState();
    }

    @Override public void neighborUpdate(BlockState state, World world, BlockPos pos, Block source, BlockPos from, boolean notify) {
        boolean powered = world.isReceivingRedstonePower(pos);
        if (world.isClient || powered == state.get(ACTIVATED)) return;
        world.setBlockState(pos, state.with(ACTIVATED, powered));
        world.playSound(null, pos, powered ? SoundEvents.BLOCK_PISTON_EXTEND : SoundEvents.BLOCK_PISTON_CONTRACT, SoundCategory.BLOCKS, 0.3f, 1.6f);
    }

    @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
        if (!(world instanceof ServerWorld server) || !state.get(ACTIVATED) || !(entity instanceof LivingEntity)) return;
        if (!diamond) {
            entity.damage(world.getDamageSources().cactus(), 1);
            return;
        }
        FakePlayer owner = FakePlayer.get(server);
        owner.setPosition(pos.toCenterPos());
        entity.damage(world.getDamageSources().playerAttack(owner), 5);
    }
}
