// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.LinkedHashMap;
import java.util.Map;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;
import net.minecraft.nbt.NbtList;
import net.minecraft.registry.Registries;
import net.minecraft.server.command.CommandManager;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.PersistentState;

/** Per-dimension AE2 balances. Never re-read the source on placement or after a withdrawal. */
final class RecoveredDrives extends PersistentState {
    private static final Type<RecoveredDrives> TYPE =
        new Type<>(RecoveredDrives::new, RecoveredDrives::new, null);
    private final Map<BlockPos, NbtCompound> drives = new LinkedHashMap<>();

    private RecoveredDrives() {}

    private RecoveredDrives(NbtCompound data) {
        for (var element : data.getList("Drives", NbtElement.COMPOUND_TYPE)) {
            var drive = (NbtCompound) element;
            var pos = new BlockPos(drive.getInt("x"), drive.getInt("y"), drive.getInt("z"));
            if (drives.putIfAbsent(pos, drive) != null) throw new IllegalArgumentException("Duplicate ME drive");
        }
    }

    @Override public NbtCompound writeNbt(NbtCompound data) {
        var list = new NbtList();
        drives.values().forEach(d -> list.add(d.copy()));
        data.put("Drives", list);
        return data;
    }

    private static RecoveredDrives state(ServerWorld world) {
        return world.getPersistentStateManager().getOrCreate(TYPE, "artemis_drives");
    }

    private static NbtList slots(NbtCompound drive) {
        return drive.getList("Slots", NbtElement.COMPOUND_TYPE);
    }

    static void configure() {
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) ->
            dispatcher.register(CommandManager.literal("artemis-drives").requires(s -> s.hasPermissionLevel(2))
                .executes(context -> {
                    long items = 0, fluids = 0;
                    int drives = 0;
                    for (var world : context.getSource().getServer().getWorlds()) {
                        for (var drive : state(world).drives.values()) {
                            drives++;
                            for (var element : slots(drive)) {
                                var slot = (NbtCompound) element;
                                if (slot.getBoolean("Fluid")) fluids += slot.getLong("Amount");
                                else items += slot.getLong("Amount");
                            }
                        }
                    }
                    String result = "drives=" + drives + " items=" + items + " fluidUnits=" + fluids;
                    context.getSource().sendFeedback(() -> Text.literal(result), false);
                    return drives;
                })));
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(world instanceof ServerWorld server) || hand != Hand.MAIN_HAND || player.isSpectator()
                    || !player.canModifyBlocks() || !world.canPlayerModifyAt(player, hit.getBlockPos()))
                return ActionResult.PASS;
            var pos = hit.getBlockPos();
            if (!Registries.BLOCK.getId(world.getBlockState(pos).getBlock()).toString().equals("forge_logistics:me_drive"))
                return ActionResult.PASS;
            var state = state(server);
            var drive = state.drives.get(pos);
            if (drive == null) return ActionResult.PASS;
            var slots = slots(drive);
            if (slots.isEmpty()) {
                player.sendMessage(Text.literal("Recovered drive is empty"), true);
                return ActionResult.SUCCESS;
            }
            int index = Math.floorMod(drive.getInt("Selected"), slots.size());
            if (player.isSneaking()) {
                index = (index + 1) % slots.size();
                drive.putInt("Selected", index);
                state.markDirty();
            }
            var slot = slots.getCompound(index);
            var held = player.getStackInHand(hand);
            String name = slot.getString("Name");
            long amount = slot.getLong("Amount");
            // Exact untagged items only. Never interpret a legacy variant as its base item.
            if (!player.isSneaking() && !player.isCreative() && !held.isEmpty() && !held.hasNbt()
                    && !slot.getBoolean("Fluid") && !slot.getBoolean("Tagged") && slot.getInt("Damage") == 0
                    && name.startsWith("minecraft:") && !held.isOf(Items.AIR)
                    && Registries.ITEM.getId(held.getItem()).toString().equals(name) && amount > 0) {
                var stack = new ItemStack(held.getItem(), (int) Math.min(amount, held.getMaxCount()));
                int before = stack.getCount();
                player.getInventory().insertStack(stack);
                amount -= before - stack.getCount();
                slot.putLong("Amount", amount);
                state.markDirty();
            }
            player.sendMessage(Text.literal((index + 1) + "/" + slots.size() + "  " + name + "  " + amount
                + (slot.getBoolean("Fluid") ? " fluid units" : " items")), true);
            return ActionResult.SUCCESS;
        });
    }
}
