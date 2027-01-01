// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.Mth;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.Enchantments;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CocoaBlock;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.NetherWartBlock;
import net.minecraft.world.level.block.SweetBerryBushBlock;
import net.minecraft.world.level.block.TorchflowerCropBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.IntegerProperty;

/** Picks ripe plants in a square in front of it and replants them. */
final class Harvester extends Machine {
    private static final int STORE = 27, MAX_SIZE = 7, PERIOD = 150, COST = 50, FORTUNE = 5;
    private int size = MAX_SIZE;
    private boolean area;

    Harvester(BlockPos pos, BlockState state) {
        super(pos, state, STORE);
        timer = PERIOD;
    }

    private boolean full() { return stacks.stream().noneMatch(ItemStack::isEmpty); }

    @Override void tick(ServerLevel world) {
        if (!running() || full() || !pay(COST) || --timer > 0) return;
        timer = PERIOD;
        BlockPos center = worldPosition.relative(getBlockState().getValue(MachineBlock.Level.FACING), size + 1);
        if (area) {
            for (BlockPos target : BlockPos.betweenClosed(center.offset(-size, 0, -size), center.offset(size, 0, size))) {
                if (full()) return;
                collect(world, target.immutable());
            }
        } else if (!collect(world, center.offset(world.random.nextIntBetweenInclusive(-size, size), 0, world.random.nextIntBetweenInclusive(-size, size)))) {
            // Nothing ripe there. Look at another plant on the next tick.
            timer = 1;
        }
    }

    private boolean collect(ServerLevel world, BlockPos target) {
        if (!world.hasChunkAt(target)) return false;
        var drops = harvest(world, target);
        for (ItemStack stack : drops)
            if (!store(List.of(stack), 0, STORE)) Block.popResource(world, worldPosition.above(), stack);
        return !drops.isEmpty();
    }

    private static ItemStack hoe() {
        ItemStack tool = new ItemStack(Items.DIAMOND_HOE);
        tool.enchant(Enchantments.BLOCK_FORTUNE, FORTUNE);
        return tool;
    }

    private static List<ItemStack> drops(ServerLevel world, BlockPos pos, BlockState state) {
        return new ArrayList<>(Block.getDrops(state, world, pos, null, null, hoe()));
    }

    static List<ItemStack> harvest(ServerLevel world, BlockPos pos) {
        BlockState state = world.getBlockState(pos);
        Block block = state.getBlock();
        if (state.is(Blocks.MELON) || state.is(Blocks.PUMPKIN)) {
            world.removeBlock(pos, false);
            return List.of(new ItemStack(block));
        }
        if (state.is(Blocks.SUGAR_CANE) || state.is(Blocks.CACTUS)) {
            var result = new ArrayList<ItemStack>();
            // Top first, so that nothing breaks for want of support. The root stays.
            for (int i = 2; i > 0; i--) {
                if (!world.getBlockState(pos.above(i)).is(block)) continue;
                result.addAll(drops(world, pos.above(i), world.getBlockState(pos.above(i))));
                world.destroyBlock(pos.above(i), false);
            }
            return result;
        }
        boolean vanilla = block instanceof CropBlock && !(block instanceof TorchflowerCropBlock) || block instanceof NetherWartBlock
            || block instanceof CocoaBlock || block instanceof SweetBerryBushBlock;
        // Other plants use an age too, but in vanilla it does not always mean ripeness.
        if (!vanilla && BuiltInRegistries.BLOCK.getKey(block).getNamespace().equals("minecraft")) return List.of();
        for (var property : state.getProperties()) {
            if (!(property instanceof IntegerProperty age) || !age.getName().equals("age")) continue;
            int ripe = age.getPossibleValues().stream().mapToInt(Integer::intValue).max().orElse(0);
            if (ripe == 0 || state.getValue(age) < ripe) return List.of();
            var result = drops(world, pos, state);
            boolean bush = block instanceof SweetBerryBushBlock;
            world.setBlock(pos, state.setValue(age, bush ? 1 : 0), Block.UPDATE_CLIENTS);
            // One seed goes back into the ground. A crop that dropped nothing else keeps it.
            if (!bush && result.stream().mapToInt(ItemStack::getCount).sum() > 1) {
                var seed = block instanceof CropBlock crop ? crop.getCloneItemStack(world, pos, state).getItem() : block.asItem();
                for (ItemStack stack : result) {
                    if (!stack.is(seed)) continue;
                    stack.shrink(1);
                    break;
                }
                result.removeIf(ItemStack::isEmpty);
            }
            return result;
        }
        return List.of();
    }

    @Override int rows() { return 4; }
    @Override void layout(Panel panel) {
        for (int i = 0; i < STORE; i++) panel.slot(i % 9, i / 9, i);
        panel.redstone(0, 3);
        panel.button(1, 3, () -> Panel.label(area ? Items.HAY_BLOCK : Items.WHEAT, area ? "Harvests the whole field" : "Harvests plant by plant"), () -> area ^= true);
        panel.button(3, 3, () -> Panel.label(Items.RED_DYE, "Field " + width() + ", smaller"), () -> size = Math.max(0, size - 1));
        panel.button(4, 3, () -> Panel.label(Items.LIME_DYE, "Field " + width() + ", larger"), () -> size = Math.min(MAX_SIZE, size + 1));
        panel.energy(8, 3);
    }
    private String width() { return (2 * size + 1) + "×" + (2 * size + 1); }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        tag.putInt("Size", size);
        tag.putBoolean("Area", area);
    }
    @Override public void load(CompoundTag tag) {
        super.load(tag);
        if (tag.contains("Size")) size = Mth.clamp(tag.getInt("Size"), 0, MAX_SIZE);
        area = tag.getBoolean("Area");
    }
}
