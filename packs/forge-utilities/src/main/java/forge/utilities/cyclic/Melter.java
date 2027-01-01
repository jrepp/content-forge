// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.List;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

/** Turns items into fluids with the heat of lava next to it. It needs no energy. */
final class Melter extends Machine {
    private static final int PERIOD = 160, POUR = 500;
    private record Melt(List<Item> in, String medium, int volume) {}
    private static Melt melt(String medium, int volume, Item... in) { return new Melt(List.of(in), medium, volume); }
    // Cyclic's recipes that use its own crystals and peat follow with those items.
    private static final List<Melt> RECIPES = List.of(
        melt("water", 100, Items.SNOW_BLOCK), melt("water", 1000, Items.ICE), melt("lava", 1000, Items.OBSIDIAN),
        melt("xpjuice", 10, Items.GHAST_TEAR),
        melt("xpjuice", 10, Items.BONE, Items.ROTTEN_FLESH, Items.SPIDER_EYE, Items.GUNPOWDER),
        melt("amber", 100, Items.ACACIA_LOG), melt("amber", 100, Items.DARK_OAK_LOG),
        melt("amber", 1000, Items.ACACIA_LOG, Items.ACACIA_LOG, Items.VINE, Items.NETHERRACK),
        melt("amber", 1000, Items.DARK_OAK_LOG, Items.DARK_OAK_LOG, Items.VINE, Items.NETHERRACK),
        melt("poison", 2000, Items.POISONOUS_POTATO),
        melt("poison", 500, Items.FERMENTED_SPIDER_EYE, Items.FERMENTED_SPIDER_EYE, Items.ROTTEN_FLESH, Items.ROTTEN_FLESH),
        melt("biomass", 100, Items.LILY_PAD), melt("biomass", 100, Items.CARROT), melt("biomass", 50, Items.VINE),
        melt("biomass", 50, Items.CACTUS), melt("biomass", 25, Items.SHORT_GRASS), melt("biomass", 25, Items.WHEAT_SEEDS),
        melt("biomass", 100, Items.APPLE));

    private boolean locked;

    Melter(BlockPos pos, BlockState state) {
        super(pos, state, Hydrator.INPUTS);
        vat = new Vat(this, 16000, null);
        timer = PERIOD;
    }

    private int heat(ServerWorld world) {
        int heat = 0;
        for (Direction side : Direction.values()) {
            BlockPos next = pos.offset(side);
            if (!world.isChunkLoaded(next) || !world.getBlockState(next).isOf(Blocks.LAVA)) continue;
            heat += world.getFluidState(next).isStill() ? 2 : 1;
        }
        return heat;
    }

    @Override void tick(ServerWorld world) {
        // Cyclic moved this fluid with its own pipes. Until they exist, a tank underneath takes it.
        if (vat.volume > 0 && world.getBlockEntity(pos.down()) instanceof FluidTank below) vat.pour(below.vat, POUR);
        if (!running()) return;
        for (Melt recipe : RECIPES) {
            if (!Hydrator.matches(this, recipe.in, locked ? 2 : 1)) continue;
            int heat = heat(world);
            if (heat == 0) return;
            timer = Math.max(0, timer - heat);
            markDirty();
            if (timer > 0 || !vat.accepts(recipe.medium, recipe.volume)) return;
            timer = PERIOD;
            for (int i = 0; i < recipe.in.size(); i++) stacks.get(i).decrement(1);
            vat.add(recipe.medium, recipe.volume);
            return;
        }
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (!player.getWorld().isClient && vat.bucket(player, hand)) return ActionResult.CONSUME;
        return super.use(player, hand, hit);
    }

    @Override int comparator() { return 15 * vat.volume / vat.capacity; }
    @Override boolean accepts(int slot, ItemStack stack) { return !locked || ItemStack.canCombine(stacks.get(slot), stack); }
    @Override boolean gives(int slot) { return false; }
    @Override boolean edits(int slot) { return true; }

    @Override int rows() { return 1; }
    @Override void layout(Panel panel) {
        for (int i = 0; i < Hydrator.INPUTS; i++) panel.slot(i, 0, i);
        panel.redstone(5, 0);
        Hydrator.lock(panel, 6, 0, () -> locked, () -> locked ^= true);
        panel.fluid(8, 0);
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putBoolean("Locked", locked);
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        locked = tag.getBoolean("Locked");
        timer = Math.min(timer, PERIOD);
    }
}
