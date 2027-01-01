// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Plate rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.entity.event.v1.ServerLivingEntityEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ShapeContext;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.damage.DamageTypes;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.item.ItemStack;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvent;
import net.minecraft.sound.SoundEvents;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.BooleanProperty;
import net.minecraft.state.property.DirectionProperty;
import net.minecraft.state.property.Properties;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.util.shape.VoxelShapes;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;

/**
 * Plates that move whatever touches them. Cyclic moved a player on both sides. Here the server moves
 * everything and sends a player their new velocity, so a client needs no code for it.
 */
final class Plates {
    /** As high as a carpet, a shape that every client knows. */
    static final VoxelShape THIN = Block.createCuboidShape(0, 0, 0, 16, 1, 16);
    private static final int BOUNCE = 300;
    private static final Map<Entity, Long> MOVED = new WeakHashMap<>(), BOUNCING = new WeakHashMap<>();
    private static final Map<LivingEntity, Integer> GLIDING = new WeakHashMap<>();

    static Block create(String id) {
        return switch (id) {
            case "plate_launch_small" -> new Launch(0.8, SoundEvents.BLOCK_SLIME_BLOCK_STEP);
            case "plate_launch_med" -> new Launch(1.3, SoundEvents.BLOCK_SLIME_BLOCK_FALL);
            case "plate_launch_large" -> new Launch(1.8, SoundEvents.BLOCK_SLIME_BLOCK_BREAK);
            case "plate_launch_extra" -> new Launch(5.1, SoundEvents.BLOCK_SLIME_BLOCK_BREAK);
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
            if (until == null || !source.isOf(DamageTypes.FALL) || entity.isSneaking()) return true;
            if (entity.getWorld().getTime() > until) return true;
            if (!entity.isFallFlying()) {
                // Nine tenths of the height, which is what 0.95 of the speed gave.
                entity.setVelocity(entity.getVelocity().withAxis(Direction.Axis.Y, Math.sqrt(0.16 * 0.9 * entity.fallDistance)));
                entity.velocityModified = true;
                entity.getWorld().playSound(null, entity.getBlockPos(), SoundEvents.BLOCK_SLIME_BLOCK_FALL, SoundCategory.PLAYERS, 0.5f, 1);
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
            if (entity.isRemoved() || entry.getValue() <= 0 || entity.isOnGround() && entry.getValue() < 14) {
                entries.remove();
                continue;
            }
            entity.setVelocity(entity.getVelocity().multiply(1 / 0.917, 1, 1 / 0.917));
            if (entity instanceof PlayerEntity) entity.velocityModified = true;
            entry.setValue(entry.getValue() - 1);
        }
    }

    static void fling(LivingEntity entity, Vec3d velocity) {
        entity.setVelocity(velocity);
        entity.velocityModified = true;
        GLIDING.put(entity, 15);
    }

    /** The server sees a player twice each tick, once from their packet and once from its own. */
    private static boolean tooSoon(Entity entity, World world, int ticks) {
        if (!(entity instanceof PlayerEntity)) return false;
        Long last = MOVED.get(entity);
        if (last != null && world.getTime() - last < ticks && world.getTime() >= last) return true;
        MOVED.put(entity, world.getTime());
        return false;
    }

    private static boolean ignores(Entity entity, World world) {
        return world.isClient || entity.isSpectator() || entity instanceof PlayerEntity player && (player.isSneaking() || player.getAbilities().flying);
    }

    /** The way an entity really moves. The server does not keep that as the velocity of a player. */
    static Vec3d motion(Entity entity) {
        if (!(entity instanceof PlayerEntity)) return entity.getVelocity();
        Vec3d moved = new Vec3d(entity.getX() - entity.prevX, 0, entity.getZ() - entity.prevZ);
        return moved.lengthSquared() > 1 ? Vec3d.ZERO : moved;
    }

    private abstract static class Plate extends Block {
        Plate(BlockSoundGroup sound) {
            super(AbstractBlock.Settings.copy(Blocks.STONE).strength(1, 2).sounds(sound).nonOpaque());
        }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return THIN; }
    }

    static final class Launch extends Plate {
        final double power;
        private final SoundEvent sound;

        Launch(double power, SoundEvent sound) {
            super(BlockSoundGroup.SLIME);
            this.power = power;
            this.sound = sound;
        }

