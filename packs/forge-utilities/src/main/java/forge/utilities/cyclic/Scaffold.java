// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.ShapeContext;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.item.ItemStack;
import net.minecraft.item.ItemUsageContext;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.math.random.Random;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;

/** Scaffolding to climb. One kind decays, one falls all at once and one gives way to other blocks. */
final class Scaffold extends Block {
    enum Kind { FRAGILE, RESPONSIVE, REPLACEABLE }
    private static final double CLIMB = 0.31;
    // A little narrower than a block, so that whoever leans on it touches it.
    private static final VoxelShape SHAPE = createCuboidShape(0.2, 0, 0.2, 15.8, 16, 15.8);
    private final Kind kind;

    Scaffold(Kind kind) {
        super(settings(kind));
        this.kind = kind;
    }

    private static AbstractBlock.Settings settings(Kind kind) {
        var settings = AbstractBlock.Settings.create().breakInstantly().nonOpaque().sounds(BlockSoundGroup.SCAFFOLDING);
        return kind == Kind.FRAGILE ? settings.ticksRandomly() : settings;
    }

    static void register() {
        ServerTickEvents.END_WORLD_TICK.register(world -> world.getPlayers().forEach(Scaffold::climb));
    }

    @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return SHAPE; }

    @Override public void randomTick(BlockState state, ServerWorld world, BlockPos pos, Random random) {
        if (random.nextBoolean()) world.breakBlock(pos, true);
    }

    @Override public void neighborUpdate(BlockState state, World world, BlockPos pos, Block source, BlockPos from, boolean notify) {
        // The source is the block that was there before, so this happens when a neighbor goes, not when one comes.
        if (kind == Kind.RESPONSIVE && source == this && !world.isClient) world.breakBlock(pos, true);
    }

    @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
        ItemStack held = player.getStackInHand(hand);
        if (kind != Kind.REPLACEABLE || !(held.getItem() instanceof BlockItem item) || item.getBlock() instanceof Scaffold) return ActionResult.PASS;
        if (!world.isClient) {
            world.breakBlock(pos, true);
            held.useOnBlock(new ItemUsageContext(player, hand, hit));
        }
        return ActionResult.success(world.isClient);
    }

    @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
        if (world.isClient || !(entity instanceof LivingEntity mob) || entity instanceof PlayerEntity || !mob.horizontalCollision) return;
        if (mob.forwardSpeed > 0 && mob.getVelocity().y < CLIMB) mob.setVelocity(mob.getVelocity().withAxis(Direction.Axis.Y, CLIMB));
        mob.fallDistance = 0;
    }

    /**
     * Cyclic let players climb by walking into the scaffold. The server cannot see which keys are held, so here they
     * face it and jump, and then keep rising. Sneaking holds them in place.
     */
    static void climb(ServerPlayerEntity player) {
        if (player.isSpectator() || player.getAbilities().flying || player.hasVehicle() || player.isOnGround()) return;
        Vec3d ahead = Vec3d.of(player.getHorizontalFacing().getVector()).multiply(0.05);
        if (player.getWorld().getStatesInBoxIfLoaded(player.getBoundingBox().offset(ahead)).noneMatch(s -> s.getBlock() instanceof Scaffold)) return;
        player.fallDistance = 0;
        boolean rising = player.getY() - player.prevY > 0.01;
        if (!rising && !player.isSneaking()) return;
        player.setVelocity(player.getX() - player.prevX, player.isSneaking() ? 0 : CLIMB, player.getZ() - player.prevZ);
        player.velocityModified = true;
    }

    /** Places scaffolding in mid-air, and through a wall when its holder sneaks. */
    static final class Placer extends BlockItem {
        Placer(Block block, Settings settings) { super(block, settings); }

        private ActionResult put(PlayerEntity player, Hand hand, BlockPos pos, Direction side) {
            return place(new ItemPlacementContext(player, hand, player.getStackInHand(hand), new BlockHitResult(pos.toCenterPos(), side, pos, false)));
        }

        @Override public ActionResult useOnBlock(ItemUsageContext context) {
            PlayerEntity player = context.getPlayer();
            if (player == null || !player.isSneaking()) return super.useOnBlock(context);
            Direction through = context.getSide().getOpposite();
            BlockPos pos = context.getBlockPos();
            for (int i = 0; i < 16; i++, pos = pos.offset(through))
                if (context.getWorld().getBlockState(pos).isReplaceable()) return put(player, context.getHand(), pos, through);
            return ActionResult.FAIL;
        }

        @Override public TypedActionResult<ItemStack> use(World world, PlayerEntity player, Hand hand) {
            ItemStack stack = player.getStackInHand(hand);
            if (player.isSneaking()) return TypedActionResult.pass(stack);
            float pitch = player.getPitch();
            BlockPos pos = BlockPos.ofFloored(player.getX(), player.getY() + 0.5, player.getZ()).up();
            Direction side = player.getHorizontalFacing();
            if (pitch < -82) {
                pos = pos.up(2);
                side = Direction.UP;
            } else if (pitch > 82) {
                pos = pos.down();
                side = Direction.DOWN;
            } else {
                pos = (pitch < -45 ? pos.up() : pitch > 45 ? pos.down() : pos).offset(side);
            }
            if (world.isClient || !world.isAir(pos)) return TypedActionResult.pass(stack);
            return new TypedActionResult<>(put(player, hand, pos, side), stack);
        }
    }
}
