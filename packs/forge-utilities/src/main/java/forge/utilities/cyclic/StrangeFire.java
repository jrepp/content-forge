// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import com.mojang.serialization.MapCodec;
import java.util.Map;
import net.fabricmc.fabric.api.registry.FlammableBlockRegistry;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.AbstractFireBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ConnectingBlock;
import net.minecraft.block.MapColor;
import net.minecraft.block.piston.PistonBehavior;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.entity.mob.Monster;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.BooleanProperty;
import net.minecraft.state.property.IntProperty;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.random.Random;
import net.minecraft.world.BlockView;
import net.minecraft.world.GameRules;
import net.minecraft.world.World;
import net.minecraft.world.WorldAccess;
import net.minecraft.world.WorldView;

/** Fire that spreads through the air around fuel but never burns the fuel. Dark fire burns monsters, frost fire slows. */
final class StrangeFire extends AbstractFireBlock {
    // Cyclic counted to 15. Four steps of five burn as long and need a quarter of the block states.
    static final IntProperty AGE = IntProperty.of("age", 0, 3);
    private static final Map<Direction, BooleanProperty> SIDES = ConnectingBlock.FACING_PROPERTIES;
    private final boolean frost;

    StrangeFire(boolean frost) {
        super(AbstractBlock.Settings.create().mapColor(MapColor.BRIGHT_RED).replaceable().noCollision().breakInstantly()
            .luminance(state -> 15).sounds(BlockSoundGroup.WOOL).pistonBehavior(PistonBehavior.DESTROY).dropsNothing(), 0);
        this.frost = frost;
        BlockState state = getDefaultState().with(AGE, 0);
        for (Direction d : Direction.values()) if (d != Direction.DOWN) state = state.with(SIDES.get(d), false);
        setDefaultState(state);
    }

    @Override protected MapCodec<StrangeFire> getCodec() { return createCodec(settings -> new StrangeFire(frost)); }

    @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
        builder.add(AGE);
        for (Direction d : Direction.values()) if (d != Direction.DOWN) builder.add(SIDES.get(d));
    }

    @Override protected boolean isFlammable(BlockState state) {
        var fuel = FlammableBlockRegistry.getDefaultInstance().get(state.getBlock());
        return fuel != null && fuel.getSpreadChance() > 0;
    }

    /** The shape that fire takes here. It clings to fuel when there is no floor. */
    private BlockState shaped(BlockView world, BlockPos pos, int age) {
        BlockState state = getDefaultState().with(AGE, age), floor = world.getBlockState(pos.down());
        if (isFlammable(floor) || floor.isSideSolidFullSquare(world, pos.down(), Direction.UP)) return state;
        for (Direction d : Direction.values()) if (d != Direction.DOWN) state = state.with(SIDES.get(d), isFlammable(world.getBlockState(pos.offset(d))));
        return state;
    }

    @Override public BlockState getPlacementState(ItemPlacementContext context) { return shaped(context.getWorld(), context.getBlockPos(), 0); }

    private boolean nearFuel(BlockView world, BlockPos pos) {
        for (Direction d : Direction.values()) if (isFlammable(world.getBlockState(pos.offset(d)))) return true;
        return false;
    }

    private static boolean floor(BlockView world, BlockPos pos) {
        return world.getBlockState(pos.down()).isSideSolidFullSquare(world, pos.down(), Direction.UP);
    }

    @Override public boolean canPlaceAt(BlockState state, WorldView world, BlockPos pos) { return floor(world, pos) || nearFuel(world, pos); }

    @Override public BlockState getStateForNeighborUpdate(BlockState state, Direction side, BlockState other, WorldAccess world, BlockPos pos, BlockPos from) {
        return canPlaceAt(state, world, pos) ? shaped(world, pos, state.get(AGE)) : Blocks.AIR.getDefaultState();
    }

    @Override public void onBlockAdded(BlockState state, World world, BlockPos pos, BlockState old, boolean notify) {
        super.onBlockAdded(state, world, pos, old, notify);
        wait(world, pos);
    }
    private void wait(World world, BlockPos pos) { world.scheduleBlockTick(pos, this, 30 + world.random.nextInt(10)); }

    private static boolean rained(World world, BlockPos pos) {
        if (!world.isRaining()) return false;
        if (world.hasRain(pos)) return true;
        for (Direction d : Direction.Type.HORIZONTAL) if (world.hasRain(pos.offset(d))) return true;
        return false;
    }

    @Override public void scheduledTick(BlockState state, ServerWorld world, BlockPos pos, Random random) {
        if (!world.getGameRules().getBoolean(GameRules.DO_FIRE_TICK)) return;
        int age = state.get(AGE);
        boolean eternal = world.getBlockState(pos.down()).isIn(world.getDimension().infiniburn());
        if (!canPlaceAt(state, world, pos) || !eternal && goesOut(world, pos, age, random)) {
            world.removeBlock(pos, false);
            return;
        }
        if (age < 3 && random.nextInt(12) == 0) world.setBlockState(pos, state.with(AGE, ++age), Block.NO_REDRAW);
        wait(world, pos);
        spread(world, pos, age, random);
    }

    private boolean goesOut(ServerWorld world, BlockPos pos, int age, Random random) {
        if (rained(world, pos) && random.nextFloat() < 0.2f + age * 0.15f) return true;
        if (age == 3 && random.nextBoolean()) return true;
        return age > 0 && !nearFuel(world, pos);
    }

    private void spread(ServerWorld world, BlockPos pos, int age, Random random) {
        for (BlockPos to : BlockPos.iterate(pos.add(-1, -1, -1), pos.add(1, 4, 1))) {
            if (!world.isAir(to) || rained(world, to)) continue;
            int lure = 0;
            for (Direction d : Direction.values()) {
                var fuel = FlammableBlockRegistry.getDefaultInstance().get(world.getBlockState(to.offset(d)).getBlock());
                if (fuel != null) lure = Math.max(lure, fuel.getBurnChance());
            }
            if (lure == 0) continue;
            int chance = (lure + 40 + world.getDifficulty().getId() * 7) / (age * 5 + 30);
            int climb = Math.max(1, to.getY() - pos.getY());
            if (random.nextInt(100 * climb) <= chance) world.setBlockState(to, shaped(world, to, age));
        }
    }

    @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
        if (world.isClient || !(entity instanceof LivingEntity living)) return;
        if (!frost) {
            if (entity instanceof Monster) entity.setOnFireFor(10);
        } else if (!living.hasStatusEffect(StatusEffects.SLOWNESS)) {
            if (world.random.nextDouble() < 0.35) entity.setOnFireFor(3);
            living.addStatusEffect(new StatusEffectInstance(StatusEffects.WEAKNESS, 200, 1));
            living.addStatusEffect(new StatusEffectInstance(StatusEffects.SLOWNESS, 200, 1));
        }
    }
}
