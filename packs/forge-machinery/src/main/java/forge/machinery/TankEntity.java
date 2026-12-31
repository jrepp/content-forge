// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.*;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.state.property.Properties;
import net.minecraft.text.Text;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.World;

final class TankEntity extends BlockEntity {
    static BlockEntityType<TankEntity> TYPE;
    static Block smelter;
    private static Block pipe, tube, separator, generator;
    private static final Identifier JETPACK = new Identifier("forge_utilities:jetpack");
    private static final int CAPACITY = 16000, INGOT = 144, BUCKET = 1000, MAX_PIPES = 64;
    private enum Medium {
        WATER(false, Items.WATER_BUCKET), LAVA(false, Items.LAVA_BUCKET),
        MOLTEN_IRON(false, Items.IRON_INGOT), MOLTEN_COPPER(false, Items.COPPER_INGOT),
        HYDROGEN(true, null), OXYGEN(true, null), TRITIUM(true, null), DEUTERIUM(true, null), LITHIUM(true, null),
        LIQUID_HYDROGEN(false, null), SEED_OIL(false, null), OIL(false, null),
        APPLE_BRANDY(false, null), CHERRY_BRANDY(false, null), HEAVYWATER(false, null),
        SEWAGE(false, null), BLOOD(false, null), MANYULLYN(false, null), STONE(false, null),
        XPJUICE(false, null), GLOWSTONE(false, null), STEEL(false, null), SAND(false, null),
        MANA_FLUID(false, null);

        final boolean gas;
        final Item container;
        Medium(boolean gas, Item container) { this.gas = gas; this.container = container; }
        boolean metal() { return this == MOLTEN_IRON || this == MOLTEN_COPPER; }
        String id() { return name().toLowerCase(Locale.ROOT); }
    }

    private final boolean gas;
    private Medium stored;
    private int amount;
    private int capacity = CAPACITY;

    static void register(Map<String, Block> blocks) {
        smelter = blocks.get("alloy_smelter");
        separator = blocks.get("electrolytic_separator");
        generator = blocks.get("hydrogen_generator");
        pipe = blocks.get("mechanical_pipe");
        tube = blocks.get("pressurized_tube");
        TYPE = Registry.register(Registries.BLOCK_ENTITY_TYPE, new Identifier("forge_machinery:tank"),
            FabricBlockEntityTypeBuilder.create(TankEntity::new, blocks.get("liquid_tank"), blocks.get("gas_tank")).build());
    }

