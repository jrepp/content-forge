// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.List;
import java.util.function.BiPredicate;
import java.util.stream.IntStream;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.NonNullList;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.Mth;
import net.minecraft.world.Container;
import net.minecraft.world.ContainerHelper;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.WorldlyContainer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** Items, energy, a redstone switch and an optional tank. A machine adds its work in tick. */
abstract class Machine extends BlockEntity implements WorldlyContainer {
    static BlockEntityType<Machine> TYPE;
    static final int ENERGY = 64000;
    /** One draw from a flux cell. A cell gives 320 of them per coal, so a coal is worth 32,000 units. */
    private static final int CHARGE = 100;

    final NonNullList<ItemStack> stacks;
    private final int[] slots;
    int energy, timer;
    boolean needsRedstone;
    Vat vat;

    Machine(BlockPos pos, BlockState state, int size) {
        super(TYPE, pos, state);
        stacks = NonNullList.withSize(size, ItemStack.EMPTY);
        slots = IntStream.range(0, size).toArray();
    }

    void tick(ServerLevel world) {}
    int comparator() { return 0; }

    /** Rows of the screen. Zero means the machine has none. */
    int rows() { return 0; }
    void layout(Panel panel) {}

    InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        if (rows() == 0) return InteractionResult.PASS;
        if (!player.level().isClientSide) player.openMenu(new SimpleMenuProvider(
            (id, inventory, viewer) -> new Panel(id, inventory, this), getBlockState().getBlock().getName()));
        return InteractionResult.sidedSuccess(player.level().isClientSide);
    }

    final boolean running() { return !needsRedstone || level.hasNeighborSignal(worldPosition); }

    // The machinery module publishes its grid under this name. Neither module needs the other's classes.
    @SuppressWarnings("unchecked")
    private boolean draw() {
        var grid = FabricLoader.getInstance().getObjectShare().get("forge_machinery:draw_power");
        return grid instanceof BiPredicate<?, ?> source && ((BiPredicate<Level, BlockPos>) source).test(level, worldPosition);
    }

    /** Takes from the grid only what this piece of work still lacks. */
    final boolean pay(int cost) {
        while (energy < cost && draw()) energy += CHARGE;
        setChanged();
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
                if (rest.isEmpty() || slot.isEmpty() || !ItemStack.isSameItemSameTags(slot, rest)) continue;
                int moved = Math.min(rest.getCount(), slot.getMaxStackSize() - slot.getCount());
                slot.grow(moved);
                rest.shrink(moved);
            }
            for (int i = 0; i < after.size() && !rest.isEmpty(); i++)
                if (after.get(i).isEmpty()) after.set(i, rest.split(rest.getMaxStackSize()));
            if (!rest.isEmpty()) return false;
        }
        for (int i = from; i < to; i++) stacks.set(i, after.get(i - from));
        setChanged();
        return true;
    }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        if (stacks.size() > 0) ContainerHelper.saveAllItems(tag, stacks);
        tag.putInt("Energy", energy);
        tag.putInt("Timer", timer);
        tag.putBoolean("Redstone", needsRedstone);
        if (vat != null) vat.write(tag);
    }

    @Override public void load(CompoundTag tag) {
        super.load(tag);
        stacks.clear();
        ContainerHelper.loadAllItems(tag, stacks);
        energy = Mth.clamp(tag.getInt("Energy"), 0, ENERGY);
        timer = Math.max(0, tag.getInt("Timer"));
        if (tag.contains("Redstone")) needsRedstone = tag.getBoolean("Redstone");
        if (vat != null) vat.read(tag);
    }

    boolean accepts(int slot, ItemStack stack) { return true; }
    boolean gives(int slot) { return true; }
    /** Slots that only a player fills, such as a recipe. */
    boolean edits(int slot) { return false; }

    @Override public int getContainerSize() { return stacks.size(); }
    @Override public boolean isEmpty() { return stacks.stream().allMatch(ItemStack::isEmpty); }
    @Override public ItemStack getItem(int slot) { return stacks.get(slot); }
    @Override public void setItem(int slot, ItemStack stack) { stacks.set(slot, stack); setChanged(); }
    @Override public ItemStack removeItem(int slot, int count) {
        ItemStack taken = ContainerHelper.removeItem(stacks, slot, count);
        if (!taken.isEmpty()) setChanged();
        return taken;
    }
    @Override public ItemStack removeItemNoUpdate(int slot) { return removeItem(slot, getItem(slot).getCount()); }
    @Override public void clearContent() { stacks.clear(); setChanged(); }
    @Override public boolean stillValid(Player player) { return Container.stillValidBlockEntity(this, player); }
    @Override public final boolean canPlaceItem(int slot, ItemStack stack) { return accepts(slot, stack); }
    @Override public int[] getSlotsForFace(Direction side) { return slots; }
    @Override public final boolean canPlaceItemThroughFace(int slot, ItemStack stack, Direction side) { return accepts(slot, stack); }
    @Override public final boolean canTakeItemThroughFace(int slot, ItemStack stack, Direction side) { return gives(slot); }
}
