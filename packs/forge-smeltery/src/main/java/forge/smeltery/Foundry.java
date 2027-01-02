// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.smeltery;

import java.util.Map;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.util.Mth;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.ItemUtils;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.material.PushReaction;
import net.minecraft.world.phys.BlockHitResult;

/** The foundry_kiln template, expressed relative to its controller's front face. */
final class Foundry extends BlockEntity {
    private static BlockEntityType<Foundry> type;
    private static Block brick, drain, table, basin;
    private static Item cast;
    private static final int INGOT = 144;
    private int lava, molten;
    private String metal = "";

    static final Map<String, Block> NOTED = new java.util.LinkedHashMap<>();

    /** Blocks note themselves so the type and pour checks can resolve after registration. */
    static void note(String key, Block block) { NOTED.put(key, block); }

    static BlockEntityType<Foundry> createType(java.util.function.Function<ResourceLocation, Block> lookup) {
        brick = lookup.apply(new ResourceLocation("forge_smeltery", "seared_bricks"));
        drain = lookup.apply(new ResourceLocation("forge_smeltery", "seared_drain"));
        table = lookup.apply(new ResourceLocation("forge_smeltery", "casting_table"));
        basin = lookup.apply(new ResourceLocation("forge_smeltery", "casting_basin"));
        cast = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_smeltery:gold_ingot_cast")).orElseThrow();
        return BlockEntityType.Builder.of(Foundry::new, lookup.apply(new ResourceLocation("forge_smeltery", "smeltery_controller")),
            lookup.apply(new ResourceLocation("forge_smeltery", "seared_fuel_tank"))).build(null);
    }

    private Foundry(BlockPos pos, BlockState state) { super(type, pos, state); }

    @Override public void saveAdditional(CompoundTag tag) {
        super.saveAdditional(tag);
        if (getBlockState().getBlock() instanceof FuelTank) tag.putInt("Lava", lava);
        else {
            tag.putString("Metal", metal);
            tag.putInt("Molten", molten);
        }
    }

    @Override public void load(CompoundTag tag) {
        super.load(tag);
        lava = Mth.clamp(tag.getInt("Lava"), 0, 4000);
        metal = tag.getString("Metal");
        molten = Mth.clamp(tag.getInt("Molten") / INGOT, 0, 36) * INGOT;
        if (!metal.equals("iron") && !metal.equals("copper")) molten = 0;
        if (molten == 0) metal = "";
    }

    private boolean exchangeBucket(Player player, InteractionHand hand) {
        ItemStack held = player.getItemInHand(hand);
        if (held.is(Items.LAVA_BUCKET) && lava <= 3000) {
            lava += 1000;
            player.setItemInHand(hand, ItemUtils.createFilledResult(held, player, new ItemStack(Items.BUCKET)));
        } else if (held.is(Items.BUCKET) && lava >= 1000) {
            lava -= 1000;
            player.setItemInHand(hand, ItemUtils.createFilledResult(held, player, new ItemStack(Items.LAVA_BUCKET)));
        } else return false;
        setChanged();
        return true;
    }

