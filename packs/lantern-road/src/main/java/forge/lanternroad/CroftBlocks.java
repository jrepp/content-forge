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
import net.minecraft.block.*;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.*;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.Properties;
import net.minecraft.util.*;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.*;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;

/** Shape data and the block roster come from the same authoring pass as the Java models. */
final class CroftBlocks {
    record Spec(int light, double[] shape, boolean solid) {}
    static final Map<String, Piece> BLOCKS = new LinkedHashMap<>();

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
                Piece block = key.startsWith("round_door_") ? new Leaf(key, spec) : new Piece(key, spec);
                BLOCKS.put(key, Registry.register(Registries.BLOCK, id, block));
                var item = Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                ItemGroupEvents.modifyEntriesEvent(ItemGroups.BUILDING_BLOCKS).register(entriesView -> entriesView.add(item));
            }
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot read croft roster", e);
        }
    }

    static class Piece extends HorizontalFacingBlock {
        private final String name;
        private final VoxelShape[] shapes;
        private static final MapCodec<Piece> CODEC = Codec.STRING.fieldOf("name")
                .xmap(name -> Objects.requireNonNull(BLOCKS.get(name)), piece -> piece.name);
        Piece(String name, Spec spec) {
            super(AbstractBlock.Settings.create().strength(1.8f).nonOpaque().luminance(state -> spec.light));
            this.name = name;
            shapes = oriented(spec.shape);
            setDefaultState(getDefaultState().with(FACING, Direction.NORTH));
        }
        static VoxelShape[] oriented(double[] s) {
            double x=s[0], y=s[1], z=s[2], X=s[3], Y=s[4], Z=s[5];
            if (!(x>=0 && y>=0 && z>=0 && X<=16 && Y<=16 && Z<=16 && x<X && y<Y && z<Z))
                throw new IllegalArgumentException("Invalid croft bounds");
            VoxelShape[] result = new VoxelShape[4];
            result[Direction.NORTH.getHorizontal()] = createCuboidShape(x,y,z,X,Y,Z);
            result[Direction.EAST.getHorizontal()] = createCuboidShape(16-Z,y,x,16-z,Y,X);
            result[Direction.SOUTH.getHorizontal()] = createCuboidShape(16-X,y,16-Z,16-x,Y,16-z);
            result[Direction.WEST.getHorizontal()] = createCuboidShape(z,y,16-X,Z,Y,16-x);
            return result;
        }
        @Override public BlockState getPlacementState(ItemPlacementContext ctx) {
            return getDefaultState().with(FACING, ctx.getHorizontalPlayerFacing().getOpposite());
        }
        @Override protected void appendProperties(StateManager.Builder<Block,BlockState> builder) { builder.add(FACING); }
        @Override protected MapCodec<Piece> getCodec() { return CODEC; }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            return shapes[state.get(FACING).getHorizontal()];
        }
    }

    /** Two craftable halves share their hinge when paired. Single leaves remain usable shutters. */
    static final class Leaf extends Piece {
        private static final VoxelShape[] OPEN_SHAPE = oriented(new double[]{0,0,0,4,16,16});
        private final boolean lower;
        Leaf(String name, Spec spec) {
            super(name,spec);
            lower = name.endsWith("_lower");
            setDefaultState(getDefaultState().with(Properties.OPEN,false));
        }
        @Override protected void appendProperties(StateManager.Builder<Block,BlockState> builder) {
            super.appendProperties(builder);
            builder.add(Properties.OPEN);
        }
        @Override public VoxelShape getOutlineShape(BlockState s, BlockView w, BlockPos p, ShapeContext c) {
            return s.get(Properties.OPEN) ? OPEN_SHAPE[s.get(FACING).getHorizontal()] : super.getOutlineShape(s,w,p,c);
        }
        @Override public ActionResult onUse(BlockState s, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
            if (!world.isClient) {
                var otherPos = lower ? pos.up() : pos.down();
                var other = world.getBlockState(otherPos);
                boolean opening = !s.get(Properties.OPEN);
                world.setBlockState(pos,s.with(Properties.OPEN,opening));
                if (other.getBlock() instanceof Leaf leaf && leaf.lower!=lower && other.get(FACING)==s.get(FACING))
                    world.setBlockState(otherPos,other.with(Properties.OPEN,opening));
                world.playSound(null,pos,opening ? SoundEvents.BLOCK_WOODEN_DOOR_OPEN : SoundEvents.BLOCK_WOODEN_DOOR_CLOSE,
                        SoundCategory.BLOCKS, .7f, .91f);
            }
            return ActionResult.success(world.isClient);
        }
    }
}
