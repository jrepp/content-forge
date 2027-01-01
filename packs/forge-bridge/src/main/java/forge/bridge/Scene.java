// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import forge.bridge.Hunt.Place;
import forge.bridge.Hunt.Subject;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.IntArrayTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.ProjectileUtil;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

/** Everything about the moment at which a player asked to report something. */
final class Scene {
    private static final double REACH = 20, NEAR = 8;
    private static final int AROUND = 4, ENTITIES = 32, STATES = 32, NBT = 16_384, DEEP = 32;

    final UUID id = UUID.randomUUID();
    final long at;
    final Place place;
    /** What the player looks at and what they hold. */
    final Subject seen, held;
    private final JsonObject common = new JsonObject(), seenTarget, heldTarget;
    /** The picture, while it comes in and after that. */
    final Picture.Parts parts = new Picture.Parts();
    Picture picture;
    Hunt.Report report;

    Scene(ServerPlayer player, long at) {
        this.at = at;
        var level = player.level();
        place = new Place(level.dimension().location().toString(), player.getX(), player.getY(), player.getZ(), player.getYRot(), player.getXRot());

        var who = new JsonObject();
        who.addProperty("dimension", place.dimension());
        who.add("position", array(player.position()));
        who.add("eye", array(player.getEyePosition()));
        turn(who, player);
        who.addProperty("pose", player.getPose().name().toLowerCase(Locale.ROOT));
        who.addProperty("mode", player.gameMode.getGameModeForPlayer().getName());
        common.add("player", who);

        var world = new JsonObject();
        world.addProperty("time", level.getDayTime());
        world.addProperty("weather", level.isThundering() ? "thunder" : level.isRaining() ? "rain" : "clear");
        level.getBiome(player.blockPosition()).unwrapKey().ifPresent(key -> world.addProperty("biome", key.location().toString()));
        common.add("world", world);

        var block = player.pick(REACH, 1, false);
        var eye = player.getEyePosition();
        double reach = block.getType() == HitResult.Type.MISS ? REACH : block.getLocation().distanceTo(eye);
        var along = player.getViewVector(1).scale(reach);
        var hit = ProjectileUtil.getEntityHitResult(player, eye, eye.add(along), player.getBoundingBox().expandTowards(along).inflate(1),
            e -> !e.isSpectator() && e.isPickable() && !(e instanceof Player), reach * reach);
        var middle = player.blockPosition();
        if (hit != null) {
            var entity = hit.getEntity();
            seen = new Subject("entity", id(entity), Map.of());
            seenTarget = target(seen);
            seenTarget.add("hit", array(hit.getLocation()));
            seenTarget.add("position", array(entity.position()));
            turn(seenTarget, entity);
            seenTarget.add("velocity", array(entity.getDeltaMovement()));
            var box = new JsonArray();
            box.add(entity.getBbWidth());
            box.add(entity.getBbHeight());
            seenTarget.add("box", box);
            seenTarget.addProperty("pose", entity.getPose().name().toLowerCase(Locale.ROOT));
            nbt(seenTarget, entity.saveWithoutId(new CompoundTag()));
            middle = entity.blockPosition();
        } else if (block instanceof BlockHitResult at2 && block.getType() == HitResult.Type.BLOCK) {
            middle = at2.getBlockPos();
            var state = level.getBlockState(middle);
            seen = new Subject("block", BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString(), state(state));
            seenTarget = target(seen);
            seenTarget.add("position", array(middle));
            seenTarget.add("hit", array(at2.getLocation()));
            seenTarget.addProperty("face", at2.getDirection().getName());
            var states = new JsonObject();
            seen.state().forEach(states::addProperty);
            seenTarget.add("state", states);
            var front = middle.relative(at2.getDirection());
            var light = new JsonObject();
            light.addProperty("block", level.getBrightness(LightLayer.BLOCK, front));
            light.addProperty("sky", level.getBrightness(LightLayer.SKY, front));
            seenTarget.add("light", light);
            var data = level.getBlockEntity(middle);
            if (data != null) nbt(seenTarget, data.saveWithoutMetadata());
        } else {
            seen = Subject.NONE;
            seenTarget = null;
        }

        var stack = List.of(player.getMainHandItem(), player.getOffhandItem()).stream().filter(s -> !s.isEmpty() && !Bridge.isGun(s)).findFirst().orElse(ItemStack.EMPTY);
        held = stack.isEmpty() ? Subject.NONE : new Subject("item", BuiltInRegistries.ITEM.getKey(stack.getItem()).toString(), Map.of());
        heldTarget = stack.isEmpty() ? null : target(held);
        if (heldTarget != null) {
            heldTarget.addProperty("count", stack.getCount());
            if (stack.hasTag()) nbt(heldTarget, stack.getTag().copy());
        }

        common.add("blocks", blocks(level, middle));
        var near = new JsonArray();
        for (var entity : level.getEntities(player, player.getBoundingBox().inflate(NEAR), e -> !(e instanceof Player))) {
            if (near.size() == ENTITIES) break;
            var json = new JsonObject();
            json.addProperty("id", id(entity));
            json.add("position", array(entity.position()));
            turn(json, entity);
            near.add(json);
        }
        common.add("entities", near);
    }

