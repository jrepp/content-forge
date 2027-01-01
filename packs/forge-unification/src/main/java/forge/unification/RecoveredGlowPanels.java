// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.Tag;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.block.state.BlockState;

/** Shared encoding for the recovered tile, the inventory model and player placement. */
final class RecoveredGlowPanels {
    private static final String MODEL = "CustomModelData";

    static int placement(Direction clicked, CompoundTag item) {
        // The old item's Damage is a dye index. Model numbers start at one to reserve zero for untagged items.
        int dye = 15;
        if (item != null) {
            if (item.contains("BlockStateTag") || item.contains("BlockEntityTag")) return -1;
            if (item.contains(MODEL)) {
                if (!item.contains(MODEL, Tag.TAG_INT)) return -1;
                int model = item.getInt(MODEL);
                if (model < 1 || model > 16) return -1;
                dye = model - 1;
            }
        }
        return clicked.getOpposite().get3DDataValue() * 16 + dye;
    }

    static Direction support(int panel) {
        if (panel < 0 || panel >= 96) throw new IllegalArgumentException("Invalid panel state");
        return Direction.from3DDataValue(panel / 16);
    }

    static boolean supported(int panel, BlockGetter world, BlockPos pos) {
        Direction side = support(panel);
        BlockPos anchor = pos.relative(side);
        return world.getBlockState(anchor).isFaceSturdy(world, anchor, side.getOpposite());
    }

    static CompoundTag dyeTag(int panel) {
        var tag = new CompoundTag();
        tag.putInt(MODEL, 1 + panel % 16);
        return tag;
    }

    static ItemStack stack(BlockState state) {
        var result = new ItemStack(state.getBlock());
        result.setTag(dyeTag(state.getValue(RecoveredMaterials.GlowPanel.PANEL)));
        return result;
    }

    private RecoveredGlowPanels() {}
}
