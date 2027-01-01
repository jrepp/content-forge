// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.player.PlayerBlockBreakEvents;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.commands.Commands;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.Level;

/** Import direct player break, use and placement restrictions for the private survival preview. */
final class RecoveredClaims {
    private final Map<ChunkPos, Set<UUID>> owners = new HashMap<>();

    RecoveredClaims(Path file) {
        try (var input = Files.newBufferedReader(file)) {
            for (var record : JsonParser.parseReader(input).getAsJsonArray()) {
                var row = record.getAsJsonObject();
                var pos = new ChunkPos(row.get("x").getAsInt(), row.get("z").getAsInt());
                Set<UUID> members = new HashSet<>();
                for (var member : row.getAsJsonArray("members")) members.add(UUID.fromString(member.getAsString()));
                if (owners.putIfAbsent(pos, members) != null) throw new IllegalArgumentException("Duplicate claim");
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    boolean allows(BlockPos pos, UUID player) {
        var members = owners.get(new ChunkPos(pos));
        return members == null || members.contains(player);
    }

    static void configure(Path worldRoot) {
        var file = worldRoot.resolve("recovery/claims-overworld.json");
        if (!Files.exists(file)) return;
        var claims = new RecoveredClaims(file);
        PlayerBlockBreakEvents.BEFORE.register((world, player, pos, state, entity) ->
            !world.dimension().equals(Level.OVERWORLD) || claims.allows(pos, player.getUUID()));
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!world.dimension().equals(Level.OVERWORLD)) return InteractionResult.PASS;
            var pos = hit.getBlockPos();
            if (!claims.allows(pos, player.getUUID())) return InteractionResult.FAIL;
            if (player.getItemInHand(hand).getItem() instanceof BlockItem
                    && !claims.allows(pos.relative(hit.getDirection()), player.getUUID())) return InteractionResult.FAIL;
            return InteractionResult.PASS;
        });
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) ->
            dispatcher.register(Commands.literal("artemis-claims").requires(s -> s.hasPermission(2))
                .executes(context -> {
                    context.getSource().sendSuccess(() -> Component.literal("claims=" + claims.owners.size()), false);
                    return claims.owners.size();
                })));
    }
}
