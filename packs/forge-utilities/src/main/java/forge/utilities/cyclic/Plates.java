// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Plate rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.entity.event.v1.ServerLivingEntityEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.world.damagesource.DamageTypes;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.DirectionProperty;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Plates that move whatever touches them. Cyclic moved a player on both sides. Here the server moves
 * everything and sends a player their new velocity, so a client needs no code for it.
 */
final class Plates {
    /** As high as a carpet, a shape that every client knows. */
    static final VoxelShape THIN = Block.box(0, 0, 0, 16, 1, 16);
    private static final int BOUNCE = 300;
    private static final Map<Entity, Long> MOVED = new WeakHashMap<>(), BOUNCING = new WeakHashMap<>();
    private static final Map<LivingEntity, Integer> GLIDING = new WeakHashMap<>();

    static Block create(String id) {
        return switch (id) {
            case "plate_launch_small" -> new Launch(0.8, SoundEvents.SLIME_BLOCK_STEP);
            case "plate_launch_med" -> new Launch(1.3, SoundEvents.SLIME_BLOCK_FALL);
            case "plate_launch_large" -> new Launch(1.8, SoundEvents.SLIME_BLOCK_BREAK);
            case "plate_launch_extra" -> new Launch(5.1, SoundEvents.SLIME_BLOCK_BREAK);
            case "plate_push_slowest", "plate_push_slow", "plate_push", "plate_push_fast" -> new Belt(id);
            case "plate_push_slowest_corner", "plate_push_slow_corner", "plate_push_corner", "plate_push_fast_corner" -> new Corner(id);
            case "plate_push_slowest_angle", "plate_push_slow_angle", "plate_push_med_angle", "plate_push_fast_angle" -> new Ramp(id);
            default -> null;
        };
    }

    static void register() {
        // Cyclic gave launched players a bounce effect. A client would not know it, so the server keeps the time.
        ServerLivingEntityEvents.ALLOW_DAMAGE.register((entity, source, amount) -> {
            Long until = BOUNCING.get(entity);
            if (until == null || !source.is(DamageTypes.FALL) || entity.isShiftKeyDown()) return true;
            if (entity.level().getGameTime() > until) return true;
            if (!entity.isFallFlying()) {
                // Nine tenths of the height, which is what 0.95 of the speed gave.
                entity.setDeltaMovement(entity.getDeltaMovement().with(Direction.Axis.Y, Math.sqrt(0.16 * 0.9 * entity.fallDistance)));
                entity.hurtMarked = true;
                entity.level().playSound(null, entity.blockPosition(), SoundEvents.SLIME_BLOCK_FALL, SoundSource.PLAYERS, 0.5f, 1);
            }
            return false;
        });
        ServerTickEvents.END_SERVER_TICK.register(server -> glide());
    }

    /** For a short while after an Aerial Faith Plate, the air does not slow its passenger down. */
    static void glide() {
        for (var entries = GLIDING.entrySet().iterator(); entries.hasNext();) {
            var entry = entries.next();
            LivingEntity entity = entry.getKey();
            if (entity.isRemoved() || entry.getValue() <= 0 || entity.onGround() && entry.getValue() < 14) {
                entries.remove();
                continue;
            }
            entity.setDeltaMovement(entity.getDeltaMovement().multiply(1 / 0.917, 1, 1 / 0.917));
            if (entity instanceof Player) entity.hurtMarked = true;
            entry.setValue(entry.getValue() - 1);
        }
    }

    static void fling(LivingEntity entity, Vec3 velocity) {
        entity.setDeltaMovement(velocity);
        entity.hurtMarked = true;
        GLIDING.put(entity, 15);
    }

    /** The server sees a player twice each tick, once from their packet and once from its own. */
    private static boolean tooSoon(Entity entity, Level world, int ticks) {
        if (!(entity instanceof Player)) return false;
        Long last = MOVED.get(entity);
        if (last != null && world.getGameTime() - last < ticks && world.getGameTime() >= last) return true;
        MOVED.put(entity, world.getGameTime());
        return false;
    }

