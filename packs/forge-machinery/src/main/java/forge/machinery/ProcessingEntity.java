// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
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
    private static List<MachineRecipe> recipes;
    static final List<String> MACHINES = List.of("crusher", "enrichment_chamber", "metallurgic_infuser", ProcessingBlock.CELL);
    private static final int CYCLE = 80, CAPACITY = 4 * CYCLE, MAX_CABLES = 8;
    private static final int[] IN = {0}, OUT = {1}, INFUSION = {2};
    private final boolean cell, infuses;
    private final List<MachineRecipe> known;
    private final NonNullList<ItemStack> stacks;
    private int charge, progress;

    static void register(Map<String, Block> blocks) {
        cable = blocks.get("copper_flux_cable");
        recipes = MachineRecipe.load();
        TYPE = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, new ResourceLocation("forge_machinery:processor"),
            FabricBlockEntityTypeBuilder.create(ProcessingEntity::new, MACHINES.stream().map(blocks::get).toArray(Block[]::new)).build());
    }

    ProcessingEntity(BlockPos pos, BlockState state) {
        super(TYPE, pos, state);
        var block = (ProcessingBlock) state.getBlock();
        cell = block.cell;
        known = recipes.stream().filter(r -> r.machine().equals(block.machine)).toList();
        infuses = known.stream().anyMatch(r -> r.infusion() != null);
        stacks = NonNullList.withSize(cell ? 1 : infuses ? 3 : 2, ItemStack.EMPTY);
    }

    private MachineRecipe recipe() {
        ItemStack extra = infuses ? stacks.get(2) : ItemStack.EMPTY;
        for (var recipe : known) if (recipe.matches(stacks.get(0), extra)) return recipe;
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
        ItemStack output = stacks.get(1);
        MachineRecipe recipe = recipe();
        if (recipe == null) return;
        if (!output.isEmpty() && (!output.is(recipe.result()) || output.hasTag()
            || output.getCount() > output.getMaxStackSize() - recipe.count())) return;
        if (!drawPower(world, worldPosition)) return;
        if (++progress == CYCLE) {
            stacks.get(0).shrink(1);
            if (recipe.infusion() != null) stacks.get(2).shrink(1);
            if (output.isEmpty()) stacks.set(1, new ItemStack(recipe.result(), recipe.count()));
            else output.grow(recipe.count());
            progress = 0;
        }
        setChanged();
    }

    void interact(Player player, InteractionHand hand) {
        ItemStack held = player.getItemInHand(hand);
        int into = infuses && canPlaceItem(2, held) ? 2 : 0;
        ItemStack input = stacks.get(into);
        if (held.isEmpty()) {
            int slot = cell || player.isShiftKeyDown() ? 0 : 1;
            if (infuses && slot == 0 && input.isEmpty()) slot = 2;
            if (!stacks.get(slot).isEmpty()) player.getInventory().placeItemBackInInventory(removeItemNoUpdate(slot));
        } else if (canPlaceItem(into, held) && (input.isEmpty() ||
            (ItemStack.isSameItemSameTags(held, input) && input.getCount() < input.getMaxStackSize()))) {
            if (input.isEmpty()) setItem(into, held.copyWithCount(1));
            else input.grow(1);
            if (!player.isCreative()) held.shrink(1);
            setChanged();
        }
        player.displayClientMessage(Component.literal(cell
            ? "Flux cell  " + charge + "/" + CAPACITY + " energy · " + stacks.get(0).getCount() + " fuel"
            : getBlockState().getBlock().getName().getString() + "  " + progress + "/" + CYCLE + " · " + stacks.get(0).getCount() + " in"
                + (infuses ? " · " + stacks.get(2).getCount() + " to infuse" : "") + " · " + stacks.get(1).getCount() + " out"), true);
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
        progress = cell || recipe() == null ? 0 : Mth.clamp(nbt.getInt("Progress"), 0, CYCLE - 1);
    }

    @Override public int getContainerSize() { return stacks.size(); }
    @Override public boolean isEmpty() { return stacks.stream().allMatch(ItemStack::isEmpty); }
    @Override public ItemStack getItem(int slot) { return stacks.get(slot); }
    @Override public void setItem(int slot, ItemStack stack) {
        if (slot != 1 && !stack.is(stacks.get(slot).getItem())) progress = 0;
        stacks.set(slot, stack);
        setChanged();
    }
    @Override public ItemStack removeItem(int slot, int count) {
        ItemStack result = ContainerHelper.removeItem(stacks, slot, count);
        if (slot != 1 && stacks.get(slot).isEmpty()) progress = 0;
        if (!result.isEmpty()) setChanged();
        return result;
    }
    @Override public ItemStack removeItemNoUpdate(int slot) { return removeItem(slot, getItem(slot).getCount()); }
    @Override public void clearContent() { stacks.clear(); progress = 0; setChanged(); }
    @Override public boolean stillValid(Player player) { return Container.stillValidBlockEntity(this, player); }
    @Override public boolean canPlaceItem(int slot, ItemStack stack) {
        if (cell) return slot == 0 && (stack.is(Items.COAL) || stack.is(Items.CHARCOAL));
        return slot != 1 && known.stream().anyMatch(r -> stack.is(slot == 0 ? r.input() : r.infusion()));
    }
    @Override public int[] getSlotsForFace(Direction side) {
        // Hoppers fill from the top and, for what is infused, from a side. They empty a machine from below.
        if (!cell && side == Direction.DOWN) return OUT;
        return infuses && side != Direction.UP ? INFUSION : IN;
    }
    @Override public boolean canPlaceItemThroughFace(int slot, ItemStack stack, Direction side) { return canPlaceItem(slot, stack); }
    @Override public boolean canTakeItemThroughFace(int slot, ItemStack stack, Direction side) {
        return !cell && slot == 1 && side == Direction.DOWN;
    }
}
