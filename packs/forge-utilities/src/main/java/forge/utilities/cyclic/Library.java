// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** Files enchanted books into the Ender Bookshelves around it, by hand or by hopper. */
final class Library extends Machine {
    private static final int IN = 0, OUT = 1, RANGE = 4, PERIOD = 20;

    Library(BlockPos pos, BlockState state) { super(pos, state, 2); }

    /** Prefers a shelf that already has the enchantment. Returns null when no shelf has room. */
    private ItemStack file(Level world, ItemStack book) {
        var shelves = new ArrayList<Bookshelf>();
        for (BlockPos next : BlockPos.withinManhattan(worldPosition, RANGE, RANGE, RANGE))
            if (world.hasChunkAt(next) && world.getBlockEntity(next) instanceof Bookshelf shelf) shelves.add(shelf);
        for (Bookshelf shelf : shelves) {
            int quarter = shelf.matching(book);
            if (quarter >= 0) return shelf.add(book, quarter);
        }
        for (Bookshelf shelf : shelves) {
            int quarter = shelf.vacant();
            if (quarter >= 0) return shelf.add(book, quarter);
        }
        return null;
    }

    @Override void tick(ServerLevel world) {
        if (timer > 0) { timer--; return; }
        timer = PERIOD;
        ItemStack in = stacks.get(IN);
        if (in.isEmpty() || !stacks.get(OUT).isEmpty()) return;
        ItemStack rest = in.is(Items.ENCHANTED_BOOK) ? file(world, in) : null;
        if (rest == null) setItem(OUT, removeItemNoUpdate(IN));
        else {
            // A book with more enchantments goes round again.
            boolean more = rest.is(Items.ENCHANTED_BOOK);
            setItem(IN, more ? rest : ItemStack.EMPTY);
            if (!more) setItem(OUT, rest);
        }
    }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        ItemStack held = player.getItemInHand(hand);
        if (!held.is(Items.ENCHANTED_BOOK) || held.getCount() != 1) return InteractionResult.PASS;
        if (!player.level().isClientSide) {
            ItemStack rest = file(level, held);
            if (rest != null) player.setItemInHand(hand, rest);
        }
        return InteractionResult.sidedSuccess(player.level().isClientSide);
    }

    @Override boolean accepts(int slot, ItemStack stack) { return slot == IN; }
    @Override boolean gives(int slot) { return slot == OUT; }
}
