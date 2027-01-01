// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.List;
import java.util.function.BiPredicate;
import java.util.stream.IntStream;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.inventory.Inventories;
import net.minecraft.inventory.Inventory;
import net.minecraft.inventory.SidedInventory;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.screen.SimpleNamedScreenHandlerFactory;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.collection.DefaultedList;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.world.World;

/** Items, energy, a redstone switch and an optional tank. A machine adds its work in tick. */
abstract class Machine extends BlockEntity implements SidedInventory {
    static BlockEntityType<Machine> TYPE;
    static final int ENERGY = 64000;
    /** One draw from a flux cell. A cell gives 320 of them per coal, so a coal is worth 32,000 units. */
    private static final int CHARGE = 100;

    final DefaultedList<ItemStack> stacks;
    private final int[] slots;
    int energy, timer;
    boolean needsRedstone;
    Vat vat;

    Machine(BlockPos pos, BlockState state, int size) {
        super(TYPE, pos, state);
        stacks = DefaultedList.ofSize(size, ItemStack.EMPTY);
        slots = IntStream.range(0, size).toArray();
    }

    void tick(ServerWorld world) {}
    int comparator() { return 0; }

    /** Rows of the screen. Zero means the machine has none. */
    int rows() { return 0; }
    void layout(Panel panel) {}

    ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (rows() == 0) return ActionResult.PASS;
        if (!player.getWorld().isClient) player.openHandledScreen(new SimpleNamedScreenHandlerFactory(
            (id, inventory, viewer) -> new Panel(id, inventory, this), getCachedState().getBlock().getName()));
        return ActionResult.success(player.getWorld().isClient);
    }

    final boolean running() { return !needsRedstone || world.isReceivingRedstonePower(pos); }

    // The machinery module publishes its grid under this name. Neither module needs the other's classes.
    @SuppressWarnings("unchecked")
    private boolean draw() {
        var grid = FabricLoader.getInstance().getObjectShare().get("forge_machinery:draw_power");
        return grid instanceof BiPredicate<?, ?> source && ((BiPredicate<World, BlockPos>) source).test(world, pos);
    }

    /** Takes from the grid only what this piece of work still lacks. */
    final boolean pay(int cost) {
        while (energy < cost && draw()) energy += CHARGE;
        markDirty();
        if (energy < cost) return false;
        energy -= cost;
        return true;
    }

    /** Puts the stacks into the given slots, or changes nothing when they do not all fit. */
    final boolean store(List<ItemStack> incoming, int from, int to) {
        var after = new ArrayList<ItemStack>();
        for (int i = from; i < to; i++) after.add(stacks.get(i).copy());
        for (ItemStack next : incoming) {
            ItemStack rest = next.copy();
            for (ItemStack slot : after) {
                if (rest.isEmpty() || slot.isEmpty() || !ItemStack.canCombine(slot, rest)) continue;
                int moved = Math.min(rest.getCount(), slot.getMaxCount() - slot.getCount());
                slot.increment(moved);
                rest.decrement(moved);
            }
            for (int i = 0; i < after.size() && !rest.isEmpty(); i++)
                if (after.get(i).isEmpty()) after.set(i, rest.split(rest.getMaxCount()));
            if (!rest.isEmpty()) return false;
        }
        for (int i = from; i < to; i++) stacks.set(i, after.get(i - from));
        markDirty();
        return true;
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        if (stacks.size() > 0) Inventories.writeNbt(tag, stacks);
        tag.putInt("Energy", energy);
        tag.putInt("Timer", timer);
        tag.putBoolean("Redstone", needsRedstone);
        if (vat != null) vat.write(tag);
    }

    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        stacks.clear();
        Inventories.readNbt(tag, stacks);
        energy = MathHelper.clamp(tag.getInt("Energy"), 0, ENERGY);
        timer = Math.max(0, tag.getInt("Timer"));
        if (tag.contains("Redstone")) needsRedstone = tag.getBoolean("Redstone");
        if (vat != null) vat.read(tag);
    }

    boolean accepts(int slot, ItemStack stack) { return true; }
    boolean gives(int slot) { return true; }
    /** Slots that only a player fills, such as a recipe. */
    boolean edits(int slot) { return false; }

    @Override public int size() { return stacks.size(); }
    @Override public boolean isEmpty() { return stacks.stream().allMatch(ItemStack::isEmpty); }
    @Override public ItemStack getStack(int slot) { return stacks.get(slot); }
    @Override public void setStack(int slot, ItemStack stack) { stacks.set(slot, stack); markDirty(); }
    @Override public ItemStack removeStack(int slot, int count) {
        ItemStack taken = Inventories.splitStack(stacks, slot, count);
        if (!taken.isEmpty()) markDirty();
        return taken;
    }
    @Override public ItemStack removeStack(int slot) { return removeStack(slot, getStack(slot).getCount()); }
    @Override public void clear() { stacks.clear(); markDirty(); }
    @Override public boolean canPlayerUse(PlayerEntity player) { return Inventory.canPlayerUse(this, player); }
    @Override public final boolean isValid(int slot, ItemStack stack) { return accepts(slot, stack); }
    @Override public int[] getAvailableSlots(Direction side) { return slots; }
    @Override public final boolean canInsert(int slot, ItemStack stack, Direction side) { return accepts(slot, stack); }
    @Override public final boolean canExtract(int slot, ItemStack stack, Direction side) { return gives(slot); }
}
