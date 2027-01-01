// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraft.loot.context.LootContextParameterSet;
import java.util.List;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import net.minecraft.block.AbstractBlock;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.world.World;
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
import net.minecraft.world.WorldAccess;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.shape.VoxelShapes;
import net.minecraft.item.ItemPlacementContext;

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

    static final class Kitchen extends Block {
        static final IntProperty DYE = IntProperty.of("dye", 0, 15);

        Kitchen(AbstractBlock.Settings settings) {
            super(settings.nonOpaque());
            setDefaultState(getDefaultState().with(DYE, 0));
        }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(DYE);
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

    // Bits run clockwise from north and match the generated links=0..15 models.
    static final class Screen extends Block {
        static final IntProperty LINKS = IntProperty.of("links", 0, 15);
        private static final VoxelShape[] SHAPES = new VoxelShape[16];
        static {
            var arms = new VoxelShape[] {
                createCuboidShape(7,0,0,9,16,7), createCuboidShape(9,0,7,16,16,9),
                createCuboidShape(7,0,9,9,16,16), createCuboidShape(0,0,7,7,16,9)
            };
            for (int mask = 0; mask < 16; mask++) {
                var shape = createCuboidShape(7,0,7,9,16,9);
                for (int i = 0; i < 4; i++)
                    if ((mask & (1 << i)) != 0) shape = VoxelShapes.union(shape, arms[i]);
                SHAPES[mask] = shape;
            }
        }

        Screen(AbstractBlock.Settings settings) { super(settings.nonOpaque()); }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(LINKS);
        }

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return SHAPES[state.get(LINKS)];
        }

        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return Block.postProcessState(getDefaultState(), context.getWorld(), context.getBlockPos());
        }

        @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState neighbor,
                WorldAccess world, BlockPos pos, BlockPos other) {
            if (!side.getAxis().isHorizontal()) return state;
            int bit = 1 << ((side.getHorizontal() + 2) % 4);
            boolean connect = neighbor.getBlock() instanceof Screen || neighbor.getBlock() instanceof net.minecraft.block.PaneBlock
                || neighbor.isSideSolidFullSquare(world, other, side.getOpposite());
            int mask = state.get(LINKS);
            return state.with(LINKS, connect ? mask | bit : mask & ~bit);
        }

    }

    static class Passable extends Block {
        Passable(AbstractBlock.Settings settings) { super(settings.noCollision().nonOpaque()); }
    }

    static final class Carpet extends Block {
        Carpet(AbstractBlock.Settings settings) { super(settings.nonOpaque()); }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return createCuboidShape(0,0,0,16,1,16);
        }
    }

    static final class GlowPanel extends Block {
        static final IntProperty PANEL = IntProperty.of("panel", 0, 95);
        static final VoxelShape[] SHAPES = {
            createCuboidShape(4,0,4,12,2,12), createCuboidShape(4,14,4,12,16,12),
            createCuboidShape(4,4,0,12,12,2), createCuboidShape(4,4,14,12,12,16),
            createCuboidShape(0,4,4,2,12,12), createCuboidShape(14,4,4,16,12,12)
        };
        GlowPanel(AbstractBlock.Settings settings) { super(settings.nonOpaque()); }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(PANEL); }
        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return getDefaultState().with(PANEL, context.getSide().getOpposite().getId()*16+15);
        }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return SHAPES[state.get(PANEL)/16];
        }
    }

    static class Cable extends Block {
        static final IntProperty LINKS = IntProperty.of("links", 0, 63);
        Cable(AbstractBlock.Settings settings) { super(settings.nonOpaque().noCollision()); }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(LINKS); }
        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return Block.postProcessState(getDefaultState(), context.getWorld(), context.getBlockPos());
        }
        @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState neighbor,
                WorldAccess world, BlockPos pos, BlockPos other) {
            int mask = state.get(LINKS), bit = 1 << side.getId();
            boolean connected = neighbor.getBlock() instanceof Cable || neighbor.getBlock() instanceof NetworkNode
                || switch (Registries.BLOCK.getId(neighbor.getBlock()).toString()) {
                    case "forge_logistics:me_drive", "forge_logistics:me_controller", "forge_logistics:crafting_terminal" -> true;
                    default -> false;
                };
            return state.with(LINKS, connected ? mask | bit : mask & ~bit);
        }
    }

    static final class NetworkNode extends Block {
        NetworkNode(AbstractBlock.Settings settings) { super(settings); }
    }

    static final class Garden extends Passable {
        Garden(AbstractBlock.Settings settings) { super(settings.breakInstantly()); }

        @Override public void onStacksDropped(BlockState state, ServerWorld world, BlockPos pos, ItemStack tool, boolean dropExperience) {
            dropStack(world, pos, new ItemStack(this));
        }
    }

    static final class Harvest extends Passable {
        static final IntProperty AGE = IntProperty.of("age", 0, 7);
        private final Item produce;

        Harvest(AbstractBlock.Settings settings, JsonObject spec) {
            super(settings.ticksRandomly().breakInstantly());
            String name = spec.get("produce").getAsString();
            if (!name.matches("produce_[a-z0-9_]+")) throw new IllegalArgumentException("Invalid crop");
            var id = new Identifier("forge_unification", name);
            produce = Registries.ITEM.getOrEmpty(id).orElseGet(() ->
                Registry.register(Registries.ITEM, id, new Item(new Item.Settings())));
            setDefaultState(getDefaultState().with(AGE, spec.get("start").getAsInt()));
        }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(AGE); }
        @Override public BlockState getPlacementState(ItemPlacementContext context) { return getDefaultState().with(AGE, 0); }
        @Override public boolean hasRandomTicks(BlockState state) { return state.get(AGE) < 7; }
        @Override public void randomTick(BlockState state, ServerWorld world, BlockPos pos, net.minecraft.util.math.random.Random random) {
            if (state.get(AGE) < 7 && world.getBaseLightLevel(pos, 0) >= 9 && random.nextInt(3) == 0)
                world.setBlockState(pos, state.cycle(AGE), Block.NOTIFY_LISTENERS);
        }
        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
            if (state.get(AGE) != 7) return ActionResult.PASS;
            if (!world.isClient && world.setBlockState(pos, state.with(AGE, 0), Block.NOTIFY_LISTENERS))
                player.getInventory().offerOrDrop(new ItemStack(produce));
            return ActionResult.SUCCESS;
        }
        // Listed as ordinary drops, so that a machine can collect them too.
        @Override public List<ItemStack> getDroppedStacks(BlockState state, LootContextParameterSet.Builder context) {
            return state.get(AGE) == 7 ? List.of(new ItemStack(produce), new ItemStack(this)) : List.of(new ItemStack(this));
        }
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
            case "elevator" -> new RecoveredOpenBlocks.Elevator(settings, spec);
            case "open_tank" -> new RecoveredOpenBlocks.Tank(settings);
            case "door", "hatch" -> RecoveredDoors.create(spec);
            case "glow_panel" -> new GlowPanel(settings);
            case "garden" -> new Garden(settings);
            case "crop" -> new Harvest(settings, spec);
            case "carpet" -> new Carpet(settings);
            case "cable" -> new Cable(settings);
            case "ae2_cable" -> new Ae2Cable(settings);
            case "network_node" -> new NetworkNode(settings);
            case "screen" -> new Screen(settings);
            case "furniture" -> new Furniture(settings);
            case "kitchen" -> new Kitchen(settings);
            case "bookcase" -> new Bookcase(settings);
            case "aquatic" -> new Aquatic(settings);
            case "water", "liquid", "plant", "crystal", "fixture_light" -> new Passable(settings);
            case "glass", "canopy", "joinery", "kitchen_static" -> new Block(settings.nonOpaque());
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
            boolean elevators = false;
            var aliases = new ArrayList<RecoveredDoors.Alias>();
            for (var value : JsonParser.parseReader(reader).getAsJsonArray()) {
                String name = value.getAsString();
                if (!NAME.matcher(name).matches()) throw new IllegalArgumentException("Unknown recovered material");
                var id = new Identifier(name);
                if (!ids.add(id)) throw new IllegalArgumentException("Duplicate recovered material");
                Block block = surface(name, traits);
                Registry.register(Registries.BLOCK, id, block);
                Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                if (block instanceof RecoveredOpenBlocks.Tank tank) tank.register();
                if (block instanceof RecoveredOpenBlocks.Elevator) elevators = true;
                if (block instanceof RecoveredDoors.Alias alias) aliases.add(alias);
            }
            if (elevators) RecoveredOpenBlocks.registerElevators();
            // Resolve after every recovered ID has been registered. Aliases may only
            // point directly to native blocks in the same door family and geometry.
            for (var alias : aliases) {
                var id = new Identifier(alias.canonical);
                Block target = Registries.BLOCK.getOrEmpty(id)
                    .orElseThrow(() -> new IllegalArgumentException("Missing canonical door " + alias.canonical));
                if (target instanceof RecoveredDoors.Alias)
                    throw new IllegalArgumentException("Canonical door aliases cannot chain");
                boolean sameKind = alias.hatch ? target instanceof RecoveredDoors.Hatch
                    : target instanceof RecoveredDoors.Door;
                String family = target instanceof RecoveredDoors.Door door ? door.family
                    : target instanceof RecoveredDoors.Hatch hatch ? hatch.family : null;
                if (!sameKind || !alias.family.equals(family))
                    throw new IllegalArgumentException("Canonical door family or kind mismatch: " + alias.canonical);
                alias.target = target;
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
