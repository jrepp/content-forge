// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.Locale;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.EnumProperty;
import net.minecraft.util.StringIdentifiable;

/** The archived center cable and the live neighbor mask are independent. */
final class Ae2Cable extends RecoveredMaterials.Cable {
    enum Wire implements StringIdentifiable {
        GLASS, COVERED, SMART, DENSE_SMART, DENSE_COVERED, BLUE_GLASS, BLUE_COVERED;
        @Override public String asString() { return name().toLowerCase(Locale.ROOT); }
    }

    static final EnumProperty<Wire> WIRE = EnumProperty.of("wire", Wire.class);

    Ae2Cable(AbstractBlock.Settings settings) {
        super(settings);
        setDefaultState(getDefaultState().with(WIRE, Wire.GLASS));
    }

    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
        super.appendProperties(builder);
        builder.add(WIRE);
    }
}
