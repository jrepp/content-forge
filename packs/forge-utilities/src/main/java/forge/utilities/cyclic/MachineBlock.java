// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockEntityProvider;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityTicker;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.block.piston.PistonBehavior;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.BooleanProperty;
import net.minecraft.state.property.DirectionProperty;
import net.minecraft.state.property.EnumProperty;
import net.minecraft.state.property.IntProperty;
import net.minecraft.state.property.Properties;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.ItemScatterer;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.World;

/** One block per machine. The nested classes only add the state a machine shows or works towards. */
class MachineBlock extends Block implements BlockEntityProvider {
    final CyclicMachines.Factory factory;

    MachineBlock(CyclicMachines.Factory factory) {
        super(AbstractBlock.Settings.copy(Blocks.IRON_BLOCK).strength(3, 5).nonOpaque().pistonBehavior(PistonBehavior.BLOCK));
        this.factory = factory;
    }

    @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) { return factory.apply(pos, state); }

    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(World world, BlockState state, BlockEntityType<T> type) {
        if (world.isClient || type != Machine.TYPE) return null;
        return (w, pos, s, entity) -> ((Machine) entity).tick((ServerWorld) w);
    }

    @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (!(world.getBlockEntity(pos) instanceof Machine machine)) return ActionResult.PASS;
        return machine.use(player, hand, hit);
    }

    @Override public void onStateReplaced(BlockState state, World world, BlockPos pos, BlockState next, boolean moved) {
        if (!state.isOf(next.getBlock()) && world.getBlockEntity(pos) instanceof Machine machine) {
            ItemScatterer.spawn(world, pos, machine);
            world.updateComparators(pos, this);
        }
        super.onStateReplaced(state, world, pos, next, moved);
    }

    @Override public boolean hasComparatorOutput(BlockState state) { return true; }
    @Override public int getComparatorOutput(BlockState state, World world, BlockPos pos) {
        return world.getBlockEntity(pos) instanceof Machine machine ? machine.comparator() : 0;
    }

    static class Level extends MachineBlock {
        static final DirectionProperty FACING = Properties.HORIZONTAL_FACING;
        Level(CyclicMachines.Factory factory) { super(factory); }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING); }
        // Works towards, or shows its front to, the player who places it.
        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return getDefaultState().with(FACING, context.getHorizontalPlayerFacing().getOpposite());
        }
    }

    static class Omni extends MachineBlock {
        static final DirectionProperty FACING = Properties.FACING;
        Omni(CyclicMachines.Factory factory) { super(factory); }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING); }
        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return getDefaultState().with(FACING, context.getPlayerLookDirection().getOpposite());
        }
    }

    static final class Lit extends Omni {
        static final BooleanProperty LIT = Properties.LIT;
        Lit(CyclicMachines.Factory factory) {
            super(factory);
            setDefaultState(getDefaultState().with(LIT, false));
        }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            super.appendProperties(builder);
            builder.add(LIT);
        }
    }

    static final class Glass extends MachineBlock {
        static final BooleanProperty ABOVE = BooleanProperty.of("above"), BELOW = BooleanProperty.of("below");
        static final EnumProperty<Vat.Look> CONTENTS = EnumProperty.of("contents", Vat.Look.class);
        static final IntProperty LEVEL = IntProperty.of("level", 1, 4);
        Glass(CyclicMachines.Factory factory) {
            super(factory);
            setDefaultState(getDefaultState().with(ABOVE, false).with(BELOW, false).with(CONTENTS, Vat.Look.EMPTY).with(LEVEL, 1));
        }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(ABOVE, BELOW, CONTENTS, LEVEL);
        }
    }
}
