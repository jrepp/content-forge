package forge.sevenkettles;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.RandomSource;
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
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;
import org.joml.Vector3f;

final class CabinKit {
    record Entry(String kind, int light) {}
    record Manifest(Map<String, Entry> entries) {}

    static void register() {
        try (var stream = Objects.requireNonNull(CabinKit.class.getResourceAsStream("/seven-kettles-cabin.json"))) {
            var manifest = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Manifest.class);
            manifest.entries.forEach((name, entry) -> {
                var id = SevenKettles.id(name);
                boolean block = entry.kind.equals("block");
                Item item = block ? new BlockItem(Registry.register(BuiltInRegistries.BLOCK, id,
                        new Piece(name, entry.light)), new Item.Properties()) : new Item(new Item.Properties());
                Registry.register(BuiltInRegistries.ITEM, id, item);
                ItemGroupEvents.modifyEntriesEvent(block ? CreativeModeTabs.BUILDING_BLOCKS : CreativeModeTabs.INGREDIENTS)
                        .register(entries -> entries.accept(item));
            });
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Cannot load cabin kit", ex);
        }
    }

    static final class Piece extends HorizontalDirectionalBlock {
        private final String name;
        private final VoxelShape[] shapes = new VoxelShape[4];
        private static final MapCodec<Piece> CODEC = com.mojang.serialization.codecs.RecordCodecBuilder.mapCodec(
                i -> i.group(Codec.STRING.fieldOf("name").forGetter((Piece p) -> p.name),
                        Codec.INT.fieldOf("light").forGetter((Piece p) -> p.defaultBlockState().getLightEmission()))
                        .apply(i, Piece::new));

        Piece(String name, int light) {
            super(BlockBehaviour.Properties.of().strength(1.8f).noOcclusion().lightLevel(state -> light));
            this.name = name;
            registerDefaultState(defaultBlockState().setValue(FACING, Direction.NORTH));
            for (var direction : Direction.Plane.HORIZONTAL) {
                shapes[direction.get2DDataValue()] = shape(name, direction);
            }
        }

        private static VoxelShape shape(String name, Direction facing) {
            if (name.equals("storm_shingles") || name.equals("rush_thatch")) {
                VoxelShape roof = Shapes.empty();
                for (int i=0; i<4; i++) {
                    int a = 4*i, b = a+4, h = 16-3*i;
                    roof = Shapes.or(roof, switch (facing) {
                        case NORTH -> box(0,0,a,16,h,b);
                        case EAST -> box(16-b,0,0,16,h,16);
                        case SOUTH -> box(0,0,16-b,16,h,16-a);
                        default -> box(a,0,0,b,h,16);
                    });
                }
                return roof;
            }
            switch (name) {
                case "hanging_vials", "bone_chimes", "drying_herbs":
                    return facing.getAxis() == Direction.Axis.Z
                            ? box(1,1,5,15,16,11) : box(5,1,1,11,16,15);
                case "rib_fence":
                    return facing.getAxis() == Direction.Axis.Z
                            ? box(0,0,4,16,14,10) : box(4,0,0,10,14,16);
            }
            if (name.equals("blood_font")) return Shapes.or(box(2,0,2,14,5,14),
                    box(1,5,1,15,8,15), box(3,8,3,13,12,13));
            if (name.equals("vesper_bell")) return Shapes.or(box(1,13,5,15,16,11),
                    box(3,7,3,13,14,13), box(5,3,5,11,7,11),
                    box(7,0,7,9,3,9));
            if (name.equals("blood_standard")) return Shapes.or(box(7,0,7,9,16,9),
                    box(3,10,7,13,15,9));
            if (name.equals("blood_oculus")) return facing.getAxis() == Direction.Axis.Z
                    ? box(2,2,6,14,14,10) : box(6,2,2,10,14,14);
            return switch (name) {
                case "bog_cauldron", "ember_cauldron" -> box(0,0,0,16,15,16);
                case "midnight_brew" -> box(0,0,0,16,14,16);
                case "shrunken_head", "thorn_head", "spirit_lantern" -> box(2,0,2,14,16,14);
                case "lashed_stilt", "soot_chimney" -> box(1.5,0,1.5,14.5,16,14.5);
                case "herbalists_table" -> box(0,0,0,16,13,16);
                case "reed_still" -> box(1,0,1,15,11,15);
                case "tallow_cluster", "briar_cradle", "widows_mirror", "vesper_bell",
                        "storm_roost", "midnight_orrery" -> box(2,0,2,14,16,14);
                case "briar_trellis" -> facing.getAxis() == Direction.Axis.Z
                        ? box(0,0,5,16,16,11) : box(5,0,0,11,16,16);
                default -> Shapes.block();
            };
        }

        // Cosmetic ticks stay on the client and require no block entity or network updates.
        @Override public void animateTick(BlockState state, Level world, BlockPos pos, RandomSource random) {
            boolean big = name.equals("midnight_brew");
            boolean chimney = name.equals("soot_chimney");
            boolean hot = name.equals("ember_cauldron");
            if (!big && !hot && !chimney && !name.equals("bog_cauldron") && !name.equals("reed_still")) return;
            if (!world.getBlockState(pos.above()).isAir()) return;
            int count = big ? 4 : 1;
            double y = pos.getY() + (chimney ? 1.02 : name.equals("reed_still") ? .75 : .94);
            for (int i=0; i<count; i++) {
                double x = pos.getX()+.5+(random.nextDouble()-.5)*(big ? 1.7 : .55);
                double z = pos.getZ()+.5+(random.nextDouble()-.5)*(big ? 1.7 : .55);
                world.addParticle(chimney || big ? ParticleTypes.CAMPFIRE_COSY_SMOKE : ParticleTypes.SMOKE,
                        x,y,z,0,.04+random.nextDouble()*.04,0);
                if (!chimney) world.addParticle(big ? ParticleTypes.WITCH : hot ? ParticleTypes.FLAME : ParticleTypes.SPORE_BLOSSOM_AIR,
                        x,y+.05,z,0,.025,0);
            }
        }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext ctx) {
            return shapes[state.getValue(FACING).get2DDataValue()];
        }
        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player,
                                             InteractionHand hand, BlockHitResult hit) {
            if (!name.equals("blood_font") || hand != InteractionHand.MAIN_HAND || !ringFont(world, pos, player.getItemInHand(hand).isEmpty()))
                return InteractionResult.PASS;
            return InteractionResult.SUCCESS;
        }

        static boolean ringFont(Level world, BlockPos pos, boolean emptyHand) {
            if (!emptyHand || !(world instanceof ServerLevel server)) return false;
            server.playSound(null, pos, SoundEvents.BELL_BLOCK, SoundSource.BLOCKS, 1.0f, 0.72f);
            var dust = new DustParticleOptions(new Vector3f(0.95f, 0.015f, 0.035f), 1.0f);
            for (int i = 0; i < 24; i++) {
                double angle = Math.PI * 2 * i / 24.0;
                server.sendParticles(dust, pos.getX() + .5 + Math.cos(angle) * .72,
                        pos.getY() + 1.08, pos.getZ() + .5 + Math.sin(angle) * .72,
                        1, 0, 0, 0, 0);
            }
            return true;
        }
        @Override public BlockState getStateForPlacement(BlockPlaceContext ctx) {
            return defaultBlockState().setValue(FACING, ctx.getHorizontalDirection().getOpposite());
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }
        @Override protected MapCodec<Piece> codec() { return CODEC; }
    }
}