    private static boolean ignores(Entity entity, Level world) {
        return world.isClientSide || entity.isSpectator() || entity instanceof Player player && (player.isShiftKeyDown() || player.getAbilities().flying);
    }

    /** The way an entity really moves. The server does not keep that as the velocity of a player. */
    static Vec3 motion(Entity entity) {
        if (!(entity instanceof Player)) return entity.getDeltaMovement();
        Vec3 moved = new Vec3(entity.getX() - entity.xo, 0, entity.getZ() - entity.zo);
        return moved.lengthSqr() > 1 ? Vec3.ZERO : moved;
    }

    private abstract static class Plate extends Block {
        Plate(SoundType sound) {
            super(BlockBehaviour.Properties.ofFullCopy(Blocks.STONE).strength(1, 2).sound(sound).noOcclusion());
        }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return THIN; }
    }

    static final class Launch extends Plate {
        final double power;
        private final SoundEvent sound;

        Launch(double power, SoundEvent sound) {
            super(SoundType.SLIME_BLOCK);
            this.power = power;
            this.sound = sound;
        }

        @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
            if (ignores(entity, world) || entity.isPassenger() || tooSoon(entity, world, 5)) return;
            boolean ridden = entity.isVehicle();
            entity.fallDistance = 0;
            // A mount is heavy, so Cyclic launched it harder.
            entity.setDeltaMovement(motion(entity).with(Direction.Axis.Y, ridden ? power * (power + 0.5) : power));
            entity.hurtMarked = true;
            for (Entity rider : entity.getPassengers()) if (rider instanceof Player) BOUNCING.put(rider, world.getGameTime() + BOUNCE);
            if (entity instanceof Player) BOUNCING.put(entity, world.getGameTime() + BOUNCE);
            world.playSound(null, pos, sound, SoundSource.BLOCKS, 0.3f, 0.5f);
        }
    }

    /** Runs straight on. Corners and ramps of the same speed replace it when it is placed next to other belts. */
    static class Belt extends Plate {
        static final DirectionProperty FACING = BlockStateProperties.HORIZONTAL_FACING;
        static final BooleanProperty FLIPPED = BooleanProperty.create("flipped");
        private static final double CENTERING = 0.02;
        final String speed;
        final double power;

        Belt(String id) {
            super(SoundType.METAL);
            speed = id.replaceAll("_(corner|angle)$", "").replace("plate_push_med", "plate_push");
            power = switch (speed) {
                case "plate_push_slowest" -> 0.08;
                case "plate_push_slow" -> 0.16;
                case "plate_push" -> 0.20;
                case "plate_push_fast" -> 0.32;
                default -> throw new IllegalArgumentException(id);
            };
        }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING); }

        /** Where the belt carries things. */
        Direction flow(BlockState state) { return state.getValue(FACING); }

        @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
            if (ignores(entity, world) || entity.isPassenger() || tooSoon(entity, world, 1)) return;
            carry(state, world, pos, entity);
            entity.fallDistance = 0;
            if (entity instanceof Player || entity.isVehicle()) entity.hurtMarked = true;
        }

        void carry(BlockState state, Level world, BlockPos pos, Entity entity) {
            Direction way = flow(state);
            // Without this an entity just off the ground keeps all its speed and races away.
            entity.setOnGround(true);
            Vec3 push = Vec3.atLowerCornerOf(way.getNormal()).scale(power);
            double off = way.getAxis() == Direction.Axis.Z ? pos.getX() + 0.5 - entity.getX() : pos.getZ() + 0.5 - entity.getZ();
            if (Math.abs(off) > 0.09)
                push = way.getAxis() == Direction.Axis.Z ? push.add(Math.copySign(CENTERING, off), 0, 0) : push.add(0, 0, Math.copySign(CENTERING, off));
            Vec3 now = entity.getDeltaMovement();
            entity.setDeltaMovement(now.x + push.x, 0, now.z + push.z);
            BlockPos next = pos.relative(way);
            if (!(entity instanceof LivingEntity)
                    && (world.getBlockState(next).getBlock() instanceof Ramp || world.getBlockState(next.above()).getBlock() instanceof Ramp)) {
                // Helps an item over the lip of a ramp.
                entity.setOnGround(false);
                entity.push(0, 0.1, 0);
            }
        }

        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return defaultBlockState().setValue(FACING, context.getHorizontalDirection());
        }

        @Override public void setPlacedBy(Level world, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack) {
            if (world.isClientSide || getClass() != Belt.class || placer != null && placer.isShiftKeyDown()) return;
            BlockState joined = join(world, pos);
            if (joined != null) world.setBlockAndUpdate(pos, joined);
        }

        private static Direction flowAt(Level world, BlockPos pos) {
            BlockState state = world.getBlockState(pos);
            return state.getBlock() instanceof Belt belt ? belt.flow(state) : null;
        }

        private BlockState sibling(String suffix) {
            String id = speed.equals("plate_push") && suffix.equals("_angle") ? "plate_push_med_angle" : speed + suffix;
            return CyclicMachines.block(id).defaultBlockState();
        }

        /** Fits a new belt to its neighbors, as rails do. Returns null when it has none. */
        private BlockState join(Level world, BlockPos pos) {
            for (Direction side : new Direction[] {Direction.EAST, Direction.WEST, Direction.SOUTH, Direction.NORTH}) {
                Direction above = flowAt(world, pos.relative(side).above());
                if (above != null) return sibling("_angle").setValue(FACING, side).setValue(FLIPPED, above == side.getOpposite());
            }
            for (Direction a : new Direction[] {Direction.NORTH, Direction.SOUTH}) for (Direction b : new Direction[] {Direction.WEST, Direction.EAST}) {
                Direction one = flowAt(world, pos.relative(a)), two = flowAt(world, pos.relative(b));
                if (one == null || two == null) continue;
                Direction from = two == b.getOpposite() ? b : a, to = from == a ? b : a;
                Direction heading = from.getOpposite();
                return sibling("_corner").setValue(FACING, heading).setValue(FLIPPED, heading.getCounterClockWise() == to);
            }
            for (Direction side : new Direction[] {Direction.SOUTH, Direction.NORTH, Direction.WEST, Direction.EAST}) {
                Direction flow = flowAt(world, pos.relative(side));
                if (flow != null) return defaultBlockState().setValue(FACING, flow);
            }
            return null;
        }
    }

    /** Turns right, or left when flipped. It faces the way things come in. */
    static final class Corner extends Belt {
        Corner(String id) {
            super(id);
            registerDefaultState(defaultBlockState().setValue(FLIPPED, false));
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING, FLIPPED); }
        @Override Direction flow(BlockState state) {
            Direction in = state.getValue(FACING);
            return state.getValue(FLIPPED) ? in.getCounterClockWise() : in.getClockWise();
        }
        @Override public BlockState getStateForPlacement(BlockPlaceContext context) {
            return super.getStateForPlacement(context).setValue(FLIPPED, context.isSecondaryUseActive());
        }
    }

    /** Rises towards its facing. Flipped, it carries things down the same slope. */
    static final class Ramp extends Belt {
        Ramp(String id) {
            super(id);
            registerDefaultState(defaultBlockState().setValue(FLIPPED, false));
        }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) { builder.add(FACING, FLIPPED); }
        @Override Direction flow(BlockState state) { return state.getValue(FLIPPED) ? state.getValue(FACING).getOpposite() : state.getValue(FACING); }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return Shapes.block(); }
        // Cyclic built a fine slope out of eighty steps. No client shape matches it, so the belt lifts instead.
        @Override public VoxelShape getCollisionShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return Shapes.empty(); }

        @Override void carry(BlockState state, Level world, BlockPos pos, Entity entity) {
            boolean down = state.getValue(FLIPPED);
            double along = (down ? power : power * 1.5) * Mth.SQRT_OF_TWO / 2;
            entity.setOnGround(false);
            entity.setDeltaMovement(Vec3.atLowerCornerOf(flow(state).getNormal()).scale(along).add(0, down ? -along : along, 0));
        }
    }

    private Plates() {}
}
