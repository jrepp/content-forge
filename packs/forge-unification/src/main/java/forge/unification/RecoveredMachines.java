// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import com.mojang.serialization.Dynamic;
import java.util.function.Predicate;
import net.minecraft.SharedConstants;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.NbtUtils;
import net.minecraft.nbt.Tag;
import net.minecraft.nbt.TagParser;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.datafix.DataFixers;
import net.minecraft.util.datafix.fixes.References;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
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
        var property = block.getStateDefinition().getProperty("facing");
        if ((facing == null) != (property == null)) throw new IllegalArgumentException("Unexpected machine direction");
        return facing == null ? block.defaultBlockState() : with(block.defaultBlockState(), property, facing.getAsString());
    }

    private static <T extends Comparable<T>> BlockState with(BlockState state, Property<T> property, String value) {
        return state.setValue(property, property.getValue(value).orElseThrow());
    }

    static void fill(ServerLevel world, BlockPos pos, JsonArray row) {
        var data = plan(row).get("data");
        if (data == null) return;
        var machine = world.getBlockEntity(pos);
        if (machine == null) throw new IllegalStateException("Missing restored machine");
        CompoundTag tag;
        try {
            tag = TagParser.parseTag(data.getAsString());
        } catch (CommandSyntaxException ex) {
            throw new IllegalArgumentException("Invalid machine data", ex);
        }
        var goods = tag.getList("Items", Tag.TAG_COMPOUND);
        if (!goods.isEmpty()) tag.put("Items", upgrade(goods));
        machine.load(tag);
        machine.setChanged();
        if (!NbtUtils.compareNbt(tag, machine.saveWithoutMetadata(), true))
            throw new IllegalStateException("Restored machine did not round trip");
    }

    // The game upgrades stacks in its own containers. These were saved by a mod it does not know.
    private static ListTag upgrade(ListTag goods) {
        return upgrade(goods, id -> BuiltInRegistries.ITEM.containsKey(id));
    }

    static ListTag upgrade(ListTag goods, Predicate<ResourceLocation> known) {
        var result = new ListTag();
        int now = SharedConstants.getCurrentVersion().getDataVersion().getVersion(), skipped = 0;
        for (int i = 0; i < goods.size(); i++) {
            var old = goods.getCompound(i);
            var stack = (CompoundTag) DataFixers.getDataFixer().update(References.ITEM_STACK,
                new Dynamic<Tag>(NbtOps.INSTANCE, old.copy()), LEGACY, now).getValue();
            if (!known.test(new ResourceLocation(stack.getString("id")))) {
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
