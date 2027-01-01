// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.state.BlockState;

/** Destroys whatever is put into it. */
final class TrashVoid extends Machine {
    private boolean items = true, fluid = true;

    TrashVoid(BlockPos pos, BlockState state) {
        super(pos, state, 8);
        vat = new Vat(this, 16000, null);
    }

    @Override void tick(ServerLevel world) {
        if (!running()) return;
        if (items && !isEmpty()) clearContent();
        if (fluid && vat.volume > 0) vat.remove(vat.volume);
    }

    // Pipes must not use a switched off side as a store.
    @Override boolean accepts(int slot, ItemStack stack) { return items; }

    @Override int rows() { return 2; }
    @Override void layout(Panel panel) {
        for (int i = 0; i < 8; i++) panel.slot(i, 0, i);
        panel.redstone(0, 1);
        panel.button(1, 1, () -> Panel.label(Items.CHEST, items ? "Destroys items" : "Keeps items"), () -> items ^= true);
        panel.button(2, 1, () -> Panel.label(Items.BUCKET, fluid ? "Destroys fluids" : "Keeps fluids"), () -> fluid ^= true);
    }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        tag.putBoolean("DoItems", items);
        tag.putBoolean("DoFluid", fluid);
    }
    @Override public void load(CompoundTag tag) {
        super.load(tag);
        items = !tag.contains("DoItems") || tag.getBoolean("DoItems");
        fluid = !tag.contains("DoFluid") || tag.getBoolean("DoFluid");
    }
}
