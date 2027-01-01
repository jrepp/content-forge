// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.PipeBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;

/** Six physical ports. A source can be empty or switched off without unplugging its line. */
final class ConduitBlock extends Block {
    enum Medium { POWER, LIQUID, GAS }
    private final Medium medium;

    ConduitBlock(Properties settings, Medium medium) {
        super(settings.noOcclusion().noCollission());
        this.medium = medium;
        var state = defaultBlockState();
        for (var property : PipeBlock.PROPERTY_BY_DIRECTION.values()) state = state.setValue(property, false);
        registerDefaultState(state);
    }

    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        for (var property : PipeBlock.PROPERTY_BY_DIRECTION.values()) builder.add(property);
    }

    @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
        return Block.updateFromNeighbourShapes(defaultBlockState(), context.getLevel(), context.getClickedPos());
    }

    @Override public BlockState updateShape(BlockState state, Direction side, BlockState neighbor,
            LevelAccessor world, BlockPos pos, BlockPos other) {
        return state.setValue(PipeBlock.PROPERTY_BY_DIRECTION.get(side), connects(side, neighbor));
    }

    private boolean connects(Direction side, BlockState neighbor) {
        if (neighbor.is(this)) return true;
        if (neighbor.getBlock() instanceof TankBlock tank)
            return medium == (tank.gas ? Medium.GAS : Medium.LIQUID);
        // These are the consumers of draw_power, including the optional Cyclic machines.
        return switch (BuiltInRegistries.BLOCK.getKey(neighbor.getBlock()).toString()) {
            case "forge_machinery:crusher", "forge_machinery:flux_cell",
                 "forge_utilities:auto_crafter", "forge_utilities:harvester",
                 "forge_utilities:hydrator", "forge_utilities:powered_diamond_anvil" -> medium == Medium.POWER;
            case "forge_machinery:hydrogen_generator" -> medium == Medium.GAS;
            case "forge_machinery:alloy_smelter" -> medium == Medium.POWER ||
                (medium == Medium.LIQUID && side.getOpposite() == neighbor.getValue(BlockStateProperties.HORIZONTAL_FACING));
            case "forge_machinery:electrolytic_separator" -> medium != Medium.GAS ||
                (side.getAxis().isHorizontal() && side.getAxis() != neighbor.getValue(BlockStateProperties.HORIZONTAL_FACING).getAxis());
            default -> false;
        };
    }
}
