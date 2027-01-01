// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.block.BlockState;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.ActionResult;
import net.minecraft.util.DyeColor;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.entity.player.PlayerEntity;

/** Soaks up to four items, each in its own slot, with water. */
final class Hydrator extends Machine {
    static final int INPUTS = 4;
    private static final int PERIOD = 10, COST = 10, WATER = 25;
    private record Soak(List<Item> in, Item out, int count) {}
    private static final List<Soak> RECIPES = new ArrayList<>();

    private static void add(Item out, int count, Item... in) { RECIPES.add(new Soak(List.of(in), out, count)); }
    private static Item dyed(DyeColor color, String kind) {
        return Registries.ITEM.getOrEmpty(new Identifier(color.getName() + "_" + kind)).orElseThrow();
    }

    static {
        add(Items.FARMLAND, 1, Items.DIRT);
        add(Items.GRASS_BLOCK, 2, Items.SHORT_GRASS, Items.DIRT, Items.SHORT_GRASS, Items.DIRT);
        add(Items.DIRT_PATH, 1, Items.GRASS_BLOCK);
        add(Items.CLAY_BALL, 1, Items.BRICK);
        add(Items.COBBLESTONE, 1, Items.STONE);
        add(Items.MOSSY_COBBLESTONE, 1, Items.COBBLESTONE);
        add(Items.MOSSY_COBBLESTONE_WALL, 1, Items.COBBLESTONE_WALL);
        add(Items.MOSSY_STONE_BRICKS, 1, Items.STONE_BRICKS);
        add(Items.CLAY, 1, Items.TERRACOTTA);
        add(Items.GRAVEL, 1, Items.DIRT, Items.DIRT, Items.DIRT, Items.FLINT);
        add(Items.MYCELIUM, 1, Items.COARSE_DIRT, Items.RED_MUSHROOM_BLOCK, Items.BROWN_MUSHROOM_BLOCK, Items.DIRT_PATH);
        add(Items.ICE, 1, Items.SNOW_BLOCK, Items.SNOW_BLOCK, Items.SNOW_BLOCK, Items.SNOW_BLOCK);
        add(Items.PACKED_ICE, 1, Items.ICE, Items.ICE, Items.ICE, Items.ICE);
        for (DyeColor color : DyeColor.values()) {
            add(dyed(color, "concrete"), 1, dyed(color, "concrete_powder"));
            if (color != DyeColor.WHITE) add(Items.WHITE_WOOL, 1, dyed(color, "wool"));
            if (color != DyeColor.GRAY) add(dyed(color, "terracotta"), 1, dyed(color, "glazed_terracotta"));
        }
        add(Items.PRISMARINE_CRYSTALS, 2, Items.PRISMARINE_SHARD, Items.GLOWSTONE_DUST, Items.PRISMARINE_SHARD, Items.PRISMARINE_SHARD);
        add(Items.LILY_PAD, 2, Items.CACTUS, Items.VINE, Items.SHORT_GRASS, Items.WHEAT_SEEDS);
        add(Items.BROWN_MUSHROOM_BLOCK, 1, Items.BROWN_MUSHROOM, Items.BROWN_MUSHROOM, Items.BROWN_MUSHROOM, Items.BROWN_MUSHROOM);
        add(Items.RED_MUSHROOM_BLOCK, 1, Items.RED_MUSHROOM, Items.RED_MUSHROOM, Items.RED_MUSHROOM, Items.RED_MUSHROOM);
    }

    private boolean locked;

    Hydrator(BlockPos pos, BlockState state) {
        super(pos, state, 2 * INPUTS);
        vat = new Vat(this, 10000, "water");
        timer = PERIOD;
    }

    /** Matches slot by slot. An empty recipe slot needs an empty machine slot. */
    static boolean matches(Machine machine, List<Item> in, int least) {
        for (int i = 0; i < INPUTS; i++) {
            ItemStack stack = machine.stacks.get(i);
            if (i >= in.size() ? !stack.isEmpty() : !stack.isOf(in.get(i)) || stack.getCount() < least) return false;
        }
        return true;
    }

    @Override void tick(ServerWorld world) {
        if (!running() || vat.volume < WATER) return;
        for (Soak recipe : RECIPES) {
            if (!matches(this, recipe.in, locked ? 2 : 1)) continue;
            if (!pay(COST) || --timer > 0) return;
            timer = PERIOD;
            if (!store(List.of(new ItemStack(recipe.out, recipe.count)), INPUTS, 2 * INPUTS)) return;
            for (int i = 0; i < recipe.in.size(); i++) stacks.get(i).decrement(1);
            vat.remove(WATER);
            return;
        }
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (!player.getWorld().isClient && vat.bucket(player, hand)) return ActionResult.CONSUME;
        return super.use(player, hand, hit);
    }

    // A locked machine keeps one of each item, so only the same items may follow.
    @Override boolean accepts(int slot, ItemStack stack) {
        return slot < INPUTS && (!locked || ItemStack.canCombine(stacks.get(slot), stack));
    }
    @Override boolean gives(int slot) { return slot >= INPUTS; }
    @Override boolean edits(int slot) { return slot < INPUTS; }

    @Override int rows() { return 2; }
    @Override void layout(Panel panel) {
        for (int i = 0; i < INPUTS; i++) {
            panel.slot(i, 0, i);
            panel.slot(5 + i, 0, INPUTS + i);
        }
        panel.redstone(0, 1);
        lock(panel, 1, 1, () -> locked, () -> locked ^= true);
        panel.fluid(7, 1);
        panel.energy(8, 1);
    }
    static void lock(Panel panel, int column, int row, java.util.function.BooleanSupplier locked, Runnable press) {
        panel.button(column, row, () -> Panel.label(locked.getAsBoolean() ? Items.IRON_DOOR : Items.OAK_DOOR,
            locked.getAsBoolean() ? "Recipe locked" : "Accepts any recipe"), press);
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putBoolean("Locked", locked);
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        locked = tag.getBoolean("Locked");
    }
}