    /** As it is sent, for a report about one of the two subjects. */
    JsonObject json(Subject about) {
        var json = common.deepCopy();
        var target = about == seen ? seenTarget : about == held ? heldTarget : null;
        if (target != null) json.add("target", target);
        if (picture != null) json.add("client", picture.client());
        return json;
    }

    private static JsonObject target(Subject subject) {
        var json = new JsonObject();
        json.addProperty("type", subject.type());
        json.addProperty("id", subject.id());
        return json;
    }

    private static JsonObject blocks(Level level, BlockPos middle) {
        var from = middle.offset(-AROUND, -AROUND, -AROUND);
        int size = AROUND * 2 + 1;
        var palette = new LinkedHashMap<String, Integer>();
        var data = new JsonArray();
        for (int y = 0; y < size; y++) for (int z = 0; z < size; z++) for (int x = 0; x < size; x++) {
            var pos = from.offset(x, y, z);
            // Never loads a chunk for this
            var name = level.hasChunkAt(pos) ? BlockStateParser.serialize(level.getBlockState(pos)) : "minecraft:void_air";
            data.add(palette.computeIfAbsent(name, key -> palette.size()));
        }
        var json = new JsonObject();
        json.add("from", array(from));
        json.add("size", array(new BlockPos(size, size, size)));
        var names = new JsonArray();
        palette.keySet().forEach(names::add);
        json.add("palette", names);
        json.add("data", data);
        return json;
    }

    private static Map<String, String> state(BlockState block) {
        var state = new TreeMap<String, String>();
        for (var property : block.getProperties()) if (state.size() < STATES) state.put(property.getName(), value(block, property));
        return state;
    }
    private static <T extends Comparable<T>> String value(BlockState block, Property<T> property) { return property.getName(block.getValue(property)); }

    private static String id(Entity entity) { return BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString(); }
    private static void turn(JsonObject json, Entity entity) {
        json.addProperty("yaw", entity.getYRot());
        json.addProperty("pitch", entity.getXRot());
    }
    private static JsonArray array(Vec3 v) {
        var array = new JsonArray();
        array.add(v.x);
        array.add(v.y);
        array.add(v.z);
        return array;
    }
    private static JsonArray array(BlockPos p) {
        var array = new JsonArray();
        array.add(p.getX());
        array.add(p.getY());
        array.add(p.getZ());
        return array;
    }

    private static void nbt(JsonObject json, CompoundTag tag) {
        anonymous(tag, 0);
        var text = tag.toString();
        if (text.length() <= NBT) json.addProperty("nbt", text);
        else json.addProperty("nbtSize", text.length());
    }

    /** Takes out who owns, placed or threw something. */
    static void anonymous(Tag tag, int depth) {
        if (tag instanceof ListTag list) {
            list.removeIf(Scene::uuid);
            list.forEach(child -> anonymous(child, depth + 1));
        } else if (tag instanceof CompoundTag compound) {
            if (depth > DEEP) {
                List.copyOf(compound.getAllKeys()).forEach(compound::remove);
                return;
            }
            for (var key : List.copyOf(compound.getAllKeys())) {
                var name = key.toLowerCase(Locale.ROOT);
                if (name.contains("owner") || name.contains("player") || name.contains("uuid") || name.equals("thrower") || name.equals("author") || uuid(compound.get(key))) compound.remove(key);
                else anonymous(compound.get(key), depth + 1);
            }
        }
    }
    private static boolean uuid(Tag tag) {
        return tag instanceof IntArrayTag ints && ints.size() == 4
            || tag != null && tag.getId() == Tag.TAG_STRING && tag.getAsString().matches("(?i)[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}");
    }
}
