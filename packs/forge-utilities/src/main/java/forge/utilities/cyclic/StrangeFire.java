// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import com.mojang.serialization.MapCodec;
import java.util.Map;
import net.fabricmc.fabric.api.registry.FlammableBlockRegistry;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.monster.Enemy;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.GameRules;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.block.BaseFireBlock;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.PipeBlock;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.level.material.MapColor;
import net.minecraft.world.level.material.PushReaction;

/** Fire that spreads through the air around fuel but never burns the fuel. Dark fire burns monsters, frost fire slows. */
final class StrangeFire extends BaseFireBlock {
    // Cyclic counted to 15. Four steps of five burn as long and need a quarter of the block states.
    static final IntegerProperty AGE = IntegerProperty.create("age", 0, 3);
    private static final Map<Direction, BooleanProperty> SIDES = PipeBlock.PROPERTY_BY_DIRECTION;
    private final boolean frost;

    StrangeFire(boolean frost) {
        super(BlockBehaviour.Properties.of().mapColor(MapColor.FIRE).replaceable().noCollission().instabreak()
            .lightLevel(state -> 15).sound(SoundType.WOOL).pushReaction(PushReaction.DESTROY).noLootTable(), 0);
        this.frost = frost;
        BlockState state = defaultBlockState().setValue(AGE, 0);
        for (Direction d : Direction.values()) if (d != Direction.DOWN) state = state.setValue(SIDES.get(d), false);
        registerDefaultState(state);
    }

    @Override protected MapCodec<StrangeFire> codec() { return simpleCodec(settings -> new StrangeFire(frost)); }

    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        builder.add(AGE);
        for (Direction d : Direction.values()) if (d != Direction.DOWN) builder.add(SIDES.get(d));
    }

    @Override protected boolean canBurn(BlockState state) {
        var fuel = FlammableBlockRegistry.getDefaultInstance().get(state.getBlock());
        return fuel != null && fuel.getSpreadChance() > 0;
    }

    /** The shape that fire takes here. It clings to fuel when there is no floor. */
    private BlockState shaped(BlockGetter world, BlockPos pos, int age) {
        BlockState state = defaultBlockState().setValue(AGE, age), floor = world.getBlockState(pos.below());
        if (canBurn(floor) || floor.isFaceSturdy(world, pos.below(), Direction.UP)) return state;
        for (Direction d : Direction.values()) if (d != Direction.DOWN) state = state.setValue(SIDES.get(d), canBurn(world.getBlockState(pos.relative(d))));
        return state;
    }

    @Override public BlockState getStateForPlacement(BlockPlaceContext context) { return shaped(context.getLevel(), context.getClickedPos(), 0); }

    private boolean nearFuel(BlockGetter world, BlockPos pos) {
        for (Direction d : Direction.values()) if (canBurn(world.getBlockState(pos.relative(d)))) return true;
        return false;
    }

    private static boolean floor(BlockGetter world, BlockPos pos) {
        return world.getBlockState(pos.below()).isFaceSturdy(world, pos.below(), Direction.UP);
    }

    @Override public boolean canSurvive(BlockState state, LevelReader world, BlockPos pos) { return floor(world, pos) || nearFuel(world, pos); }

    @Override public BlockState updateShape(BlockState state, Direction side, BlockState other, LevelAccessor world, BlockPos pos, BlockPos from) {
        return canSurvive(state, world, pos) ? shaped(world, pos, state.getValue(AGE)) : Blocks.AIR.defaultBlockState();
    }

    @Override public void onPlace(BlockState state, Level world, BlockPos pos, BlockState old, boolean notify) {
        super.onPlace(state, world, pos, old, notify);
        wait(world, pos);
    }
    private void wait(Level world, BlockPos pos) { world.scheduleTick(pos, this, 30 + world.random.nextInt(10)); }

    private static boolean rained(Level world, BlockPos pos) {
        if (!world.isRaining()) return false;
        if (world.isRainingAt(pos)) return true;
        for (Direction d : Direction.Plane.HORIZONTAL) if (world.isRainingAt(pos.relative(d))) return true;
        return false;
    }

    @Override public void tick(BlockState state, ServerLevel world, BlockPos pos, RandomSource random) {
        if (!world.getGameRules().getBoolean(GameRules.RULE_DOFIRETICK)) return;
        int age = state.getValue(AGE);
        boolean eternal = world.getBlockState(pos.below()).is(world.dimensionType().infiniburn());
        if (!canSurvive(state, world, pos) || !eternal && goesOut(world, pos, age, random)) {
            world.removeBlock(pos, false);
            return;
        }
        if (age < 3 && random.nextInt(12) == 0) world.setBlock(pos, state.setValue(AGE, ++age), Block.UPDATE_INVISIBLE);
        wait(world, pos);
        spread(world, pos, age, random);
    }

    private boolean goesOut(ServerLevel world, BlockPos pos, int age, RandomSource random) {
        if (rained(world, pos) && random.nextFloat() < 0.2f + age * 0.15f) return true;
        if (age == 3 && random.nextBoolean()) return true;
        return age > 0 && !nearFuel(world, pos);
    }

    private void spread(ServerLevel world, BlockPos pos, int age, RandomSource random) {
        for (BlockPos to : BlockPos.betweenClosed(pos.offset(-1, -1, -1), pos.offset(1, 4, 1))) {
            if (!world.isEmptyBlock(to) || rained(world, to)) continue;
            int lure = 0;
            for (Direction d : Direction.values()) {
                var fuel = FlammableBlockRegistry.getDefaultInstance().get(world.getBlockState(to.relative(d)).getBlock());
                if (fuel != null) lure = Math.max(lure, fuel.getBurnChance());
            }
            if (lure == 0) continue;
            int chance = (lure + 40 + world.getDifficulty().getId() * 7) / (age * 5 + 30);
            int climb = Math.max(1, to.getY() - pos.getY());
            if (random.nextInt(100 * climb) <= chance) world.setBlockAndUpdate(to, shaped(world, to, age));
        }
    }

    @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
        if (world.isClientSide || !(entity instanceof LivingEntity living)) return;
        if (!frost) {
            if (entity instanceof Enemy) entity.setSecondsOnFire(10);
        } else if (!living.hasEffect(MobEffects.MOVEMENT_SLOWDOWN)) {
            if (world.random.nextDouble() < 0.35) entity.setSecondsOnFire(3);
            living.addEffect(new MobEffectInstance(MobEffects.WEAKNESS, 200, 1));
            living.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SLOWDOWN, 200, 1));
        }
    }
}
