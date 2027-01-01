// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.Shearable;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelAccessor;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.ButtonBlock;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.TintedGlassBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.AttachFace;
import net.minecraft.world.level.block.state.properties.BlockSetType;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/** Cyclic's blocks that hold nothing and need no power. */
public final class SimpleBlocks {
    static Block create(String id) {
        return switch (id) {
            case "block_fragile" -> new Scaffold(Scaffold.Kind.FRAGILE);
            case "block_fragile_auto" -> new Scaffold(Scaffold.Kind.RESPONSIVE);
            case "block_fragile_weak" -> new Scaffold(Scaffold.Kind.REPLACEABLE);
            case "spikes_iron" -> new Spikes(false);
            case "spikes_diamond" -> new Spikes(true);
            case "block_shears" -> new Shears();
            case "fire_dark" -> new StrangeFire(false);
            case "fire_frost" -> new StrangeFire(true);
            case "apple" -> new Sprouts.Apple();
            case "sprout" -> new Sprouts.Bean();
            // Lets sight through but no light. No explosion breaks it.
            case "glass_strong" -> new TintedGlassBlock(BlockBehaviour.Properties.ofFullCopy(Blocks.TINTED_GLASS).strength(0.25f, 3600000));
            case "button_large" -> new Button(1.48, 14.52, 1.48, 14.52, 1.48, 1.48);
            case "doorbell_simple" -> new Doorbell();
            case "block_soundproofing" -> new Block(BlockBehaviour.Properties.ofFullCopy(Blocks.CLAY).strength(2));
            default -> null;
        };
    }

    static void register() { Scaffold.register(); }

    /** Each soundproofing block within six blocks of a sound divides what is left of it. */
    public static float muffle(net.minecraft.server.level.ServerLevel world, double x, double y, double z, float volume) {
        Block quiet = CyclicMachines.block("block_soundproofing");
        if (quiet == null) return volume;
        BlockPos at = BlockPos.containing(x, y, z);
        // Entity loading can play sounds before its own chunk is ready. Never
        // request a chunk here, even when the surrounding region reports loaded.
        int count = 0;
        var manager = world.getChunkSource();
        if (!world.getServer().isSameThread()) return volume;
        int minY = Math.max(world.getMinBuildHeight(), at.getY() - 6);
        int maxY = Math.min(world.getMaxBuildHeight() - 1, at.getY() + 6);
        for (int cx = (at.getX() - 6) >> 4; cx <= (at.getX() + 6) >> 4; cx++) {
            for (int cz = (at.getZ() - 6) >> 4; cz <= (at.getZ() + 6) >> 4; cz++) {
                var chunk = manager.getChunkNow(cx, cz);
                if (chunk == null) continue;
                for (int sy = minY >> 4; sy <= maxY >> 4; sy++) {
                    var section = chunk.getSection(chunk.getSectionIndexFromSectionY(sy));
                    if (!section.maybeHas(state -> state.is(quiet))) continue;
                    for (BlockPos pos : BlockPos.betweenClosed(
                            Math.max(cx * 16, at.getX() - 6), Math.max(sy * 16, minY), Math.max(cz * 16, at.getZ() - 6),
                            Math.min(cx * 16 + 15, at.getX() + 6), Math.min(sy * 16 + 15, maxY), Math.min(cz * 16 + 15, at.getZ() + 6))) {
                        if (chunk.getBlockState(pos).is(quiet)) count++;
                    }
                }
            }
        }
        return count == 0 ? volume : volume * 0.04f / count;
    }

    /** Shears whatever touches it. */
    private static final class Shears extends Block {
        private static final VoxelShape SHAPE = box(1, 0, 1, 15, 15, 15);
        Shears() { super(BlockBehaviour.Properties.of().strength(2).noOcclusion().sound(SoundType.WOOL)); }
        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) { return SHAPE; }
        @Override public void entityInside(BlockState state, Level world, BlockPos pos, Entity entity) {
            if (!world.isClientSide && entity instanceof Shearable animal && animal.readyForShearing()) animal.shear(SoundSource.BLOCKS);
        }
    }

    private static class Button extends ButtonBlock {
        private final VoxelShape[] out, in;

        /** Takes the width, the length, and the height before and after a press. */
        Button(double x1, double x2, double y1, double y2, double high, double low) {
            super(BlockSetType.STONE, 20, BlockBehaviour.Properties.ofFullCopy(Blocks.STONE_BUTTON));
            out = shapes(x1, x2, y1, y2, high);
            in = shapes(x1, x2, y1, y2, low);
        }

        // By the direction that the button points in.
        private static VoxelShape[] shapes(double x1, double x2, double y1, double y2, double h) {
            return new VoxelShape[] {
                box(x1, 16 - h, y1, x2, 16, y2), box(x1, 0, y1, x2, h, y2),
                box(x1, y1, 16 - h, x2, y2, 16), box(x1, y1, 0, x2, y2, h),
                box(16 - h, y1, x1, 16, y2, x2), box(0, y1, x1, h, y2, x2)};
        }

        @Override public VoxelShape getShape(BlockState state, BlockGetter world, BlockPos pos, CollisionContext context) {
            AttachFace face = state.getValue(FACE);
            Direction points = face == AttachFace.FLOOR ? Direction.UP : face == AttachFace.CEILING ? Direction.DOWN : state.getValue(FACING);
            return (state.getValue(POWERED) ? in : out)[points.get3DDataValue()];
        }

        // The server plays this to everyone, because the client does not know that the block is a button.
        @Override protected void playSound(Player player, LevelAccessor world, BlockPos pos, boolean pressed) {
            world.playSound(null, pos, pressed ? SoundEvents.STONE_BUTTON_CLICK_ON : SoundEvents.STONE_BUTTON_CLICK_OFF,
                SoundSource.BLOCKS, 0.3f, pressed ? 0.6f : 0.5f);
        }
    }

    /** Rings and gives no signal. */
    private static final class Doorbell extends Button {
        Doorbell() { super(5, 11, 4.08, 11.92, 2, 1); }
        @Override protected void playSound(Player player, LevelAccessor world, BlockPos pos, boolean pressed) {
            if (pressed) world.playSound(null, pos, SoundEvents.BELL_BLOCK, SoundSource.BLOCKS, 0.5f, 1);
        }
        @Override public int getSignal(BlockState state, BlockGetter world, BlockPos pos, Direction side) { return 0; }
        @Override public int getDirectSignal(BlockState state, BlockGetter world, BlockPos pos, Direction side) { return 0; }
        @Override public boolean isSignalSource(BlockState state) { return false; }
    }

    private SimpleBlocks() {}
}
