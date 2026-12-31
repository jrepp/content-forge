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
import net.minecraft.block.ShapeContext;
import net.minecraft.block.SlabBlock;
import net.minecraft.block.StairsBlock;
import net.minecraft.block.enums.SlabType;
import net.minecraft.block.enums.BlockHalf;
import net.minecraft.fluid.FluidState;
import net.minecraft.fluid.Fluids;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.BooleanProperty;
import net.minecraft.state.property.IntProperty;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;

/** Private preview palette. Its IDs must be present before the first registry sync. */
final class RecoveredMaterials {
    private static final Pattern NAME = Pattern.compile("forge_unification:recovered_(?:legacy_[a-f0-9]{20}|shingle_(?:oak|spruce|acacia)"
        + "|(?:cobblestone|andesite|hardenedclay|factory|technical|technicalnew|diorite|stonebrick|marblepillar)[12]?_(?:[0-9]|1[0-5]))");

    static class Furniture extends Block {
        static final IntProperty TURN = IntProperty.of("turn", 0, 3);

        Furniture(AbstractBlock.Settings settings) { super(settings.nonOpaque()); }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(TURN);
        }
    }

    static final class Bookcase extends Furniture {
        static final BooleanProperty FILLED = BooleanProperty.of("filled");

        Bookcase(AbstractBlock.Settings settings) { super(settings); }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            super.appendProperties(builder);
            builder.add(FILLED);
        }
    }

    static class Passable extends Block {
        Passable(AbstractBlock.Settings settings) { super(settings.noCollision().nonOpaque()); }
    }

    private static final class Aquatic extends Passable {
        Aquatic(AbstractBlock.Settings settings) { super(settings); }

        @Override public FluidState getFluidState(BlockState state) {
            return Fluids.WATER.getStill(false);
        }
    }

    // Each saved metadata value has its own stable ID. Reuse native shapes
    // without expanding the Cartesian product of states for every such ID.
    static final class FixedShape extends Block {
        final String geometry;
        private final BlockState template;

        FixedShape(AbstractBlock.Settings settings, String geometry) {
            super(settings.nonOpaque());
            this.geometry = geometry;
            if (geometry.matches("stair[0-7]")) {
                int bits = geometry.charAt(5) - '0';
                Direction[] facing = {Direction.EAST, Direction.WEST, Direction.SOUTH, Direction.NORTH};
                template = Blocks.BRICK_STAIRS.getDefaultState().with(StairsBlock.FACING, facing[bits & 3])
                    .with(StairsBlock.HALF, bits < 4 ? BlockHalf.BOTTOM : BlockHalf.TOP);
            } else {
                var type = switch (geometry) {
                    case "lower" -> SlabType.BOTTOM;
                    case "upper" -> SlabType.TOP;
                    default -> throw new IllegalArgumentException("Unknown fixed geometry");
                };
                template = Blocks.BRICK_SLAB.getDefaultState().with(SlabBlock.TYPE, type);
            }
        }

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return template.getOutlineShape(world, pos, context);
        }
    }

    private static Block surface(String name, JsonObject traits) {
        if (name.contains("_shingle_"))
            return new StairsBlock(Blocks.BRICKS.getDefaultState(), AbstractBlock.Settings.copy(Blocks.BRICK_STAIRS));
        if (!name.contains("_legacy_")) return new Block(AbstractBlock.Settings.copy(Blocks.STONE));
        var spec = traits.getAsJsonObject(name);
        if (spec == null) throw new IllegalArgumentException("Missing recovered surface");
        int light = spec.get("light").getAsInt();
        if (light < 0 || light > 15) throw new IllegalArgumentException("Invalid light level");
        var settings = AbstractBlock.Settings.copy(Blocks.STONE).luminance(state -> light);
        String geometry = spec.get("shape").getAsString();
        if (!geometry.equals("cube")) return new FixedShape(settings, geometry);
        return switch (spec.get("surface").getAsString()) {
            case "furniture" -> new Furniture(settings);
            case "bookcase" -> new Bookcase(settings);
            case "aquatic" -> new Aquatic(settings);
            case "water", "liquid", "plant" -> new Passable(settings);
            case "glass", "canopy", "joinery" -> new Block(settings.nonOpaque());
            default -> new Block(settings);
        };
    }

    static Set<Identifier> register(Path world) {
        var file = world.resolve("recovered-materials.json");
        if (!Files.exists(file)) return Set.of();
        try (var reader = Files.newBufferedReader(file)) {
            var traitsFile = world.resolve("recovered-traits.json");
            var traits = Files.exists(traitsFile)
                ? JsonParser.parseString(Files.readString(traitsFile)).getAsJsonObject() : new JsonObject();
            var ids = new HashSet<Identifier>();
            for (var value : JsonParser.parseReader(reader).getAsJsonArray()) {
                String name = value.getAsString();
                if (!NAME.matcher(name).matches()) throw new IllegalArgumentException("Unknown recovered material");
                var id = new Identifier(name);
                if (!ids.add(id)) throw new IllegalArgumentException("Duplicate recovered material");
                Block block = surface(name, traits);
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
