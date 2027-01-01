// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;

/** Repairs one point of wear per tick for energy, and hands on what needs no repair. */
final class RepairAnvil extends Machine {
    private static final int IN = 0, OUT = 1, COST = 900;

    RepairAnvil(BlockPos pos, BlockState state) { super(pos, state, 2); }

    @Override void tick(ServerLevel world) {
        ItemStack tool = stacks.get(IN);
        if (tool.isEmpty() || !running()) return;
        if (tool.isDamaged()) {
            if (pay(COST)) tool.setDamageValue(tool.getDamageValue() - 1);
        } else if (stacks.get(OUT).isEmpty()) {
            setItem(OUT, removeItemNoUpdate(IN));
        }
    }

    @Override boolean accepts(int slot, ItemStack stack) { return slot == IN; }
    @Override boolean gives(int slot) { return slot == OUT; }

    @Override int rows() { return 1; }
    @Override void layout(Panel panel) {
        panel.slot(2, 0, IN);
        panel.slot(4, 0, OUT);
        panel.redstone(0, 0);
        panel.energy(8, 0);
    }
}
