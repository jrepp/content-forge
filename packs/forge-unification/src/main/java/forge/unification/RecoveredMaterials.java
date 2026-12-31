// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.StairsBlock;
import net.minecraft.block.enums.BlockHalf;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.Direction;

/** Private preview palette. Its IDs must be present before the first registry sync. */
final class RecoveredMaterials {
    private static final Pattern NAME = Pattern.compile("forge_unification:recovered_(?:shingle_(?:oak|spruce|acacia)"
        + "|(?:cobblestone|andesite|hardenedclay|factory|technical|technicalnew|diorite|stonebrick|marblepillar)[12]?_(?:[0-9]|1[0-5]))");

    static Set<Identifier> register(Path world) {
        var file = world.resolve("recovered-materials.json");
        if (!Files.exists(file)) return Set.of();
        try (var reader = Files.newBufferedReader(file)) {
            var ids = new HashSet<Identifier>();
            for (var value : JsonParser.parseReader(reader).getAsJsonArray()) {
                String name = value.getAsString();
                if (!NAME.matcher(name).matches()) throw new IllegalArgumentException("Unknown recovered material");
                var id = new Identifier(name);
                if (!ids.add(id)) throw new IllegalArgumentException("Duplicate recovered material");
                Block block = name.contains("_shingle_")
                    ? new StairsBlock(Blocks.BRICKS.getDefaultState(), AbstractBlock.Settings.copy(Blocks.BRICK_STAIRS))
                    : new Block(AbstractBlock.Settings.copy(Blocks.STONE));
                Registry.register(Registries.BLOCK, id, block);
                Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
            }
            return Set.copyOf(ids);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    static BlockState shingle(Block block, JsonObject state) {
        var facing = Direction.byName(state.get("facing").getAsString());
        if (facing == null || !facing.getAxis().isHorizontal()) throw new IllegalArgumentException("Invalid slope");
        var half = switch (state.get("half").getAsString()) {
            case "top" -> BlockHalf.TOP;
            case "bottom" -> BlockHalf.BOTTOM;
            default -> throw new IllegalArgumentException("Invalid stair half");
        };
        return block.getDefaultState().with(StairsBlock.FACING, facing).with(StairsBlock.HALF, half);
    }
}
