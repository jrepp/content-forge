// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import com.mojang.serialization.Dynamic;
import java.util.function.Predicate;
import net.minecraft.SharedConstants;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.datafixer.Schemas;
import net.minecraft.datafixer.TypeReferences;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;
import net.minecraft.nbt.NbtHelper;
import net.minecraft.nbt.NbtList;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.StringNbtReader;
import net.minecraft.registry.Registries;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.state.property.Property;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Gives a restored utility machine its direction, settings and goods. */
final class RecoveredMachines {
    private static final Logger LOG = LoggerFactory.getLogger("forge_unification");
    private static final int LEGACY = 1343;

    private static JsonObject plan(JsonArray row) {
        if (row.size() != 5) throw new IllegalArgumentException("Expected machine data");
        return row.get(4).getAsJsonObject();
    }

    static BlockState state(Block block, JsonArray row) {
        var facing = plan(row).get("facing");
        var property = block.getStateManager().getProperty("facing");
        if ((facing == null) != (property == null)) throw new IllegalArgumentException("Unexpected machine direction");
        return facing == null ? block.getDefaultState() : with(block.getDefaultState(), property, facing.getAsString());
    }

    private static <T extends Comparable<T>> BlockState with(BlockState state, Property<T> property, String value) {
        return state.with(property, property.parse(value).orElseThrow());
    }

    static void fill(ServerWorld world, BlockPos pos, JsonArray row) {
        var data = plan(row).get("data");
        if (data == null) return;
        var machine = world.getBlockEntity(pos);
        if (machine == null) throw new IllegalStateException("Missing restored machine");
        NbtCompound tag;
        try {
            tag = StringNbtReader.parse(data.getAsString());
        } catch (CommandSyntaxException ex) {
            throw new IllegalArgumentException("Invalid machine data", ex);
        }
        var goods = tag.getList("Items", NbtElement.COMPOUND_TYPE);
        if (!goods.isEmpty()) tag.put("Items", upgrade(goods));
        machine.readNbt(tag);
        machine.markDirty();
        if (!NbtHelper.matches(tag, machine.createNbt(), true))
            throw new IllegalStateException("Restored machine did not round trip");
    }

    // The game upgrades stacks in its own containers. These were saved by a mod it does not know.
    private static NbtList upgrade(NbtList goods) {
        return upgrade(goods, id -> Registries.ITEM.containsId(id));
    }

    static NbtList upgrade(NbtList goods, Predicate<Identifier> known) {
        var result = new NbtList();
        int now = SharedConstants.getGameVersion().getSaveVersion().getId(), skipped = 0;
        for (int i = 0; i < goods.size(); i++) {
            var old = goods.getCompound(i);
            var stack = (NbtCompound) Schemas.getFixer().update(TypeReferences.ITEM_STACK,
                new Dynamic<NbtElement>(NbtOps.INSTANCE, old.copy()), LEGACY, now).getValue();
            if (!known.test(new Identifier(stack.getString("id")))) {
                skipped++;
                continue;
            }
            stack.putByte("Slot", old.getByte("Slot"));
            result.add(stack);
        }
        if (skipped > 0) LOG.warn("{} machine stacks stay in the archive, because their items do not exist here", skipped);
        return result;
    }

    private RecoveredMachines() {}
}
