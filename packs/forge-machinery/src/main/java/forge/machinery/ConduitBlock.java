// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.ConnectingBlock;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.registry.Registries;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.Properties;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.WorldAccess;

/** Six physical ports. A source can be empty or switched off without unplugging its line. */
final class ConduitBlock extends Block {
    enum Medium { POWER, LIQUID, GAS }
    private final Medium medium;

    ConduitBlock(Settings settings, Medium medium) {
        super(settings.nonOpaque().noCollision());
        this.medium = medium;
        var state = getDefaultState();
        for (var property : ConnectingBlock.FACING_PROPERTIES.values()) state = state.with(property, false);
        setDefaultState(state);
    }

    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
        for (var property : ConnectingBlock.FACING_PROPERTIES.values()) builder.add(property);
    }

    @Override public BlockState getPlacementState(ItemPlacementContext context) {
        return Block.postProcessState(getDefaultState(), context.getWorld(), context.getBlockPos());
    }

    @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState neighbor,
            WorldAccess world, BlockPos pos, BlockPos other) {
        return state.with(ConnectingBlock.FACING_PROPERTIES.get(side), connects(side, neighbor));
    }

    private boolean connects(Direction side, BlockState neighbor) {
        if (neighbor.isOf(this)) return true;
        if (neighbor.getBlock() instanceof TankBlock tank)
            return medium == (tank.gas ? Medium.GAS : Medium.LIQUID);
        // These are the consumers of draw_power, including the optional Cyclic machines.
        return switch (Registries.BLOCK.getId(neighbor.getBlock()).toString()) {
            case "forge_machinery:crusher", "forge_machinery:flux_cell",
                 "forge_utilities:auto_crafter", "forge_utilities:harvester",
                 "forge_utilities:hydrator", "forge_utilities:powered_diamond_anvil" -> medium == Medium.POWER;
            case "forge_machinery:hydrogen_generator" -> medium == Medium.GAS;
            case "forge_machinery:alloy_smelter" -> medium == Medium.POWER ||
                (medium == Medium.LIQUID && side.getOpposite() == neighbor.get(Properties.HORIZONTAL_FACING));
            case "forge_machinery:electrolytic_separator" -> medium != Medium.GAS ||
                (side.getAxis().isHorizontal() && side.getAxis() != neighbor.get(Properties.HORIZONTAL_FACING).getAxis());
            default -> false;
        };
    }
}
