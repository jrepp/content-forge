// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayDeque;
import java.util.HashSet;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.NonNullList;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.util.Mth;
import net.minecraft.world.Container;
import net.minecraft.world.ContainerHelper;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.WorldlyContainer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;

final class ProcessingEntity extends BlockEntity implements WorldlyContainer {
    static BlockEntityType<ProcessingEntity> TYPE;
    private static Block cable;
    private static Item ironDust, copperDust;
    private static final int CYCLE = 80, CAPACITY = 4 * CYCLE, MAX_CABLES = 8;
    private static final int[] IN = {0}, OUT = {1};
    private final boolean cell;
    private final NonNullList<ItemStack> stacks;
    private int charge, progress;

    static void register(Block crusher, Block fluxCell, Block wire) {
        cable = wire;
        ironDust = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_machinery:crushed_iron_dust")).orElseThrow();
        copperDust = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_machinery:crushed_copper_dust")).orElseThrow();
        TYPE = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, new ResourceLocation("forge_machinery:processor"),
            FabricBlockEntityTypeBuilder.create(ProcessingEntity::new, crusher, fluxCell).build());
    }

    ProcessingEntity(BlockPos pos, BlockState state) {
        super(TYPE, pos, state);
        cell = ((ProcessingBlock) state.getBlock()).cell;
        stacks = NonNullList.withSize(cell ? 1 : 2, ItemStack.EMPTY);
    }

    private static Item dust(ItemStack stack) {
        if (stack.is(Items.RAW_IRON)) return ironDust;
        if (stack.is(Items.RAW_COPPER)) return copperDust;
        return null;
    }

    // Fuel is consumed only on demand. All transfers happen on the server thread.
    boolean receiveCharge() {
        if (!cell || charge >= CAPACITY) return false;
        charge++;
        setChanged();
        return true;
    }

    private boolean supply() {
        if (!cell) return false;
        if (charge == 0) {
            ItemStack fuel = stacks.get(0);
            if (!canPlaceItem(0, fuel)) return false;
            fuel.shrink(1);
            charge = CAPACITY;
        }
        charge--;
        setChanged();
        return true;
    }

    static boolean drawPower(Level world, BlockPos pos) {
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
                    BlockPos target = here.relative(direction);
                    if (!seen.add(target) || !world.hasChunkAt(target)) continue;
                    BlockState state = world.getBlockState(target);
                    if (state.is(cable)) pending.add(target);
                    else if (state.getBlock() instanceof ProcessingBlock block && block.cell
                        && world.getBlockEntity(target) instanceof ProcessingEntity source && source.supply()) return true;
                }
            }
        }
        return false;
    }

    void process(Level world) {
        ItemStack input = stacks.get(0), output = stacks.get(1);
        Item item = dust(input);
        if (item == null) return;
        if (!output.isEmpty() && (!output.is(item) || output.hasTag() || output.getCount() > output.getMaxStackSize() - 2)) return;
        if (!drawPower(world, worldPosition)) return;
        if (++progress == CYCLE) {
            input.shrink(1);
            if (output.isEmpty()) stacks.set(1, new ItemStack(item, 2));
            else output.grow(2);
            progress = 0;
        }
        setChanged();
    }

    void interact(Player player, InteractionHand hand) {
        ItemStack held = player.getItemInHand(hand);
        ItemStack input = stacks.get(0);
        if (held.isEmpty()) {
            int slot = cell || player.isShiftKeyDown() ? 0 : 1;
            if (!stacks.get(slot).isEmpty()) player.getInventory().placeItemBackInInventory(removeItemNoUpdate(slot));
        } else if (canPlaceItem(0, held) && (input.isEmpty() ||
            (ItemStack.isSameItemSameTags(held, input) && input.getCount() < input.getMaxStackSize()))) {
            if (input.isEmpty()) setItem(0, held.copyWithCount(1));
            else input.grow(1);
            if (!player.isCreative()) held.shrink(1);
            setChanged();
        }
        player.displayClientMessage(Component.literal(cell
            ? "Flux cell  " + charge + "/" + CAPACITY + " energy · " + stacks.get(0).getCount() + " fuel"
            : "Crusher  " + progress + "/" + CYCLE + " · " + stacks.get(0).getCount() + " ore · " + stacks.get(1).getCount() + " dust"), true);
    }

    @Override public void saveAdditional(CompoundTag nbt) {
        super.saveAdditional(nbt);
        ContainerHelper.saveAllItems(nbt, stacks);
        if (cell) nbt.putInt("Charge", charge);
        else nbt.putInt("Progress", progress);
    }
    @Override public void load(CompoundTag nbt) {
        super.load(nbt);
        stacks.clear();
        ContainerHelper.loadAllItems(nbt, stacks);
        charge = Mth.clamp(nbt.getInt("Charge"), 0, CAPACITY);
        progress = dust(stacks.get(0)) == null ? 0 : Mth.clamp(nbt.getInt("Progress"), 0, CYCLE - 1);
    }

    @Override public int getContainerSize() { return stacks.size(); }
    @Override public boolean isEmpty() { return stacks.stream().allMatch(ItemStack::isEmpty); }
    @Override public ItemStack getItem(int slot) { return stacks.get(slot); }
    @Override public void setItem(int slot, ItemStack stack) {
        if (slot == 0 && !stack.is(stacks.get(0).getItem())) progress = 0;
        stacks.set(slot, stack);
        setChanged();
    }
    @Override public ItemStack removeItem(int slot, int count) {
        ItemStack result = ContainerHelper.removeItem(stacks, slot, count);
        if (slot == 0 && stacks.get(0).isEmpty()) progress = 0;
        if (!result.isEmpty()) setChanged();
        return result;
    }
    @Override public ItemStack removeItemNoUpdate(int slot) { return removeItem(slot, getItem(slot).getCount()); }
    @Override public void clearContent() { stacks.clear(); progress = 0; setChanged(); }
    @Override public boolean stillValid(Player player) { return Container.stillValidBlockEntity(this, player); }
    @Override public boolean canPlaceItem(int slot, ItemStack stack) {
        return slot == 0 && (cell ? stack.is(Items.COAL) || stack.is(Items.CHARCOAL) : dust(stack) != null);
    }
    @Override public int[] getSlotsForFace(Direction side) { return !cell && side == Direction.DOWN ? OUT : IN; }
    @Override public boolean canPlaceItemThroughFace(int slot, ItemStack stack, Direction side) { return canPlaceItem(slot, stack); }
    @Override public boolean canTakeItemThroughFace(int slot, ItemStack stack, Direction side) {
        return !cell && slot == 1 && side == Direction.DOWN;
    }
}
