// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Containers;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.DirectionProperty;
import net.minecraft.world.level.block.state.properties.EnumProperty;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.level.material.PushReaction;
import net.minecraft.world.phys.BlockHitResult;

/** One block per machine. The nested classes only add the state a machine shows or works towards. */
class MachineBlock extends Block implements EntityBlock {
    final CyclicMachines.Factory factory;

    MachineBlock(CyclicMachines.Factory factory) {
        super(BlockBehaviour.Properties.ofFullCopy(Blocks.IRON_BLOCK).strength(3, 5).noOcclusion().pushReaction(PushReaction.BLOCK));
        this.factory = factory;
    }

    @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) { return factory.apply(pos, state); }

    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(net.minecraft.world.level.Level world, BlockState state, BlockEntityType<T> type) {
        if (world.isClientSide || type != Machine.TYPE) return null;
        return (w, pos, s, entity) -> ((Machine) entity).tick((ServerLevel) w);
    }

    @Override public InteractionResult use(BlockState state, net.minecraft.world.level.Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
        if (!(world.getBlockEntity(pos) instanceof Machine machine)) return InteractionResult.PASS;
        return machine.use(player, hand, hit);
    }

    @Override public void onRemove(BlockState state, net.minecraft.world.level.Level world, BlockPos pos, BlockState next, boolean moved) {
        if (!state.is(next.getBlock()) && world.getBlockEntity(pos) instanceof Machine machine) {
            Containers.dropContents(world, pos, machine);
            world.updateNeighbourForOutputSignal(pos, this);
        }
        super.onRemove(state, world, pos, next, moved);
    }

    @Override public boolean hasAnalogOutputSignal(BlockState state) { return true; }
    @Override public int getAnalogOutputSignal(BlockState state, net.minecraft.world.level.Level world, BlockPos pos) {
        return world.getBlockEntity(pos) instanceof Machine machine ? machine.comparator() : 0;
    }

    static class Level extends MachineBlock {
        static final DirectionProperty FACING = BlockStateProperties.HORIZONTAL_FACING;
        Level(CyclicMachines.Factory factory) { super(factory); }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING); }
        // Works towards, or shows its front to, the player who places it.
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return defaultBlockState().setValue(FACING, context.getHorizontalDirection().getOpposite());
        }
    }

    static class Omni extends MachineBlock {
        static final DirectionProperty FACING = BlockStateProperties.FACING;
        Omni(CyclicMachines.Factory factory) { super(factory); }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING); }
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return defaultBlockState().setValue(FACING, context.getNearestLookingDirection().getOpposite());
        }
    }

    static final class Lit extends Omni {
        static final BooleanProperty LIT = BlockStateProperties.LIT;
        Lit(CyclicMachines.Factory factory) {
            super(factory);
            registerDefaultState(defaultBlockState().setValue(LIT, false));
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            super.createBlockStateDefinition(builder);
            builder.add(LIT);
        }
    }

    static final class Glass extends MachineBlock {
        static final BooleanProperty ABOVE = BooleanProperty.create("above"), BELOW = BooleanProperty.create("below");
        static final EnumProperty<Vat.Look> CONTENTS = EnumProperty.create("contents", Vat.Look.class);
        static final IntegerProperty LEVEL = IntegerProperty.create("level", 1, 4);
        Glass(CyclicMachines.Factory factory) {
            super(factory);
            registerDefaultState(defaultBlockState().setValue(ABOVE, false).setValue(BELOW, false).setValue(CONTENTS, Vat.Look.EMPTY).setValue(LEVEL, 1));
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(ABOVE, BELOW, CONTENTS, LEVEL);
        }
    }
}
