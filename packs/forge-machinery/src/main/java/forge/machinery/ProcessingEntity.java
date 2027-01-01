// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayDeque;
import java.util.HashSet;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.inventory.Inventories;
import net.minecraft.inventory.Inventory;
import net.minecraft.inventory.SidedInventory;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.text.Text;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.collection.DefaultedList;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.world.World;

final class ProcessingEntity extends BlockEntity implements SidedInventory {
    static BlockEntityType<ProcessingEntity> TYPE;
    private static Block cable;
    private static Item ironDust, copperDust;
    private static final int CYCLE = 80, CAPACITY = 4 * CYCLE, MAX_CABLES = 8;
    private static final int[] IN = {0}, OUT = {1};
    private final boolean cell;
    private final DefaultedList<ItemStack> stacks;
    private int charge, progress;

    static void register(Block crusher, Block fluxCell, Block wire) {
        cable = wire;
        ironDust = Registries.ITEM.getOrEmpty(new Identifier("forge_machinery:crushed_iron_dust")).orElseThrow();
        copperDust = Registries.ITEM.getOrEmpty(new Identifier("forge_machinery:crushed_copper_dust")).orElseThrow();
        TYPE = Registry.register(Registries.BLOCK_ENTITY_TYPE, new Identifier("forge_machinery:processor"),
            FabricBlockEntityTypeBuilder.create(ProcessingEntity::new, crusher, fluxCell).build());
    }

    ProcessingEntity(BlockPos pos, BlockState state) {
        super(TYPE, pos, state);
        cell = ((ProcessingBlock) state.getBlock()).cell;
        stacks = DefaultedList.ofSize(cell ? 1 : 2, ItemStack.EMPTY);
    }

    private static Item dust(ItemStack stack) {
        if (stack.isOf(Items.RAW_IRON)) return ironDust;
        if (stack.isOf(Items.RAW_COPPER)) return copperDust;
        return null;
    }

    // Fuel is consumed only on demand. All transfers happen on the server thread.
    boolean receiveCharge() {
        if (!cell || charge >= CAPACITY) return false;
        charge++;
        markDirty();
        return true;
    }

    private boolean supply() {
        if (!cell) return false;
        if (charge == 0) {
            ItemStack fuel = stacks.get(0);
            if (!isValid(0, fuel)) return false;
            fuel.decrement(1);
            charge = CAPACITY;
        }
        charge--;
        markDirty();
        return true;
    }

    static boolean drawPower(World world, BlockPos pos) {
        // Search by path length, so an elbow costs the same as a straight cable and
        // loops cannot drain a cell twice. Only expand cables in already loaded chunks.
        var pending = new ArrayDeque<BlockPos>();
        var seen = new HashSet<BlockPos>();
        pending.add(pos);
        seen.add(pos);
        for (int distance = 0; distance <= MAX_CABLES && !pending.isEmpty(); distance++) {
            for (int width = pending.size(); width > 0; width--) {
                var here = pending.remove();
                for (Direction direction : Direction.values()) {
                    BlockPos target = here.offset(direction);
                    if (!seen.add(target) || !world.isChunkLoaded(target)) continue;
                    BlockState state = world.getBlockState(target);
                    if (state.isOf(cable)) pending.add(target);
                    else if (state.getBlock() instanceof ProcessingBlock block && block.cell
                        && world.getBlockEntity(target) instanceof ProcessingEntity source && source.supply()) return true;
                }
            }
        }
        return false;
    }

    void process(World world) {
        ItemStack input = stacks.get(0), output = stacks.get(1);
        Item item = dust(input);
        if (item == null) return;
        if (!output.isEmpty() && (!output.isOf(item) || output.hasNbt() || output.getCount() > output.getMaxCount() - 2)) return;
        if (!drawPower(world, pos)) return;
        if (++progress == CYCLE) {
            input.decrement(1);
            if (output.isEmpty()) stacks.set(1, new ItemStack(item, 2));
            else output.increment(2);
            progress = 0;
        }
        markDirty();
    }

    void interact(PlayerEntity player, Hand hand) {
        ItemStack held = player.getStackInHand(hand);
        ItemStack input = stacks.get(0);
        if (held.isEmpty()) {
            int slot = cell || player.isSneaking() ? 0 : 1;
            if (!stacks.get(slot).isEmpty()) player.getInventory().offerOrDrop(removeStack(slot));
        } else if (isValid(0, held) && (input.isEmpty() ||
            (ItemStack.canCombine(held, input) && input.getCount() < input.getMaxCount()))) {
            if (input.isEmpty()) setStack(0, held.copyWithCount(1));
            else input.increment(1);
            if (!player.isCreative()) held.decrement(1);
            markDirty();
        }
        player.sendMessage(Text.literal(cell
            ? "Flux cell  " + charge + "/" + CAPACITY + " energy · " + stacks.get(0).getCount() + " fuel"
            : "Crusher  " + progress + "/" + CYCLE + " · " + stacks.get(0).getCount() + " ore · " + stacks.get(1).getCount() + " dust"), true);
    }

    @Override public void writeNbt(NbtCompound nbt) {
        super.writeNbt(nbt);
        Inventories.writeNbt(nbt, stacks);
        if (cell) nbt.putInt("Charge", charge);
        else nbt.putInt("Progress", progress);
    }
    @Override public void readNbt(NbtCompound nbt) {
        super.readNbt(nbt);
        stacks.clear();
        Inventories.readNbt(nbt, stacks);
        charge = MathHelper.clamp(nbt.getInt("Charge"), 0, CAPACITY);
        progress = dust(stacks.get(0)) == null ? 0 : MathHelper.clamp(nbt.getInt("Progress"), 0, CYCLE - 1);
    }

    @Override public int size() { return stacks.size(); }
    @Override public boolean isEmpty() { return stacks.stream().allMatch(ItemStack::isEmpty); }
    @Override public ItemStack getStack(int slot) { return stacks.get(slot); }
    @Override public void setStack(int slot, ItemStack stack) {
        if (slot == 0 && !stack.isOf(stacks.get(0).getItem())) progress = 0;
        stacks.set(slot, stack);
        markDirty();
    }
    @Override public ItemStack removeStack(int slot, int count) {
        ItemStack result = Inventories.splitStack(stacks, slot, count);
        if (slot == 0 && stacks.get(0).isEmpty()) progress = 0;
        if (!result.isEmpty()) markDirty();
        return result;
    }
    @Override public ItemStack removeStack(int slot) { return removeStack(slot, getStack(slot).getCount()); }
    @Override public void clear() { stacks.clear(); progress = 0; markDirty(); }
    @Override public boolean canPlayerUse(PlayerEntity player) { return Inventory.canPlayerUse(this, player); }
    @Override public boolean isValid(int slot, ItemStack stack) {
        return slot == 0 && (cell ? stack.isOf(Items.COAL) || stack.isOf(Items.CHARCOAL) : dust(stack) != null);
    }
    @Override public int[] getAvailableSlots(Direction side) { return !cell && side == Direction.DOWN ? OUT : IN; }
    @Override public boolean canInsert(int slot, ItemStack stack, Direction side) { return isValid(slot, stack); }
    @Override public boolean canExtract(int slot, ItemStack stack, Direction side) {
        return !cell && slot == 1 && side == Direction.DOWN;
    }
}
