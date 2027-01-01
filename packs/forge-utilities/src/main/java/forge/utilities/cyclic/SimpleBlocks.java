// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Block rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockSetType;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ButtonBlock;
import net.minecraft.block.ShapeContext;
import net.minecraft.block.TintedGlassBlock;
import net.minecraft.block.enums.BlockFace;
import net.minecraft.entity.Entity;
import net.minecraft.entity.Shearable;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;
import net.minecraft.world.WorldAccess;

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
            case "glass_strong" -> new TintedGlassBlock(AbstractBlock.Settings.copy(Blocks.TINTED_GLASS).strength(0.25f, 3600000));
            case "button_large" -> new Button(1.48, 14.52, 1.48, 14.52, 1.48, 1.48);
            case "doorbell_simple" -> new Doorbell();
            case "block_soundproofing" -> new Block(AbstractBlock.Settings.copy(Blocks.CLAY).strength(2));
            default -> null;
        };
    }

    static void register() { Scaffold.register(); }

    /** Each soundproofing block within six blocks of a sound divides what is left of it. */
    public static float muffle(World world, double x, double y, double z, float volume) {
        Block quiet = CyclicMachines.block("block_soundproofing");
        if (quiet == null) return volume;
        BlockPos at = BlockPos.ofFloored(x, y, z);
        long count = world.getStatesInBoxIfLoaded(Box.enclosing(at, at).contract(0.5).expand(6)).filter(state -> state.isOf(quiet)).count();
        return count == 0 ? volume : volume * 0.04f / count;
    }

    /** Shears whatever touches it. */
    private static final class Shears extends Block {
        private static final VoxelShape SHAPE = createCuboidShape(1, 0, 1, 15, 15, 15);
        Shears() { super(AbstractBlock.Settings.create().strength(2).nonOpaque().sounds(BlockSoundGroup.WOOL)); }
        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) { return SHAPE; }
        @Override public void onEntityCollision(BlockState state, World world, BlockPos pos, Entity entity) {
            if (!world.isClient && entity instanceof Shearable animal && animal.isShearable()) animal.sheared(SoundCategory.BLOCKS);
        }
    }

    private static class Button extends ButtonBlock {
        private final VoxelShape[] out, in;

        /** Takes the width, the length, and the height before and after a press. */
        Button(double x1, double x2, double y1, double y2, double high, double low) {
            super(BlockSetType.STONE, 20, AbstractBlock.Settings.copy(Blocks.STONE_BUTTON));
            out = shapes(x1, x2, y1, y2, high);
            in = shapes(x1, x2, y1, y2, low);
        }

        // By the direction that the button points in.
        private static VoxelShape[] shapes(double x1, double x2, double y1, double y2, double h) {
            return new VoxelShape[] {
                createCuboidShape(x1, 16 - h, y1, x2, 16, y2), createCuboidShape(x1, 0, y1, x2, h, y2),
                createCuboidShape(x1, y1, 16 - h, x2, y2, 16), createCuboidShape(x1, y1, 0, x2, y2, h),
                createCuboidShape(16 - h, y1, x1, 16, y2, x2), createCuboidShape(0, y1, x1, h, y2, x2)};
        }

        @Override public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
            BlockFace face = state.get(FACE);
            Direction points = face == BlockFace.FLOOR ? Direction.UP : face == BlockFace.CEILING ? Direction.DOWN : state.get(FACING);
            return (state.get(POWERED) ? in : out)[points.getId()];
        }

        // The server plays this to everyone, because the client does not know that the block is a button.
        @Override protected void playClickSound(PlayerEntity player, WorldAccess world, BlockPos pos, boolean pressed) {
            world.playSound(null, pos, pressed ? SoundEvents.BLOCK_STONE_BUTTON_CLICK_ON : SoundEvents.BLOCK_STONE_BUTTON_CLICK_OFF,
                SoundCategory.BLOCKS, 0.3f, pressed ? 0.6f : 0.5f);
        }
    }

    /** Rings and gives no signal. */
    private static final class Doorbell extends Button {
        Doorbell() { super(5, 11, 4.08, 11.92, 2, 1); }
        @Override protected void playClickSound(PlayerEntity player, WorldAccess world, BlockPos pos, boolean pressed) {
            if (pressed) world.playSound(null, pos, SoundEvents.BLOCK_BELL_USE, SoundCategory.BLOCKS, 0.5f, 1);
        }
        @Override public int getWeakRedstonePower(BlockState state, BlockView world, BlockPos pos, Direction side) { return 0; }
        @Override public int getStrongRedstonePower(BlockState state, BlockView world, BlockPos pos, Direction side) { return 0; }
        @Override public boolean emitsRedstonePower(BlockState state) { return false; }
    }

    private SimpleBlocks() {}
}
