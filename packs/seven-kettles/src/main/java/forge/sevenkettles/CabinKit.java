package forge.sevenkettles;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.block.*;
import net.minecraft.item.*;
import net.minecraft.registry.*;
import net.minecraft.state.StateManager;
import net.minecraft.util.*;
import net.minecraft.util.math.*;
import net.minecraft.util.shape.*;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.util.math.random.Random;
import net.minecraft.particle.DustParticleEffect;
import org.joml.Vector3f;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;

final class CabinKit {
    record Entry(String kind, int light) {}
    record Manifest(Map<String, Entry> entries) {}

    static void register() {
        try (var stream = Objects.requireNonNull(CabinKit.class.getResourceAsStream("/seven-kettles-cabin.json"))) {
            var manifest = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Manifest.class);
            manifest.entries.forEach((name, entry) -> {
                var id = SevenKettles.id(name);
                boolean block = entry.kind.equals("block");
                Item item = block ? new BlockItem(Registry.register(Registries.BLOCK, id,
                        new Piece(name, entry.light)), new Item.Settings()) : new Item(new Item.Settings());
                Registry.register(Registries.ITEM, id, item);
                ItemGroupEvents.modifyEntriesEvent(block ? ItemGroups.BUILDING_BLOCKS : ItemGroups.INGREDIENTS)
                        .register(entries -> entries.add(item));
            });
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Cannot load cabin kit", ex);
        }
    }

    static final class Piece extends HorizontalFacingBlock {
        private final String name;
        private final VoxelShape[] shapes = new VoxelShape[4];
        private static final MapCodec<Piece> CODEC = com.mojang.serialization.codecs.RecordCodecBuilder.mapCodec(
                i -> i.group(Codec.STRING.fieldOf("name").forGetter((Piece p) -> p.name),
                        Codec.INT.fieldOf("light").forGetter((Piece p) -> p.getDefaultState().getLuminance()))
                        .apply(i, Piece::new));

        Piece(String name, int light) {
            super(AbstractBlock.Settings.create().strength(1.8f).nonOpaque().luminance(state -> light));
            this.name = name;
            setDefaultState(getDefaultState().with(FACING, Direction.NORTH));
            for (var direction : Direction.Type.HORIZONTAL) {
                shapes[direction.getHorizontal()] = shape(name, direction);
            }
        }

        private static VoxelShape shape(String name, Direction facing) {
            if (name.equals("storm_shingles") || name.equals("rush_thatch")) {
                VoxelShape roof = VoxelShapes.empty();
                for (int i=0; i<4; i++) {
                    int a = 4*i, b = a+4, h = 16-3*i;
                    roof = VoxelShapes.union(roof, switch (facing) {
                        case NORTH -> createCuboidShape(0,0,a,16,h,b);
                        case EAST -> createCuboidShape(16-b,0,0,16,h,16);
                        case SOUTH -> createCuboidShape(0,0,16-b,16,h,16-a);
                        default -> createCuboidShape(a,0,0,b,h,16);
                    });
                }
                return roof;
            }
            switch (name) {
                case "hanging_vials", "bone_chimes", "drying_herbs":
                    return facing.getAxis() == Direction.Axis.Z
                            ? createCuboidShape(1,1,5,15,16,11) : createCuboidShape(5,1,1,11,16,15);
                case "rib_fence":
                    return facing.getAxis() == Direction.Axis.Z
                            ? createCuboidShape(0,0,4,16,14,10) : createCuboidShape(4,0,0,10,14,16);
            }
            if (name.equals("blood_font")) return VoxelShapes.union(createCuboidShape(2,0,2,14,5,14),
                    createCuboidShape(1,5,1,15,8,15), createCuboidShape(3,8,3,13,12,13));
            if (name.equals("vesper_bell")) return VoxelShapes.union(createCuboidShape(1,13,5,15,16,11),
                    createCuboidShape(3,7,3,13,14,13), createCuboidShape(5,3,5,11,7,11),
                    createCuboidShape(7,0,7,9,3,9));
            if (name.equals("blood_standard")) return VoxelShapes.union(createCuboidShape(7,0,7,9,16,9),
                    createCuboidShape(3,10,7,13,15,9));
            if (name.equals("blood_oculus")) return facing.getAxis() == Direction.Axis.Z
                    ? createCuboidShape(2,2,6,14,14,10) : createCuboidShape(6,2,2,10,14,14);
            return switch (name) {
                case "bog_cauldron", "ember_cauldron" -> createCuboidShape(0,0,0,16,15,16);
                case "midnight_brew" -> createCuboidShape(0,0,0,16,14,16);
                case "shrunken_head", "thorn_head", "spirit_lantern" -> createCuboidShape(2,0,2,14,16,14);
                case "lashed_stilt", "soot_chimney" -> createCuboidShape(1.5,0,1.5,14.5,16,14.5);
                case "herbalists_table" -> createCuboidShape(0,0,0,16,13,16);
                case "reed_still" -> createCuboidShape(1,0,1,15,11,15);
                case "tallow_cluster", "briar_cradle", "widows_mirror", "vesper_bell",
                        "storm_roost", "midnight_orrery" -> createCuboidShape(2,0,2,14,16,14);
                case "briar_trellis" -> facing.getAxis() == Direction.Axis.Z
                        ? createCuboidShape(0,0,5,16,16,11) : createCuboidShape(5,0,0,11,16,16);
                default -> VoxelShapes.fullCube();
            };
        }

        // Cosmetic ticks stay on the client and require no block entity or network updates.
        @Override public void randomDisplayTick(BlockState state, World world, BlockPos pos, Random random) {
            boolean big = name.equals("midnight_brew");
            boolean chimney = name.equals("soot_chimney");
            boolean hot = name.equals("ember_cauldron");
            if (!big && !hot && !chimney && !name.equals("bog_cauldron") && !name.equals("reed_still")) return;
            if (!world.getBlockState(pos.up()).isAir()) return;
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

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext ctx) {
            return shapes[state.get(FACING).getHorizontal()];
        }
        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player,
                                             Hand hand, BlockHitResult hit) {
            if (!name.equals("blood_font") || hand != Hand.MAIN_HAND || !ringFont(world, pos, player.getStackInHand(hand).isEmpty()))
                return ActionResult.PASS;
            return ActionResult.SUCCESS;
        }

        static boolean ringFont(World world, BlockPos pos, boolean emptyHand) {
            if (!emptyHand || !(world instanceof ServerWorld server)) return false;
            server.playSound(null, pos, SoundEvents.BLOCK_BELL_USE, SoundCategory.BLOCKS, 1.0f, 0.72f);
            var dust = new DustParticleEffect(new Vector3f(0.95f, 0.015f, 0.035f), 1.0f);
            for (int i = 0; i < 24; i++) {
                double angle = Math.PI * 2 * i / 24.0;
                server.spawnParticles(dust, pos.getX() + .5 + Math.cos(angle) * .72,
                        pos.getY() + 1.08, pos.getZ() + .5 + Math.sin(angle) * .72,
                        1, 0, 0, 0, 0);
            }
            return true;
        }
        @Override public BlockState getPlacementState(ItemPlacementContext ctx) {
            return getDefaultState().with(FACING, ctx.getHorizontalPlayerFacing().getOpposite());
        }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }
        @Override protected MapCodec<Piece> getCodec() { return CODEC; }
    }
}
