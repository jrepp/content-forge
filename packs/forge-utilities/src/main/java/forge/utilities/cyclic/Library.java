// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import net.minecraft.block.BlockState;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

/** Files enchanted books into the Ender Bookshelves around it, by hand or by hopper. */
final class Library extends Machine {
    private static final int IN = 0, OUT = 1, RANGE = 4, PERIOD = 20;

    Library(BlockPos pos, BlockState state) { super(pos, state, 2); }

    /** Prefers a shelf that already has the enchantment. Returns null when no shelf has room. */
    private ItemStack file(World world, ItemStack book) {
        var shelves = new ArrayList<Bookshelf>();
        for (BlockPos next : BlockPos.iterateOutwards(pos, RANGE, RANGE, RANGE))
            if (world.isChunkLoaded(next) && world.getBlockEntity(next) instanceof Bookshelf shelf) shelves.add(shelf);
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

    @Override void tick(ServerWorld world) {
        if (timer > 0) { timer--; return; }
        timer = PERIOD;
        ItemStack in = stacks.get(IN);
        if (in.isEmpty() || !stacks.get(OUT).isEmpty()) return;
        ItemStack rest = in.isOf(Items.ENCHANTED_BOOK) ? file(world, in) : null;
        if (rest == null) setStack(OUT, removeStack(IN));
        else {
            // A book with more enchantments goes round again.
            boolean more = rest.isOf(Items.ENCHANTED_BOOK);
            setStack(IN, more ? rest : ItemStack.EMPTY);
            if (!more) setStack(OUT, rest);
        }
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        ItemStack held = player.getStackInHand(hand);
        if (!held.isOf(Items.ENCHANTED_BOOK) || held.getCount() != 1) return ActionResult.PASS;
        if (!player.getWorld().isClient) {
            ItemStack rest = file(world, held);
            if (rest != null) player.setStackInHand(hand, rest);
        }
        return ActionResult.success(player.getWorld().isClient);
    }

    @Override boolean accepts(int slot, ItemStack stack) { return slot == IN; }
    @Override boolean gives(int slot) { return slot == OUT; }
}
