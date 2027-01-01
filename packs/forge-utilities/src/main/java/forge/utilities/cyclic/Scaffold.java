// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.util.RandomSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.item.context.UseOnContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Scaffolding to climb. One kind decays, one falls all at once and one gives way to other blocks. */
final class Scaffold extends Block {
    enum Kind { FRAGILE, RESPONSIVE, REPLACEABLE }
    private static final double CLIMB = 0.31;
    // A little narrower than a block, so that whoever leans on it touches it.
    private static final VoxelShape SHAPE = box(0.2, 0, 0.2, 15.8, 16, 15.8);
    private final Kind kind;

    Scaffold(Kind kind) {
        super(settings(kind));
        this.kind = kind;
    }

    private static BlockBehaviour.Properties settings(Kind kind) {
        var settings = BlockBehaviour.Properties.of().instabreak().noOcclusion().sound(SoundType.SCAFFOLDING);
        return kind == Kind.FRAGILE ? settings.randomTicks() : settings;
    }

    static void register() {
        ServerTickEvents.END_WORLD_TICK.register(world -> world.players().forEach(Scaffold::climb));
    }

    @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return SHAPE; }

    @Override public void randomTick(BlockState state, ServerLevel world, BlockPos pos, RandomSource random) {
        if (random.nextBoolean()) world.destroyBlock(pos, true);
    }

    @Override public void neighborChanged(BlockState state, Level world, BlockPos pos, Block source, BlockPos from, boolean notify) {
        // The source is the block that was there before, so this happens when a neighbor goes, not when one comes.
        if (kind == Kind.RESPONSIVE && source == this && !world.isClientSide) world.destroyBlock(pos, true);
    }

    @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
        ItemStack held = player.getItemInHand(hand);
        if (kind != Kind.REPLACEABLE || !(held.getItem() instanceof BlockItem item) || item.getBlock() instanceof Scaffold) return InteractionResult.PASS;
        if (!world.isClientSide) {
            world.destroyBlock(pos, true);
            held.useOn(new UseOnContext(player, hand, hit));
        }
        return InteractionResult.sidedSuccess(world.isClientSide);
    }

    @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
        if (world.isClientSide || !(entity instanceof LivingEntity mob) || entity instanceof Player || !mob.horizontalCollision) return;
        if (mob.zza > 0 && mob.getDeltaMovement().y < CLIMB) mob.setDeltaMovement(mob.getDeltaMovement().with(Direction.Axis.Y, CLIMB));
        mob.fallDistance = 0;
    }

    /**
     * Cyclic let players climb by walking into the scaffold. The server cannot see which keys are held, so here they
     * face it and jump, and then keep rising. Sneaking holds them in place.
     */
    static void climb(ServerPlayer player) {
        if (player.isSpectator() || player.getAbilities().flying || player.isPassenger() || player.onGround()) return;
        Vec3 ahead = Vec3.atLowerCornerOf(player.getDirection().getNormal()).scale(0.05);
        if (player.level().getBlockStatesIfLoaded(player.getBoundingBox().move(ahead)).noneMatch(s -> s.getBlock() instanceof Scaffold)) return;
        player.fallDistance = 0;
        boolean rising = player.getY() - player.yo > 0.01;
        if (!rising && !player.isShiftKeyDown()) return;
        player.setDeltaMovement(player.getX() - player.xo, player.isShiftKeyDown() ? 0 : CLIMB, player.getZ() - player.zo);
        player.hurtMarked = true;
    }

    /** Places scaffolding in mid-air, and through a wall when its holder sneaks. */
    static final class Placer extends BlockItem {
        Placer(Block block, net.minecraft.world.item.Item.Properties settings) { super(block, settings); }

        private InteractionResult put(Player player, InteractionHand hand, BlockPos pos, Direction side) {
            return place(new BlockPlaceContext(player, hand, player.getItemInHand(hand), new BlockHitResult(pos.getCenter(), side, pos, false)));
        }

        @Override public InteractionResult useOn(UseOnContext context) {
            Player player = context.getPlayer();
            if (player == null || !player.isShiftKeyDown()) return super.useOn(context);
            Direction through = context.getClickedFace().getOpposite();
            BlockPos pos = context.getClickedPos();
            for (int i = 0; i < 16; i++, pos = pos.relative(through))
                if (context.getLevel().getBlockState(pos).canBeReplaced()) return put(player, context.getHand(), pos, through);
            return InteractionResult.FAIL;
        }

        @Override public InteractionResultHolder<ItemStack> use(Level world, Player player, InteractionHand hand) {
            ItemStack stack = player.getItemInHand(hand);
            if (player.isShiftKeyDown()) return InteractionResultHolder.pass(stack);
            float pitch = player.getXRot();
            BlockPos pos = BlockPos.containing(player.getX(), player.getY() + 0.5, player.getZ()).above();
            Direction side = player.getDirection();
            if (pitch < -82) {
                pos = pos.above(2);
                side = Direction.UP;
            } else if (pitch > 82) {
                pos = pos.below();
                side = Direction.DOWN;
            } else {
                pos = (pitch < -45 ? pos.above() : pitch > 45 ? pos.below() : pos).relative(side);
            }
            if (world.isClientSide || !world.isEmptyBlock(pos)) return InteractionResultHolder.pass(stack);
            return new InteractionResultHolder<>(put(player, hand, pos, side), stack);
        }
    }
}