        @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
            if (ignores(entity, world) || entity.hasVehicle() || tooSoon(entity, world, 5)) return;
            boolean ridden = entity.hasPassengers();
            entity.fallDistance = 0;
            // A mount is heavy, so Cyclic launched it harder.
            entity.setVelocity(motion(entity).withAxis(Direction.Axis.Y, ridden ? power * (power + 0.5) : power));
            entity.velocityModified = true;
            for (Entity rider : entity.getPassengerList()) if (rider instanceof PlayerEntity) BOUNCING.put(rider, world.getTime() + BOUNCE);
            if (entity instanceof PlayerEntity) BOUNCING.put(entity, world.getTime() + BOUNCE);
            world.playSound(null, pos, sound, SoundCategory.BLOCKS, 0.3f, 0.5f);
        }
    }

    /** Runs straight on. Corners and ramps of the same speed replace it when it is placed next to other belts. */
    static class Belt extends Plate {
        static final DirectionProperty FACING = Properties.HORIZONTAL_FACING;
        static final BooleanProperty FLIPPED = BooleanProperty.of("flipped");
        private static final double CENTERING = 0.02;
        final String speed;
        final double power;

        Belt(String id) {
            super(BlockSoundGroup.METAL);
            speed = id.replaceAll("_(corner|angle)$", "").replace("plate_push_med", "plate_push");
            power = switch (speed) {
                case "plate_push_slowest" -> 0.08;
                case "plate_push_slow" -> 0.16;
                case "plate_push" -> 0.20;
                case "plate_push_fast" -> 0.32;
                default -> throw new IllegalArgumentException(id);
            };
        }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING); }

        /** Where the belt carries things. */
        Direction flow(BlockState state) { return state.get(FACING); }

        @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
            if (ignores(entity, world) || entity.hasVehicle() || tooSoon(entity, world, 1)) return;
            carry(state, world, pos, entity);
            entity.fallDistance = 0;
            if (entity instanceof PlayerEntity || entity.hasPassengers()) entity.velocityModified = true;
        }

        void carry(BlockState state, World world, BlockPos pos, Entity entity) {
            Direction way = flow(state);
            // Without this an entity just off the ground keeps all its speed and races away.
            entity.setOnGround(true);
            Vec3d push = Vec3d.of(way.getVector()).multiply(power);
            double off = way.getAxis() == Direction.Axis.Z ? pos.getX() + 0.5 - entity.getX() : pos.getZ() + 0.5 - entity.getZ();
            if (Math.abs(off) > 0.09)
                push = way.getAxis() == Direction.Axis.Z ? push.add(Math.copySign(CENTERING, off), 0, 0) : push.add(0, 0, Math.copySign(CENTERING, off));
            Vec3d now = entity.getVelocity();
            entity.setVelocity(now.x + push.x, 0, now.z + push.z);
            BlockPos next = pos.offset(way);
            if (!(entity instanceof LivingEntity)
                    && (world.getBlockState(next).getBlock() instanceof Ramp || world.getBlockState(next.up()).getBlock() instanceof Ramp)) {
                // Helps an item over the lip of a ramp.
                entity.setOnGround(false);
                entity.addVelocity(0, 0.1, 0);
            }
        }

        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return getDefaultState().with(FACING, context.getHorizontalPlayerFacing());
        }

        @Override public void onPlaced(World world, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack) {
            if (world.isClient || getClass() != Belt.class || placer != null && placer.isSneaking()) return;
            BlockState joined = join(world, pos);
            if (joined != null) world.setBlockState(pos, joined);
        }

        private static Direction flowAt(World world, BlockPos pos) {
            BlockState state = world.getBlockState(pos);
            return state.getBlock() instanceof Belt belt ? belt.flow(state) : null;
        }

        private BlockState sibling(String suffix) {
            String id = speed.equals("plate_push") && suffix.equals("_angle") ? "plate_push_med_angle" : speed + suffix;
            return CyclicMachines.block(id).getDefaultState();
        }

        /** Fits a new belt to its neighbors, as rails do. Returns null when it has none. */
        private BlockState join(World world, BlockPos pos) {
            for (Direction side : new Direction[] {Direction.EAST, Direction.WEST, Direction.SOUTH, Direction.NORTH}) {
                Direction above = flowAt(world, pos.offset(side).up());
                if (above != null) return sibling("_angle").with(FACING, side).with(FLIPPED, above == side.getOpposite());
            }
            for (Direction a : new Direction[] {Direction.NORTH, Direction.SOUTH}) for (Direction b : new Direction[] {Direction.WEST, Direction.EAST}) {
                Direction one = flowAt(world, pos.offset(a)), two = flowAt(world, pos.offset(b));
                if (one == null || two == null) continue;
                Direction from = two == b.getOpposite() ? b : a, to = from == a ? b : a;
                Direction heading = from.getOpposite();
                return sibling("_corner").with(FACING, heading).with(FLIPPED, heading.rotateYCounterclockwise() == to);
            }
            for (Direction side : new Direction[] {Direction.SOUTH, Direction.NORTH, Direction.WEST, Direction.EAST}) {
                Direction flow = flowAt(world, pos.offset(side));
                if (flow != null) return getDefaultState().with(FACING, flow);
            }
            return null;
        }
    }

    /** Turns right, or left when flipped. It faces the way things come in. */
    static final class Corner extends Belt {
        Corner(String id) {
            super(id);
            setDefaultState(getDefaultState().with(FLIPPED, false));
        }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING, FLIPPED); }
        @Override Direction flow(BlockState state) {
            Direction in = state.get(FACING);
            return state.get(FLIPPED) ? in.rotateYCounterclockwise() : in.rotateYClockwise();
        }
        @Override public BlockState getPlacementState(ItemPlacementContext context) {
            return super.getPlacementState(context).with(FLIPPED, context.shouldCancelInteraction());
        }
    }

    /** Rises towards its facing. Flipped, it carries things down the same slope. */
    static final class Ramp extends Belt {
        Ramp(String id) {
            super(id);
            setDefaultState(getDefaultState().with(FLIPPED, false));
        }
        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) { builder.add(FACING, FLIPPED); }
        @Override Direction flow(BlockState state) { return state.get(FLIPPED) ? state.get(FACING).getOpposite() : state.get(FACING); }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return VoxelShapes.fullCube(); }
        // Cyclic built a fine slope out of eighty steps. No client shape matches it, so the belt lifts instead.
        @Override public VoxelShape getCollisionShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return VoxelShapes.empty(); }

        @Override void carry(BlockState state, World world, BlockPos pos, Entity entity) {
            boolean down = state.get(FLIPPED);
            double along = (down ? power : power * 1.5) * MathHelper.SQUARE_ROOT_OF_TWO / 2;
            entity.setOnGround(false);
            entity.setVelocity(Vec3d.of(flow(state).getVector()).multiply(along).add(0, down ? -along : along, 0));
        }
    }

    private Plates() {}
}
