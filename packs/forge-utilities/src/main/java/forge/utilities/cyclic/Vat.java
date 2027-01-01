// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.transfer.v1.fluid.FluidConstants;
import net.fabricmc.fabric.api.transfer.v1.fluid.FluidStorageUtil;
import net.fabricmc.fabric.api.transfer.v1.fluid.FluidVariant;
import net.fabricmc.fabric.api.transfer.v1.storage.base.SingleSlotStorage;
import net.fabricmc.fabric.api.transfer.v1.transaction.TransactionContext;
import net.fabricmc.fabric.api.transfer.v1.transaction.base.SnapshotParticipant;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.util.Mth;
import net.minecraft.util.StringRepresentable;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.ItemUtils;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.level.material.Fluids;

/**
 * A tank measured in millibuckets. It holds fluids by name, because a recovered world contains many that no
 * module registers yet. Only water and lava can be exchanged with other mods.
 */
final class Vat extends SnapshotParticipant<Vat.Contents> implements SingleSlotStorage<FluidVariant> {
    record Contents(String medium, int volume) {}
    private static final long DROPLETS = FluidConstants.BUCKET / 1000;
    static final int BUCKET = 1000;

    enum Look implements StringRepresentable {
        EMPTY, WATER, LAVA, MILK, FUEL, OIL, BIOMASS, MEAT, OTHER;
        @Override public String getSerializedName() { return name().toLowerCase(java.util.Locale.ROOT); }
    }

    private final Machine owner;
    final int capacity;
    /** Restricts what may flow in. Null accepts everything. */
    private final String only;
    String medium = "";
    int volume;

    Vat(Machine owner, int capacity, String only) {
        this.owner = owner;
        this.capacity = capacity;
        this.only = only;
    }

    boolean accepts(String kind, int amount) {
        return amount > 0 && amount <= capacity - volume && (only == null || only.equals(kind))
            && (volume == 0 || medium.equals(kind));
    }

    void add(String kind, int amount) {
        if (!accepts(kind, amount)) throw new IllegalArgumentException("Tank cannot take " + kind);
        medium = kind;
        volume += amount;
        owner.setChanged();
    }

    void remove(int amount) {
        if (amount < 0 || amount > volume) throw new IllegalArgumentException("Tank holds less");
        volume -= amount;
        if (volume == 0) medium = "";
        owner.setChanged();
    }

    /** Moves what fits, up to the limit. */
    void pour(Vat target, int limit) {
        int amount = Math.min(limit, Math.min(volume, target.capacity - target.volume));
        if (!target.accepts(medium, amount)) return;
        target.add(medium, amount);
        remove(amount);
    }

    boolean bucket(Player player, InteractionHand hand) {
        if (FluidStorageUtil.interactWithFluidStorage(this, player, hand)) return true;
        ItemStack held = player.getItemInHand(hand);
        if (held.is(Items.MILK_BUCKET) && accepts("milk", BUCKET)) {
            add("milk", BUCKET);
            player.setItemInHand(hand, ItemUtils.createFilledResult(held, player, new ItemStack(Items.BUCKET)));
            return true;
        }
        if (held.is(Items.BUCKET) && volume >= BUCKET && look() == Look.MILK) {
            remove(BUCKET);
            player.setItemInHand(hand, ItemUtils.createFilledResult(held, player, new ItemStack(Items.MILK_BUCKET)));
            return true;
        }
        return false;
    }

    Look look() {
        if (volume == 0) return Look.EMPTY;
        if (medium.startsWith("milk")) return Look.MILK;
        return switch (medium) {
            case "water" -> Look.WATER;
            case "lava" -> Look.LAVA;
            case "fuel", "diesel", "kerosene", "lpg", "gasoline" -> Look.FUEL;
            case "oil" -> Look.OIL;
            case "biomass" -> Look.BIOMASS;
            case "meat" -> Look.MEAT;
            default -> Look.OTHER;
        };
    }

    int quarter() { return Mth.clamp(Mth.positiveCeilDiv(volume * 4, capacity), 1, 4); }

    String describe() {
        return volume == 0 ? "Empty" : volume + " / " + capacity + " mB " + medium.replace('_', ' ');
    }

    void write(CompoundTag tag) {
        // An empty tank writes nothing, so its item stacks with a new one.
        if (volume == 0) return;
        tag.putString("Medium", medium);
        tag.putInt("Volume", volume);
    }

    void read(CompoundTag tag) {
        volume = Mth.clamp(tag.getInt("Volume"), 0, capacity);
        medium = volume == 0 ? "" : tag.getString("Medium");
        if (medium.isEmpty()) volume = 0;
    }

    private static String name(FluidVariant fluid) {
        if (fluid.hasNbt()) return null;
        return fluid.isOf(Fluids.WATER) ? "water" : fluid.isOf(Fluids.LAVA) ? "lava" : null;
    }

    @Override public long insert(FluidVariant fluid, long droplets, TransactionContext transaction) {
        String kind = name(fluid);
        int amount = (int) Math.min(droplets / DROPLETS, capacity - volume);
        if (kind == null || !accepts(kind, amount)) return 0;
        updateSnapshots(transaction);
        medium = kind;
        volume += amount;
        return amount * DROPLETS;
    }

    @Override public long extract(FluidVariant fluid, long droplets, TransactionContext transaction) {
        int amount = (int) Math.min(droplets / DROPLETS, volume);
        if (amount <= 0 || !medium.equals(name(fluid))) return 0;
        updateSnapshots(transaction);
        volume -= amount;
        if (volume == 0) medium = "";
        return amount * DROPLETS;
    }

    @Override public boolean isResourceBlank() { return getResource().isBlank(); }
    @Override public FluidVariant getResource() {
        Fluid fluid = medium.equals("water") ? Fluids.WATER : medium.equals("lava") ? Fluids.LAVA : Fluids.EMPTY;
        return FluidVariant.of(fluid);
    }
    @Override public long getAmount() { return isResourceBlank() ? 0 : volume * DROPLETS; }
    @Override public long getCapacity() { return capacity * DROPLETS; }
    @Override protected Contents createSnapshot() { return new Contents(medium, volume); }
    @Override protected void readSnapshot(Contents before) { medium = before.medium; volume = before.volume; }
    @Override protected void onFinalCommit() { owner.setChanged(); }
}