    static final class FuelTank extends Block implements EntityBlock {
        FuelTank(Properties settings) { super(settings.pushReaction(PushReaction.BLOCK)); }
        @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) { return new Foundry(pos, state); }

        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
            if (!world.isClientSide && world.getBlockEntity(pos) instanceof Foundry tank) {
                tank.exchangeBucket(player, hand);
                player.displayClientMessage(Component.literal("Lava • " + tank.lava + " / 4000 mB"), true);
            }
            return InteractionResult.sidedSuccess(world.isClientSide);
        }
    }

    static final class Controller extends SmelteryInit.MachineFacingBlock implements EntityBlock {
        Controller() { super(true, false); }
        @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) { return new Foundry(pos, state); }

        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
            if (!world.isClientSide && world.getBlockEntity(pos) instanceof Foundry kiln)
                player.displayClientMessage(Component.literal(kiln.smelt(world, state.getValue(FACING), player, hand)), true);
            return InteractionResult.sidedSuccess(world.isClientSide);
        }
    }

    static final class Faucet extends SmelteryInit.MachineFacingBlock {
        Faucet() { super(false, false); }

        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
            if (!world.isClientSide) {
                Direction front = state.getValue(FACING);
                BlockPos base = pos.relative(front.getOpposite()).below();
                for (Direction side : new Direction[]{front.getClockWise(), front.getCounterClockWise()}) {
                    BlockPos target = base.relative(side);
                    if (!world.hasChunkAt(target)) continue;
                    BlockState controller = world.getBlockState(target);
                    if (controller.getBlock() instanceof Controller && controller.getValue(FACING) == front
                            && world.getBlockEntity(target) instanceof Foundry kiln && kiln.formed(world, front)) {
                        player.displayClientMessage(Component.literal(kiln.pour(world.getBlockState(pos.below()), player, hand)), true);
                        return InteractionResult.SUCCESS;
                    }
                }
                player.displayClientMessage(Component.literal("Check the drain, controller and seared shell"), true);
            }
            return InteractionResult.sidedSuccess(world.isClientSide);
        }
    }

    private boolean formed(Level world, Direction front) {
        Direction side = front.getClockWise();
        for (int depth = 0; depth < 5; depth++) {
            for (int x = -2; x <= 2; x++) {
                BlockPos base = worldPosition.relative(front.getOpposite(), depth).relative(side, x);
                if (!world.hasChunkAt(base) || !world.getBlockState(base.below()).is(brick)) return false;
                for (int y = 0; y < 3; y++) {
                    BlockState state = world.getBlockState(base.above(y));
                    if (depth == 0 && y == 0 && x == 0) continue;
                    if (depth == 0 && Math.abs(x) == 1 && y < 2) {
                        if (y == 0 && !(state.getBlock() instanceof FuelTank)) return false;
                        if (y == 1 && (!state.is(drain) || state.getValue(BlockStateProperties.HORIZONTAL_FACING) != front)) return false;
                    } else if (depth == 0 || depth == 4 || Math.abs(x) == 2) {
                        if (!state.is(brick)) return false;
                    } else if (!state.isAir()) return false;
                }
            }
        }
        return true;
    }

    private String smelt(Level world, Direction front, Player player, InteractionHand hand) {
        if (!formed(world, front)) return "Incomplete foundry • Check 5×5 base, walls, drains and hollow center";
        ItemStack input = player.getItemInHand(hand);
        // The casting stations cover the tank faces in the authored foundry.
        if (input.is(Items.LAVA_BUCKET) || input.is(Items.BUCKET)) {
            for (Direction side : new Direction[]{front.getClockWise(), front.getCounterClockWise()}) {
                if (world.getBlockEntity(worldPosition.relative(side)) instanceof Foundry tank && tank.exchangeBucket(player, hand))
                    return "Side tank • " + tank.lava + " / 4000 mB lava";
            }
            return "No space or no full bucket of lava available";
        }
        if (input.isEmpty()) return molten == 0 ? "Foundry ready • Add raw iron or copper" : metal + " • " + molten + " mB";
        String kind = input.is(Items.RAW_IRON) ? "iron" : input.is(Items.RAW_COPPER) ? "copper" : "";
        if (kind.isEmpty()) return "Use raw iron or raw copper";
        if (molten > 0 && !metal.equals(kind)) return "Drain the current metal first";
        if (molten + 2 * INGOT > 36 * INGOT) return "Foundry full";
        for (Direction side : new Direction[]{front.getClockWise(), front.getCounterClockWise()}) {
            if (!(world.getBlockEntity(worldPosition.relative(side)) instanceof Foundry tank) || tank.lava < 100) continue;
            tank.lava -= 100;
            tank.setChanged();
            if (!player.isCreative()) input.shrink(1);
            metal = kind;
            molten += 2 * INGOT;
            setChanged();
            return metal + " • " + molten + " mB";
        }
        return "Fill a side tank with lava";
    }

    private String pour(BlockState below, Player player, InteractionHand hand) {
        boolean block = below.is(basin);
        if (!block && !below.is(table)) return "Place a casting table or basin underneath";
        ItemStack tool = player.getItemInHand(hand);
        if (block ? !tool.isEmpty() : !tool.is(cast)) return block ? "Use an empty hand" : "Hold a gold ingot cast";
        int cost = (block ? 9 : 1) * INGOT;
        if (molten < cost) return "Need " + cost + " mB to pour";
        boolean iron = metal.equals("iron");
        Item output = block ? (iron ? Items.IRON_BLOCK : Items.COPPER_BLOCK) : (iron ? Items.IRON_INGOT : Items.COPPER_INGOT);
        molten -= cost;
        if (molten == 0) metal = "";
        setChanged();
        player.getInventory().placeItemBackInInventory(new ItemStack(output));
        return "Cast • " + molten + " mB remaining";
    }
}
