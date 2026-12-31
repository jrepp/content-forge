// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.smeltery;

import java.util.Map;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.Block;
import net.minecraft.block.BlockEntityProvider;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.block.piston.PistonBehavior;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.*;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.state.property.Properties;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.world.World;

/** The foundry_kiln template, expressed relative to its controller's front face. */
final class Foundry extends BlockEntity {
    private static BlockEntityType<Foundry> type;
    private static Block brick, drain, table, basin;
    private static Item cast;
    private static final int INGOT = 144;
    private int lava, molten;
    private String metal = "";

    static void register(Map<String, Block> blocks) {
        brick = blocks.get("seared_bricks");
        drain = blocks.get("seared_drain");
        table = blocks.get("casting_table");
        basin = blocks.get("casting_basin");
        cast = Registries.ITEM.getOrEmpty(new Identifier("forge_smeltery:gold_ingot_cast")).orElseThrow();
        type = Registry.register(Registries.BLOCK_ENTITY_TYPE, new Identifier("forge_smeltery:foundry"),
            FabricBlockEntityTypeBuilder.create(Foundry::new, blocks.get("smeltery_controller"), blocks.get("seared_fuel_tank")).build());
    }

    private Foundry(BlockPos pos, BlockState state) { super(type, pos, state); }

    @Override public void writeNbt(NbtCompound tag) {
        super.writeNbt(tag);
        if (getCachedState().getBlock() instanceof FuelTank) tag.putInt("Lava", lava);
        else {
            tag.putString("Metal", metal);
            tag.putInt("Molten", molten);
        }
    }

    @Override public void readNbt(NbtCompound tag) {
        super.readNbt(tag);
        lava = MathHelper.clamp(tag.getInt("Lava"), 0, 4000);
        metal = tag.getString("Metal");
        molten = MathHelper.clamp(tag.getInt("Molten") / INGOT, 0, 36) * INGOT;
        if (!metal.equals("iron") && !metal.equals("copper")) molten = 0;
        if (molten == 0) metal = "";
    }

    private boolean exchangeBucket(PlayerEntity player, Hand hand) {
        ItemStack held = player.getStackInHand(hand);
        if (held.isOf(Items.LAVA_BUCKET) && lava <= 3000) {
            lava += 1000;
            player.setStackInHand(hand, ItemUsage.exchangeStack(held, player, new ItemStack(Items.BUCKET)));
        } else if (held.isOf(Items.BUCKET) && lava >= 1000) {
            lava -= 1000;
            player.setStackInHand(hand, ItemUsage.exchangeStack(held, player, new ItemStack(Items.LAVA_BUCKET)));
        } else return false;
        markDirty();
        return true;
    }

