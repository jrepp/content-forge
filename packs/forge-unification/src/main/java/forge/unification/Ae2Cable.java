// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.Locale;
import net.minecraft.util.StringRepresentable;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.EnumProperty;

/** The archived center cable and the live neighbor mask are independent. */
final class Ae2Cable extends RecoveredMaterials.Cable {
    enum Wire implements StringRepresentable {
        GLASS, COVERED, SMART, DENSE_SMART, DENSE_COVERED, BLUE_GLASS, BLUE_COVERED;
        @Override public String getSerializedName() { return name().toLowerCase(Locale.ROOT); }
    }

    static final EnumProperty<Wire> WIRE = EnumProperty.create("wire", Wire.class);

    Ae2Cable(BlockBehaviour.Properties settings) {
        super(settings);
        registerDefaultState(defaultBlockState().setValue(WIRE, Wire.GLASS));
    }

    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        super.createBlockStateDefinition(builder);
        builder.add(WIRE);
    }
}