    TankEntity(BlockPos pos, BlockState state) {
        super(TYPE, pos, state);
        gas = ((TankBlock) state.getBlock()).gas;
    }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putString("Medium", stored == null ? "" : stored.id());
        tag.putInt("Volume", amount);
        tag.putInt("Capacity", capacity);
    }

    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        amount = 0;
        stored = null;
        int saved = tag.getInt("Capacity");
        // Larger tiers exist only on migrated tanks. Ordinary tanks keep their original limit.
        capacity = switch (saved) {
            case 32000, 64000, 128000 -> saved;
            case 256000, 512000 -> gas ? saved : CAPACITY;
            default -> CAPACITY;
        };
        int volume = tag.getInt("Volume");
        if (volume <= 0 || volume > capacity) return;
        for (Medium kind : Medium.values()) {
            if (gas == kind.gas && kind.id().equals(tag.getString("Medium"))) {
                stored = kind;
                amount = volume;
                break;
            }
        }
    }

    private boolean accepts(Medium kind, int volume) {
        return gas == kind.gas && (stored == null || kind == stored) && volume <= capacity - amount;
    }

    private void add(Medium kind, int volume) {
        stored = kind;
        amount += volume;
        markDirty();
    }

    private void remove(int volume) {
        amount -= volume;
        if (amount == 0) stored = null;
        markDirty();
    }

    void interact(PlayerEntity player, Hand hand) {
        ItemStack held = player.getStackInHand(hand);
        if (stored == Medium.HYDROGEN && JETPACK.equals(Registries.ITEM.getId(held.getItem()))) {
            // Same per-stack fuel ledger as the utility pack. No dependency on its Java classes.
            int left = Math.max(0, held.getOrCreateNbt().getInt("ThrustTicks"));
            int ticks = Math.min(amount / 10, 200 - left);
            if (ticks > 0) {
                held.getOrCreateNbt().putInt("ThrustTicks", left + ticks);
                remove(10 * ticks);
            }
            player.sendMessage(Text.literal("Jetpack • " + Math.min(200, left + ticks) + " / 200 thrust ticks"), true);
            return;
        }
        Medium incoming = held.isOf(Items.WATER_BUCKET) ? Medium.WATER : held.isOf(Items.LAVA_BUCKET) ? Medium.LAVA : null;
        if (incoming != null && accepts(incoming, BUCKET)) {
            add(incoming, BUCKET);
            player.setStackInHand(hand, ItemUsage.exchangeStack(held, player, new ItemStack(Items.BUCKET)));
        } else if (held.isOf(Items.BUCKET) && amount >= BUCKET && (stored == Medium.WATER || stored == Medium.LAVA)) {
            player.setStackInHand(hand, ItemUsage.exchangeStack(held, player, new ItemStack(stored.container)));
            remove(BUCKET);
        } else if (held.isEmpty() && player.isSneaking() && amount >= INGOT && stored.metal()) {
            player.getInventory().offerOrDrop(new ItemStack(stored.container));
            remove(INGOT);
        }
        player.sendMessage(Text.literal((stored == null ? "Empty" : stored.id().replace('_', ' ')) + " • " + amount + " / " + capacity + " mB"), true);
    }

    // All endpoints are resolved and capacity checked on the server thread before any debit.
    static void melt(World world, BlockPos pos, Direction front, PlayerEntity player, Hand hand) {
        ItemStack held = player.getStackInHand(hand);
        Medium metal = held.isOf(Items.IRON_INGOT) ? Medium.MOLTEN_IRON : held.isOf(Items.COPPER_INGOT) ? Medium.MOLTEN_COPPER : null;
        if (metal != null) {
            TankEntity output = outlet(world, pos.offset(front), metal, INGOT, null);
            if (output != null && ProcessingEntity.drawPower(world, pos)) {
                output.add(metal, INGOT);
                if (!player.isCreative()) held.decrement(1);
                player.sendMessage(Text.literal("Melted 144 mB • " + metal.id().replace('_', ' ')), true);
                return;
            }
        }
        player.sendMessage(Text.literal("Use iron or copper • Requires power and a liquid tank on the front outlet"), true);
    }

    void pump(World world) {
        if (stored == null || !world.isReceivingRedstonePower(pos)) return;
        for (Direction face : Direction.values()) {
            if (route(world, pos.offset(face), gas ? tube : pipe, target -> {
                if (target.equals(pos)) return false;
                if (stored == Medium.HYDROGEN && amount >= 400 && world.getBlockState(target).isOf(generator))
                    return generate(world, target);
                if (stored == Medium.WATER && amount >= 100 && world.getBlockState(target).isOf(separator))
                    return separate(world, target);
                if (!(world.getBlockEntity(target) instanceof TankEntity tank) || world.isReceivingRedstonePower(target)) return false;
                int volume = Math.min(amount, Math.min(BUCKET, tank.capacity - tank.amount));
                if (stored.metal()) volume -= volume % INGOT;
                if (volume == 0 || !tank.accepts(stored, volume)) return false;
                tank.add(stored, volume);
                remove(volume);
                return true;
            })) return;
        }
    }

    // Two electrolysis cycles produce one charge, so a closed loop always loses energy.
    private boolean generate(World world, BlockPos machine) {
        if (!(world.getBlockEntity(machine.down()) instanceof ProcessingEntity cell)) return false;
        for (Direction face : Direction.values()) {
            BlockPos source = find(world, machine.offset(face), tube, p ->
                world.getBlockEntity(p) instanceof TankEntity tank && tank.stored == Medium.OXYGEN
                    && tank.amount >= 200 && !world.isReceivingRedstonePower(p));
            if (source == null) continue;
            if (!(world.getBlockEntity(source) instanceof TankEntity oxygen) || !cell.receiveCharge()) return false;
            oxygen.remove(200);
            remove(400);
            return true;
        }
        return false;
    }

    private boolean separate(World world, BlockPos machine) {
        Direction front = world.getBlockState(machine).get(Properties.HORIZONTAL_FACING);
        TankEntity hydrogen = outlet(world, machine.offset(front.rotateYCounterclockwise()), Medium.HYDROGEN, 200, null);
        if (hydrogen == null) return false;
        TankEntity oxygen = outlet(world, machine.offset(front.rotateYClockwise()), Medium.OXYGEN, 100, hydrogen);
        if (oxygen == null || !ProcessingEntity.drawPower(world, machine)) return false;
        hydrogen.add(Medium.HYDROGEN, 200);
        oxygen.add(Medium.OXYGEN, 100);
        remove(100);
        return true;
    }

    private static TankEntity outlet(World world, BlockPos start, Medium kind, int volume, TankEntity exclude) {
        BlockPos target = find(world, start, kind.gas ? tube : pipe, p ->
            world.getBlockEntity(p) instanceof TankEntity tank && tank != exclude && tank.accepts(kind, volume)
                && !world.isReceivingRedstonePower(p));
        return target == null ? null : (TankEntity) world.getBlockEntity(target);
    }

    private static boolean route(World world, BlockPos start, Block line, Predicate<BlockPos> deliver) {
        return find(world, start, line, deliver) != null;
    }

    // Breadth first. A pipe carries no persistent contents and never forces a chunk load.
    private static BlockPos find(World world, BlockPos start, Block line, Predicate<BlockPos> accept) {
        var queue = new ArrayDeque<BlockPos>();
        var seen = new HashSet<BlockPos>();
        queue.add(start);
        int pipes = 0;
        while (!queue.isEmpty()) {
            BlockPos next = queue.remove();
            if (!seen.add(next) || !world.isChunkLoaded(next)) continue;
            if (!world.getBlockState(next).isOf(line)) {
                if (accept.test(next)) return next;
            } else if (pipes++ < MAX_PIPES) {
                for (Direction d : Direction.values()) queue.add(next.offset(d));
            }
        }
        return null;
    }
}