    static final class FuelTank extends Block implements BlockEntityProvider {
        FuelTank(Settings settings) { super(settings.pistonBehavior(PistonBehavior.BLOCK)); }
        @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) { return new Foundry(pos, state); }

        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
            if (!world.isClient && world.getBlockEntity(pos) instanceof Foundry tank) {
                tank.exchangeBucket(player, hand);
                player.sendMessage(Text.literal("Lava • " + tank.lava + " / 4000 mB"), true);
            }
            return ActionResult.success(world.isClient);
        }
    }

    static final class Controller extends ForgeSmelteryMod.MachineFacingBlock implements BlockEntityProvider {
        Controller() { super(true, false); }
        @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) { return new Foundry(pos, state); }

        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
            if (!world.isClient && world.getBlockEntity(pos) instanceof Foundry kiln)
                player.sendMessage(Text.literal(kiln.smelt(world, state.get(FACING), player, hand)), true);
            return ActionResult.success(world.isClient);
        }
    }

    static final class Faucet extends ForgeSmelteryMod.MachineFacingBlock {
        Faucet() { super(false, false); }

        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
            if (!world.isClient) {
                Direction front = state.get(FACING);
                BlockPos base = pos.offset(front.getOpposite()).down();
                for (Direction side : new Direction[]{front.rotateYClockwise(), front.rotateYCounterclockwise()}) {
                    BlockPos target = base.offset(side);
                    if (!world.isChunkLoaded(target)) continue;
                    BlockState controller = world.getBlockState(target);
                    if (controller.getBlock() instanceof Controller && controller.get(FACING) == front
                            && world.getBlockEntity(target) instanceof Foundry kiln && kiln.formed(world, front)) {
                        player.sendMessage(Text.literal(kiln.pour(world.getBlockState(pos.down()), player, hand)), true);
                        return ActionResult.SUCCESS;
                    }
                }
                player.sendMessage(Text.literal("Check the drain, controller and seared shell"), true);
            }
            return ActionResult.success(world.isClient);
        }
    }

    private boolean formed(World world, Direction front) {
        Direction side = front.rotateYClockwise();
        for (int depth = 0; depth < 5; depth++) {
            for (int x = -2; x <= 2; x++) {
                BlockPos base = pos.offset(front.getOpposite(), depth).offset(side, x);
                if (!world.isChunkLoaded(base) || !world.getBlockState(base.down()).isOf(brick)) return false;
                for (int y = 0; y < 3; y++) {
                    BlockState state = world.getBlockState(base.up(y));
                    if (depth == 0 && y == 0 && x == 0) continue;
                    if (depth == 0 && Math.abs(x) == 1 && y < 2) {
                        if (y == 0 && !(state.getBlock() instanceof FuelTank)) return false;
                        if (y == 1 && (!state.isOf(drain) || state.get(Properties.HORIZONTAL_FACING) != front)) return false;
                    } else if (depth == 0 || depth == 4 || Math.abs(x) == 2) {
                        if (!state.isOf(brick)) return false;
                    } else if (!state.isAir()) return false;
                }
            }
        }
        return true;
    }

    private String smelt(World world, Direction front, PlayerEntity player, Hand hand) {
        if (!formed(world, front)) return "Incomplete foundry • Check 5×5 base, walls, drains and hollow center";
        ItemStack input = player.getStackInHand(hand);
        // The casting stations cover the tank faces in the authored foundry.
        if (input.isOf(Items.LAVA_BUCKET) || input.isOf(Items.BUCKET)) {
            for (Direction side : new Direction[]{front.rotateYClockwise(), front.rotateYCounterclockwise()}) {
                if (world.getBlockEntity(pos.offset(side)) instanceof Foundry tank && tank.exchangeBucket(player, hand))
                    return "Side tank • " + tank.lava + " / 4000 mB lava";
            }
            return "No space or no full bucket of lava available";
        }
        if (input.isEmpty()) return molten == 0 ? "Foundry ready • Add raw iron or copper" : metal + " • " + molten + " mB";
        String kind = input.isOf(Items.RAW_IRON) ? "iron" : input.isOf(Items.RAW_COPPER) ? "copper" : "";
        if (kind.isEmpty()) return "Use raw iron or raw copper";
        if (molten > 0 && !metal.equals(kind)) return "Drain the current metal first";
        if (molten + 2 * INGOT > 36 * INGOT) return "Foundry full";
        for (Direction side : new Direction[]{front.rotateYClockwise(), front.rotateYCounterclockwise()}) {
            if (!(world.getBlockEntity(pos.offset(side)) instanceof Foundry tank) || tank.lava < 100) continue;
            tank.lava -= 100;
            tank.markDirty();
            if (!player.isCreative()) input.decrement(1);
            metal = kind;
            molten += 2 * INGOT;
            markDirty();
            return metal + " • " + molten + " mB";
        }
        return "Fill a side tank with lava";
    }

    private String pour(BlockState below, PlayerEntity player, Hand hand) {
        boolean block = below.isOf(basin);
        if (!block && !below.isOf(table)) return "Place a casting table or basin underneath";
        ItemStack tool = player.getStackInHand(hand);
        if (block ? !tool.isEmpty() : !tool.isOf(cast)) return block ? "Use an empty hand" : "Hold a gold ingot cast";
        int cost = (block ? 9 : 1) * INGOT;
        if (molten < cost) return "Need " + cost + " mB to pour";
        boolean iron = metal.equals("iron");
        Item output = block ? (iron ? Items.IRON_BLOCK : Items.COPPER_BLOCK) : (iron ? Items.IRON_INGOT : Items.COPPER_INGOT);
        molten -= cost;
        if (molten == 0) metal = "";
        markDirty();
        player.getInventory().offerOrDrop(new ItemStack(output));
        return "Cast • " + molten + " mB remaining";
    }
}
