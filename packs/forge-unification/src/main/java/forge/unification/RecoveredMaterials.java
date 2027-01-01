// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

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
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.SlabBlock;
import net.minecraft.world.level.block.StairBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.Half;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.level.block.state.properties.SlabType;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.level.material.Fluids;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Private preview palette. Its IDs must be present before the first registry sync. */
final class RecoveredMaterials {
    private static final Pattern NAME = Pattern.compile("forge_unification:recovered_(?:legacy_[a-f0-9]{20}|shingle_(?:oak|spruce|acacia)"
        + "|(?:cobblestone|andesite|hardenedclay|factory|technical|technicalnew|diorite|stonebrick|marblepillar)[12]?_(?:[0-9]|1[0-5]))");

    static class Furniture extends Block {
        static final IntegerProperty TURN = IntegerProperty.create("turn", 0, 3);

        Furniture(BlockBehaviour.Properties settings) { super(settings.noOcclusion()); }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(TURN);
        }
    }

    /** The state definition is constructed by Block's constructor. Only use static
     * properties here, before any instance fields have been initialized. */
    abstract static class SavedPart extends Block {
        SavedPart(BlockBehaviour.Properties settings) { super(settings.noOcclusion()); }
        abstract IntegerProperty property();

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(property());
        }
    }

    static final class MachinePart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 63);
        MachinePart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class Conductor extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 255);
        Conductor(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class ChestPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 14);
        ChestPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class WheelPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 20);
        WheelPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class PostPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 7);
        PostPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class OrientedPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 11);
        OrientedPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class SeatPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 23);
        SeatPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class TablePart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 16);
        TablePart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class FridgePart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 2);
        FridgePart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class OvenPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 3);
        OvenPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class MilkPart extends SavedPart {
        static final IntegerProperty PART = IntegerProperty.create("part", 0, 8);
        MilkPart(BlockBehaviour.Properties settings) { super(settings); }
        @Override IntegerProperty property() { return PART; }
    }

    static final class Kitchen extends Block {
        static final IntegerProperty DYE = IntegerProperty.create("dye", 0, 15);

        Kitchen(BlockBehaviour.Properties settings) {
            super(settings.noOcclusion());
            registerDefaultState(defaultBlockState().setValue(DYE, 0));
        }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(DYE);
        }
    }

    static final class Bookcase extends Furniture {
        static final BooleanProperty FILLED = BooleanProperty.create("filled");

        Bookcase(BlockBehaviour.Properties settings) { super(settings); }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            super.createBlockStateDefinition(builder);
            builder.add(FILLED);
        }
    }

    // Bits run clockwise from north and match the generated links=0..15 models.
    static final class Screen extends Block {
        static final IntegerProperty LINKS = IntegerProperty.create("links", 0, 15);
        private static final VoxelShape[] SHAPES = new VoxelShape[16];
        static {
            var arms = new VoxelShape[] {
                box(7,0,0,9,16,7), box(9,0,7,16,16,9),
                box(7,0,9,9,16,16), box(0,0,7,7,16,9)
            };
            for (int mask = 0; mask < 16; mask++) {
                var shape = box(7,0,7,9,16,9);
                for (int i = 0; i < 4; i++)
                    if ((mask & (1 << i)) != 0) shape = Shapes.or(shape, arms[i]);
                SHAPES[mask] = shape;
            }
        }

        Screen(BlockBehaviour.Properties settings) { super(settings.noOcclusion()); }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(LINKS);
        }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return SHAPES[state.getValue(LINKS)];
        }

        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return Block.updateFromNeighbourShapes(defaultBlockState(), context.getLevel(), context.getClickedPos());
        }

        @Override public BlockState updateShape(BlockState state, Direction side, BlockState neighbor,
                LevelAccessor world, BlockPos pos, BlockPos other) {
            if (!side.getAxis().isHorizontal()) return state;
            int bit = 1 << ((side.get2DDataValue() + 2) % 4);
            boolean connect = neighbor.getBlock() instanceof Screen || neighbor.getBlock() instanceof net.minecraft.world.level.block.IronBarsBlock
                || neighbor.isFaceSturdy(world, other, side.getOpposite());
            int mask = state.getValue(LINKS);
            return state.setValue(LINKS, connect ? mask | bit : mask & ~bit);
        }

    }

    static class Passable extends Block {
        Passable(BlockBehaviour.Properties settings) { super(settings.noCollission().noOcclusion()); }
    }

    static final class Carpet extends Block {
        Carpet(BlockBehaviour.Properties settings) { super(settings.noOcclusion()); }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return box(0,0,0,16,1,16);
        }
    }

    static final class GlowPanel extends Block {
        static final IntegerProperty PANEL = IntegerProperty.create("panel", 0, 95);
        static final VoxelShape[] SHAPES = {
            box(4,0,4,12,2,12), box(4,14,4,12,16,12),
            box(4,4,0,12,12,2), box(4,4,14,12,12,16),
            box(0,4,4,2,12,12), box(14,4,4,16,12,12)
        };
        GlowPanel(BlockBehaviour.Properties settings) { super(settings.noOcclusion()); }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(PANEL); }
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            int panel = RecoveredGlowPanels.placement(context.getClickedFace(), context.getItemInHand().getTag());
            if (panel < 0 || !RecoveredGlowPanels.supported(panel, context.getLevel(), context.getClickedPos())) return null;
            return defaultBlockState().setValue(PANEL, panel);
        }
        @Override public boolean canSurvive(BlockState state, LevelReader level, BlockPos pos) {
            return RecoveredGlowPanels.supported(state.getValue(PANEL), level, pos);
        }
        @Override public BlockState updateShape(BlockState state, Direction side, BlockState neighbor,
                LevelAccessor world, BlockPos pos, BlockPos other) {
            // Chunk upgrades update neighbors before the saved wall orientation
            // and its anchor are installed at the end of the first world tick.
            // Re-read the current panel instead of breaking the temporary floor state.
            if (side == RecoveredGlowPanels.support(state.getValue(PANEL)) &&
                    !neighbor.isFaceSturdy(world, other, side.getOpposite()))
                world.scheduleTick(pos, this, 2);
            return state;
        }
        @Override public void tick(BlockState state, ServerLevel world, BlockPos pos, net.minecraft.util.RandomSource random) {
            if (!state.canSurvive(world, pos)) world.destroyBlock(pos, true);
        }
        @Override public List<ItemStack> getDrops(BlockState state, LootParams.Builder context) {
            return List.of(RecoveredGlowPanels.stack(state));
        }
        @Override public ItemStack getCloneItemStack(LevelReader level, BlockPos pos, BlockState state) {
            return RecoveredGlowPanels.stack(state);
        }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return SHAPES[state.getValue(PANEL)/16];
        }
    }

    static class Cable extends Block {
        static final IntegerProperty LINKS = IntegerProperty.create("links", 0, 63);
        Cable(BlockBehaviour.Properties settings) { super(settings.noOcclusion().noCollission()); }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(LINKS); }
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return Block.updateFromNeighbourShapes(defaultBlockState(), context.getLevel(), context.getClickedPos());
        }
        @Override public BlockState updateShape(BlockState state, Direction side, BlockState neighbor,
                LevelAccessor world, BlockPos pos, BlockPos other) {
            int mask = state.getValue(LINKS), bit = 1 << side.get3DDataValue();
            boolean connected = neighbor.getBlock() instanceof Cable || neighbor.getBlock() instanceof NetworkNode
                || switch (BuiltInRegistries.BLOCK.getKey(neighbor.getBlock()).toString()) {
                    case "forge_logistics:me_drive", "forge_logistics:me_controller", "forge_logistics:crafting_terminal" -> true;
                    default -> false;
                };
            return state.setValue(LINKS, connected ? mask | bit : mask & ~bit);
        }
    }

    static final class NetworkNode extends Block {
        NetworkNode(BlockBehaviour.Properties settings) { super(settings); }
    }

    static final class SpecialFlower extends Passable {
        static final IntegerProperty FLOWER = IntegerProperty.create("flower", 0, 2);
        SpecialFlower(BlockBehaviour.Properties settings) { super(settings); }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(FLOWER);
        }
    }

    static final class Garden extends Passable {
        Garden(BlockBehaviour.Properties settings) { super(settings.instabreak()); }

        @Override public void spawnAfterBreak(BlockState state, ServerLevel world, BlockPos pos, ItemStack tool, boolean dropExperience) {
            popResource(world, pos, new ItemStack(this));
        }
    }

    static final class Harvest extends Passable {
        static final IntegerProperty AGE = IntegerProperty.create("age", 0, 7);
        private final Item produce;

        Harvest(BlockBehaviour.Properties settings, JsonObject spec) {
            super(settings.randomTicks().instabreak());
            String name = spec.get("produce").getAsString();
            if (!name.matches("produce_[a-z0-9_]+")) throw new IllegalArgumentException("Invalid crop");
            var id = new ResourceLocation("forge_unification", name);
            produce = BuiltInRegistries.ITEM.getOptional(id).orElseGet(() ->
                Registry.register(BuiltInRegistries.ITEM, id, new Item(new Item.Properties())));
            registerDefaultState(defaultBlockState().setValue(AGE, spec.get("start").getAsInt()));
        }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(AGE); }
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) { return defaultBlockState().setValue(AGE, 0); }
        @Override public boolean isRandomlyTicking(BlockState state) { return state.getValue(AGE) < 7; }
        @Override public void randomTick(BlockState state, ServerLevel world, BlockPos pos, net.minecraft.util.RandomSource random) {
            if (state.getValue(AGE) < 7 && world.getRawBrightness(pos, 0) >= 9 && random.nextInt(3) == 0)
                world.setBlock(pos, state.cycle(AGE), Block.UPDATE_CLIENTS);
        }
        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
            if (state.getValue(AGE) != 7) return InteractionResult.PASS;
            if (!world.isClientSide && world.setBlock(pos, state.setValue(AGE, 0), Block.UPDATE_CLIENTS))
                player.getInventory().placeItemBackInInventory(new ItemStack(produce));
            return InteractionResult.SUCCESS;
        }
        // Listed as ordinary drops, so that a machine can collect them too.
        @Override public List<ItemStack> getDrops(BlockState state, LootParams.Builder context) {
            return state.getValue(AGE) == 7 ? List.of(new ItemStack(produce), new ItemStack(this)) : List.of(new ItemStack(this));
        }
    }

    private static final class Aquatic extends Passable {
        Aquatic(BlockBehaviour.Properties settings) { super(settings); }

        @Override public FluidState getFluidState(BlockState state) {
            return Fluids.WATER.getSource(false);
        }
    }

    // Each saved metadata value has its own stable ID. Reuse native shapes
    // without expanding the Cartesian product of states for every such ID.
    static final class ShapeBase extends FixedShape {
        static final IntegerProperty BASE = IntegerProperty.create("base", 0, 3);
        ShapeBase(BlockBehaviour.Properties settings, String geometry) { super(settings, geometry); }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(BASE);
        }
    }

    static class FixedShape extends Block {
        final String geometry;
        private final BlockState template;

        FixedShape(BlockBehaviour.Properties settings, String geometry) {
            super(settings.noOcclusion());
            this.geometry = geometry;
            if (geometry.equals("cube")) {
                template = Blocks.STONE.defaultBlockState();
            } else if (geometry.matches("stair[0-7]")) {
                int bits = geometry.charAt(5) - '0';
                Direction[] facing = {Direction.EAST, Direction.WEST, Direction.SOUTH, Direction.NORTH};
                template = Blocks.BRICK_STAIRS.defaultBlockState().setValue(StairBlock.FACING, facing[bits & 3])
                    .setValue(StairBlock.HALF, bits < 4 ? Half.BOTTOM : Half.TOP);
            } else {
                var type = switch (geometry) {
                    case "lower" -> SlabType.BOTTOM;
                    case "upper" -> SlabType.TOP;
                    default -> throw new IllegalArgumentException("Unknown fixed geometry");
                };
                template = Blocks.BRICK_SLAB.defaultBlockState().setValue(SlabBlock.TYPE, type);
            }
        }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return template.getShape(world, pos, context);
        }
    }

    private static Block surface(String name, JsonObject traits) {
        if (name.contains("_shingle_"))
            return new StairBlock(Blocks.BRICKS.defaultBlockState(), BlockBehaviour.Properties.ofFullCopy(Blocks.BRICK_STAIRS));
        if (!name.contains("_legacy_")) return new Block(BlockBehaviour.Properties.ofFullCopy(Blocks.STONE));
        var spec = traits.getAsJsonObject(name);
        if (spec == null) throw new IllegalArgumentException("Missing recovered surface");
        int light = spec.get("light").getAsInt();
        if (light < 0 || light > 15) throw new IllegalArgumentException("Invalid light level");
        var settings = BlockBehaviour.Properties.ofFullCopy(Blocks.STONE).lightLevel(state -> light);
        String geometry = spec.get("shape").getAsString();
        if (spec.get("surface").getAsString().equals("shape_base"))
            return new ShapeBase(settings, geometry);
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
            case "quark_chest" -> new ChestPart(settings);
            case "watermill" -> new WheelPart(settings);
            case "woodenpost" -> new PostPart(settings);
            case "biblio_seat" -> new SeatPart(settings);
            case "biblio_table" -> new TablePart(settings);
            case "biblio_light", "biblio_case", "belljar" -> new OrientedPart(settings);
            case "mekanism", "duct", "fluidpipe", "itempipe" -> new MachinePart(settings);
            case "mekanism_conductor" -> new Conductor(settings);
            case "botania_flower" -> new SpecialFlower(settings);
            case "kitchen" -> new Kitchen(settings);
            case "kitchen_fridge" -> new FridgePart(settings);
            case "kitchen_oven" -> new OvenPart(settings);
            case "kitchen_milk_jar", "kitchen_cow_jar" -> new MilkPart(settings);
            case "bookcase" -> new Bookcase(settings);
            case "aquatic" -> new Aquatic(settings);
            case "water", "liquid", "plant", "crystal", "fixture_light" -> new Passable(settings);
            case "glass", "canopy", "joinery", "kitchen_static" -> new Block(settings.noOcclusion());
            default -> new Block(settings);
        };
    }

    static Set<ResourceLocation> register(Path world) {
        var file = world.resolve("recovered-materials.json");
        if (!Files.exists(file)) return Set.of();
        try (var reader = Files.newBufferedReader(file)) {
            var traitsFile = world.resolve("recovered-traits.json");
            var traits = Files.exists(traitsFile)
                ? JsonParser.parseString(Files.readString(traitsFile)).getAsJsonObject() : new JsonObject();
            var ids = new HashSet<ResourceLocation>();
            boolean elevators = false;
            var aliases = new ArrayList<RecoveredDoors.Alias>();
            for (var value : JsonParser.parseReader(reader).getAsJsonArray()) {
                String name = value.getAsString();
                if (!NAME.matcher(name).matches()) throw new IllegalArgumentException("Unknown recovered material");
                var id = new ResourceLocation(name);
                if (!ids.add(id)) throw new IllegalArgumentException("Duplicate recovered material");
                Block block = surface(name, traits);
                Registry.register(BuiltInRegistries.BLOCK, id, block);
                Registry.register(BuiltInRegistries.ITEM, id, new BlockItem(block, new Item.Properties()));
                if (block instanceof RecoveredOpenBlocks.Tank tank) tank.register();
                if (block instanceof RecoveredOpenBlocks.Elevator) elevators = true;
                if (block instanceof RecoveredDoors.Alias alias) aliases.add(alias);
            }
            if (elevators) RecoveredOpenBlocks.registerElevators();
            // Resolve after every recovered ID has been registered. Aliases may only
            // point directly to native blocks in the same door family and geometry.
            for (var alias : aliases) {
                var id = new ResourceLocation(alias.canonical);
                Block target = BuiltInRegistries.BLOCK.getOptional(id)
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
            case "top" -> Half.TOP;
            case "bottom" -> Half.BOTTOM;
            default -> throw new IllegalArgumentException("Invalid stair half");
        };
        return block.defaultBlockState().setValue(StairBlock.FACING, facing).setValue(StairBlock.HALF, half);
    }
}
