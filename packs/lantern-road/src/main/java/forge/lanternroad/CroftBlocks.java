package forge.lanternroad;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.SlabBlock;
import net.minecraft.world.level.block.StairBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Shape data and the block roster come from the same authoring pass as the Java models. */
final class CroftBlocks {
    record Spec(String kind, String base, int light, double[] shape, boolean solid) {}
    static final Map<String, Block> BLOCKS = new LinkedHashMap<>();

    static void register() {
        try (var input = Objects.requireNonNull(CroftBlocks.class.getResourceAsStream("/lantern-road-blocks.json"));
             var reader = new InputStreamReader(input, StandardCharsets.UTF_8)) {
            var entries = new Gson().fromJson(reader, com.google.gson.JsonObject.class);
            var gson = new Gson();
            for (var key : entries.keySet()) {
                Spec spec = gson.fromJson(entries.get(key), Spec.class);
                if (spec.light < 0 || spec.light > 15 || spec.shape.length != 6)
                    throw new IllegalArgumentException("Bad block definition " + key);
                var id = LanternRoad.id(key);
                Block block;
                if ("slab".equals(spec.kind)) {
                    block = new SlabBlock(BlockBehaviour.Properties.ofFullCopy(Blocks.STONE)
                        .strength(1.8f).lightLevel(state -> spec.light));
                } else if ("stairs".equals(spec.kind)) {
                    var base = spec.base != null && BLOCKS.containsKey(spec.base)
                        ? BLOCKS.get(spec.base) : Blocks.STONE;
                    block = new StairBlock(base.defaultBlockState(), BlockBehaviour.Properties.ofFullCopy(Blocks.STONE)
                        .strength(1.8f).lightLevel(state -> spec.light));
                } else {
                    block = key.startsWith("round_door_") ? new Leaf(key, spec) : new Piece(key, spec);
                }
                BLOCKS.put(key, Registry.register(BuiltInRegistries.BLOCK, id, block));
                var item = Registry.register(BuiltInRegistries.ITEM, id, new BlockItem(block, new Item.Properties()));
                ItemGroupEvents.modifyEntriesEvent(CreativeModeTabs.BUILDING_BLOCKS).register(entriesView -> entriesView.accept(item));
            }
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot read croft roster", e);
        }
    }

    static class Piece extends HorizontalDirectionalBlock {
        private final String name;
        private final VoxelShape[] shapes;
        private static final MapCodec<Piece> CODEC = Codec.STRING.fieldOf("name")
                .xmap(name -> (Piece) Objects.requireNonNull(BLOCKS.get(name)), piece -> piece.name);
        Piece(String name, Spec spec) {
            super(BlockBehaviour.Properties.of().strength(1.8f).noOcclusion().lightLevel(state -> spec.light));
            this.name = name;
            shapes = oriented(spec.shape);
            registerDefaultState(defaultBlockState().setValue(FACING, Direction.NORTH));
        }
        static VoxelShape[] oriented(double[] s) {
            double x=s[0], y=s[1], z=s[2], X=s[3], Y=s[4], Z=s[5];
            if (!(x>=0 && y>=0 && z>=0 && X<=16 && Y<=16 && Z<=16 && x<X && y<Y && z<Z))
                throw new IllegalArgumentException("Invalid croft bounds");
            VoxelShape[] result = new VoxelShape[4];
            result[Direction.NORTH.get2DDataValue()] = box(x,y,z,X,Y,Z);
            result[Direction.EAST.get2DDataValue()] = box(16-Z,y,x,16-z,Y,X);
            result[Direction.SOUTH.get2DDataValue()] = box(16-X,y,16-Z,16-x,Y,16-z);
            result[Direction.WEST.get2DDataValue()] = box(z,y,16-X,Z,Y,16-x);
            return result;
        }
        @Override public BlockState getStateForPlacement(BlockPlaceContext ctx) {
            return defaultBlockState().setValue(FACING, ctx.getHorizontalDirection().getOpposite());
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block,BlockState> builder) { builder.add(FACING); }
        @Override protected MapCodec<Piece> codec() { return CODEC; }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            return shapes[state.getValue(FACING).get2DDataValue()];
        }
    }

    /** Two craftable halves share their hinge when paired. Single leaves remain usable shutters. */
    static final class Leaf extends Piece {
        private static final VoxelShape[] OPEN_SHAPE = oriented(new double[]{0,0,0,4,16,16});
        private final boolean lower;
        Leaf(String name, Spec spec) {
            super(name,spec);
            lower = name.endsWith("_lower");
            registerDefaultState(defaultBlockState().setValue(BlockStateProperties.OPEN,false));
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block,BlockState> builder) {
            super.createBlockStateDefinition(builder);
            builder.add(BlockStateProperties.OPEN);
        }
        @Override public VoxelShape getShape(BlockState s, BlockGetter w, BlockPos p, CollisionContext c) {
            return s.getValue(BlockStateProperties.OPEN) ? OPEN_SHAPE[s.getValue(FACING).get2DDataValue()] : super.getShape(s,w,p,c);
        }
        @Override public InteractionResult use(BlockState s, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
            if (!world.isClientSide) {
                var otherPos = lower ? pos.above() : pos.below();
                var other = world.getBlockState(otherPos);
                boolean opening = !s.getValue(BlockStateProperties.OPEN);
                world.setBlockAndUpdate(pos,s.setValue(BlockStateProperties.OPEN,opening));
                if (other.getBlock() instanceof Leaf leaf && leaf.lower!=lower && other.getValue(FACING)==s.getValue(FACING))
                    world.setBlockAndUpdate(otherPos,other.setValue(BlockStateProperties.OPEN,opening));
                world.playSound(null,pos,opening ? SoundEvents.WOODEN_DOOR_OPEN : SoundEvents.WOODEN_DOOR_CLOSE,
                        SoundSource.BLOCKS, .7f, .91f);
            }
            return InteractionResult.sidedSuccess(world.isClientSide);
        }
    }
}
