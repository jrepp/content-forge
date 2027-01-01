// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.LinkedHashMap;
import java.util.Map;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.commands.Commands;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.saveddata.SavedData;

/** Per-dimension AE2 balances. Never re-read the source on placement or after a withdrawal. */
final class RecoveredDrives extends SavedData {
    private static final Factory<RecoveredDrives> TYPE =
        new Factory<>(RecoveredDrives::new, RecoveredDrives::new, null);
    private final Map<BlockPos, CompoundTag> drives = new LinkedHashMap<>();

    private RecoveredDrives() {}

    private RecoveredDrives(CompoundTag data) {
        for (var element : data.getList("Drives", Tag.TAG_COMPOUND)) {
            var drive = (CompoundTag) element;
            var pos = new BlockPos(drive.getInt("x"), drive.getInt("y"), drive.getInt("z"));
            if (drives.putIfAbsent(pos, drive) != null) throw new IllegalArgumentException("Duplicate ME drive");
        }
    }

    @Override public CompoundTag save(CompoundTag data) {
        var list = new ListTag();
        drives.values().forEach(d -> list.add(d.copy()));
        data.put("Drives", list);
        return data;
    }

    private static RecoveredDrives state(ServerLevel world) {
        return world.getDataStorage().computeIfAbsent(TYPE, "artemis_drives");
    }

    private static ListTag slots(CompoundTag drive) {
        return drive.getList("Slots", Tag.TAG_COMPOUND);
    }

    static void configure() {
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) ->
            dispatcher.register(Commands.literal("artemis-drives").requires(s -> s.hasPermission(2))
                .executes(context -> {
                    long items = 0, fluids = 0;
                    int drives = 0;
                    for (var world : context.getSource().getServer().getAllLevels()) {
                        for (var drive : state(world).drives.values()) {
                            drives++;
                            for (var element : slots(drive)) {
                                var slot = (CompoundTag) element;
                                if (slot.getBoolean("Fluid")) fluids += slot.getLong("Amount");
                                else items += slot.getLong("Amount");
                            }
                        }
                    }
                    String result = "drives=" + drives + " items=" + items + " fluidUnits=" + fluids;
                    context.getSource().sendSuccess(() -> Component.literal(result), false);
                    return drives;
                })));
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(world instanceof ServerLevel server) || hand != InteractionHand.MAIN_HAND || player.isSpectator()
                    || !player.mayBuild() || !world.mayInteract(player, hit.getBlockPos()))
                return InteractionResult.PASS;
            var pos = hit.getBlockPos();
            if (!BuiltInRegistries.BLOCK.getKey(world.getBlockState(pos).getBlock()).toString().equals("forge_logistics:me_drive"))
                return InteractionResult.PASS;
            var state = state(server);
            var drive = state.drives.get(pos);
            if (drive == null) return InteractionResult.PASS;
            var slots = slots(drive);
            if (slots.isEmpty()) {
                player.displayClientMessage(Component.literal("Recovered drive is empty"), true);
                return InteractionResult.SUCCESS;
            }
            int index = Math.floorMod(drive.getInt("Selected"), slots.size());
            if (player.isShiftKeyDown()) {
                index = (index + 1) % slots.size();
                drive.putInt("Selected", index);
                state.setDirty();
            }
            var slot = slots.getCompound(index);
            var held = player.getItemInHand(hand);
            String name = slot.getString("Name");
            long amount = slot.getLong("Amount");
            // Exact untagged items only. Never interpret a legacy variant as its base item.
            if (!player.isShiftKeyDown() && !player.isCreative() && !held.isEmpty() && !held.hasTag()
                    && !slot.getBoolean("Fluid") && !slot.getBoolean("Tagged") && slot.getInt("Damage") == 0
                    && name.startsWith("minecraft:") && !held.is(Items.AIR)
                    && BuiltInRegistries.ITEM.getKey(held.getItem()).toString().equals(name) && amount > 0) {
                var stack = new ItemStack(held.getItem(), (int) Math.min(amount, held.getMaxStackSize()));
                int before = stack.getCount();
                player.getInventory().add(stack);
                amount -= before - stack.getCount();
                slot.putLong("Amount", amount);
                state.setDirty();
            }
            player.displayClientMessage(Component.literal((index + 1) + "/" + slots.size() + "  " + name + "  " + amount
                + (slot.getBoolean("Fluid") ? " fluid units" : " items")), true);
            return InteractionResult.SUCCESS;
        });
    }
}
