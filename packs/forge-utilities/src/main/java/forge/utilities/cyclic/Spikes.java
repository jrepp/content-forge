// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.DirectionProperty;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Spikes that redstone pushes out. Diamond ones hurt as a player does, so kills give experience and rare drops. */
final class Spikes extends Block {
    static final DirectionProperty FACING = BlockStateProperties.FACING;
    static final BooleanProperty ACTIVATED = BooleanProperty.create("activated");
    private static final VoxelShape[] FLAT = new VoxelShape[6];
    static {
        for (Direction d : Direction.values()) {
            int x = d.getStepX(), y = d.getStepY(), z = d.getStepZ();
            FLAT[d.get3DDataValue()] = box(x < 0 ? 15 : 0, y < 0 ? 15 : 0, z < 0 ? 15 : 0, x > 0 ? 1 : 16, y > 0 ? 1 : 16, z > 0 ? 1 : 16);
        }
    }
    private final boolean diamond;

    Spikes(boolean diamond) {
        super(BlockBehaviour.Properties.ofFullCopy(Blocks.IRON_BLOCK).strength(1.5f, 6).noOcclusion().noCollission());
        this.diamond = diamond;
        registerDefaultState(defaultBlockState().setValue(FACING, Direction.UP).setValue(ACTIVATED, false));
    }

    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING, ACTIVATED); }

    @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
        return state.getValue(ACTIVATED) ? Shapes.block() : FLAT[state.getValue(FACING).get3DDataValue()];
    }

    @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
        BlockState state = defaultBlockState().setValue(FACING, context.getClickedFace())
            .setValue(ACTIVATED, context.getLevel().hasNeighborSignal(context.getClickedPos()));
        return state.canSurvive(context.getLevel(), context.getClickedPos()) ? state : null;
    }

    @Override public boolean canSurvive(BlockState state, LevelReader world, BlockPos pos) {
        BlockPos base = pos.relative(state.getValue(FACING).getOpposite());
        return world.getBlockState(base).isFaceSturdy(world, base, state.getValue(FACING));
    }

    @Override public BlockState updateShape(BlockState state, Direction side, BlockState other, LevelAccessor world, BlockPos pos, BlockPos from) {
        return state.canSurvive(world, pos) ? state : Blocks.AIR.defaultBlockState();
    }

    @Override public void neighborChanged(BlockState state, Level world, BlockPos pos, Block source, BlockPos from, boolean notify) {
        boolean powered = world.hasNeighborSignal(pos);
        if (world.isClientSide || powered == state.getValue(ACTIVATED)) return;
        world.setBlockAndUpdate(pos, state.setValue(ACTIVATED, powered));
        world.playSound(null, pos, powered ? SoundEvents.PISTON_EXTEND : SoundEvents.PISTON_CONTRACT, SoundSource.BLOCKS, 0.3f, 1.6f);
    }

    @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
        if (!(world instanceof ServerLevel server) || !state.getValue(ACTIVATED) || !(entity instanceof LivingEntity)) return;
        if (!diamond) {
            entity.hurt(world.damageSources().cactus(), 1);
            return;
        }
        FakePlayer owner = FakePlayer.get(server);
        owner.setPos(pos.getCenter());
        entity.hurt(world.damageSources().playerAttack(owner), 5);
    }
}
