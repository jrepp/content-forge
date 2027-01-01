// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.CocoaBlock;
import net.minecraft.block.CropBlock;
import net.minecraft.block.NetherWartBlock;
import net.minecraft.block.SweetBerryBushBlock;
import net.minecraft.block.TorchflowerBlock;
import net.minecraft.enchantment.Enchantments;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.state.property.IntProperty;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;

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

    @Override void tick(ServerWorld world) {
        if (!running() || full() || !pay(COST) || --timer > 0) return;
        timer = PERIOD;
        BlockPos center = pos.offset(getCachedState().get(MachineBlock.Level.FACING), size + 1);
        if (area) {
            for (BlockPos target : BlockPos.iterate(center.add(-size, 0, -size), center.add(size, 0, size))) {
                if (full()) return;
                collect(world, target.toImmutable());
            }
        } else if (!collect(world, center.add(world.random.nextBetween(-size, size), 0, world.random.nextBetween(-size, size)))) {
            // Nothing ripe there. Look at another plant on the next tick.
            timer = 1;
        }
    }

    private boolean collect(ServerWorld world, BlockPos target) {
        if (!world.isChunkLoaded(target)) return false;
        var drops = harvest(world, target);
        for (ItemStack stack : drops)
            if (!store(List.of(stack), 0, STORE)) Block.dropStack(world, pos.up(), stack);
        return !drops.isEmpty();
    }

    private static ItemStack hoe() {
        ItemStack tool = new ItemStack(Items.DIAMOND_HOE);
        tool.addEnchantment(Enchantments.FORTUNE, FORTUNE);
        return tool;
    }

    private static List<ItemStack> drops(ServerWorld world, BlockPos pos, BlockState state) {
        return new ArrayList<>(Block.getDroppedStacks(state, world, pos, null, null, hoe()));
    }

    static List<ItemStack> harvest(ServerWorld world, BlockPos pos) {
        BlockState state = world.getBlockState(pos);
        Block block = state.getBlock();
        if (state.isOf(Blocks.MELON) || state.isOf(Blocks.PUMPKIN)) {
            world.removeBlock(pos, false);
            return List.of(new ItemStack(block));
        }
        if (state.isOf(Blocks.SUGAR_CANE) || state.isOf(Blocks.CACTUS)) {
            var result = new ArrayList<ItemStack>();
            // Top first, so that nothing breaks for want of support. The root stays.
            for (int i = 2; i > 0; i--) {
                if (!world.getBlockState(pos.up(i)).isOf(block)) continue;
                result.addAll(drops(world, pos.up(i), world.getBlockState(pos.up(i))));
                world.breakBlock(pos.up(i), false);
            }
            return result;
        }
        boolean vanilla = block instanceof CropBlock && !(block instanceof TorchflowerBlock) || block instanceof NetherWartBlock
            || block instanceof CocoaBlock || block instanceof SweetBerryBushBlock;
        // Other plants use an age too, but in vanilla it does not always mean ripeness.
        if (!vanilla && Registries.BLOCK.getId(block).getNamespace().equals("minecraft")) return List.of();
        for (var property : state.getProperties()) {
            if (!(property instanceof IntProperty age) || !age.getName().equals("age")) continue;
            int ripe = age.getValues().stream().mapToInt(Integer::intValue).max().orElse(0);
            if (ripe == 0 || state.get(age) < ripe) return List.of();
            var result = drops(world, pos, state);
            boolean bush = block instanceof SweetBerryBushBlock;
            world.setBlockState(pos, state.with(age, bush ? 1 : 0), Block.NOTIFY_LISTENERS);
            // One seed goes back into the ground. A crop that dropped nothing else keeps it.
            if (!bush && result.stream().mapToInt(ItemStack::getCount).sum() > 1) {
                var seed = block instanceof CropBlock crop ? crop.getPickStack(world, pos, state).getItem() : block.asItem();
                for (ItemStack stack : result) {
                    if (!stack.isOf(seed)) continue;
                    stack.decrement(1);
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

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        tag.putInt("Size", size);
        tag.putBoolean("Area", area);
    }
    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        if (tag.contains("Size")) size = MathHelper.clamp(tag.getInt("Size"), 0, MAX_SIZE);
        area = tag.getBoolean("Area");
    }
}
