// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.BiPredicate;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.CropBlock;
import net.minecraft.block.entity.HopperBlockEntity;
import net.minecraft.enchantment.EnchantmentLevelEntry;
import net.minecraft.enchantment.Enchantments;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.EnchantedBookItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtHelper;
import net.minecraft.registry.Registries;
import net.minecraft.screen.ScreenHandler;
import net.minecraft.screen.slot.SlotActionType;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

public final class MachineTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);
    /** Stands in for a flux cell: a block of coal next to the machine always has a charge. */
    private static final BiPredicate<World, BlockPos> GRID = (world, pos) -> {
        for (Direction side : Direction.values()) if (world.getBlockState(pos.offset(side)).isOf(Blocks.COAL_BLOCK)) return true;
        return false;
    };
    static { FabricLoader.getInstance().getObjectShare().put("forge_machinery:draw_power", GRID); }

    private static Block block(String id) { return Registries.BLOCK.getOrEmpty(new Identifier("forge_utilities", id)).orElseThrow(); }

    private static Machine place(TestContext test, BlockPos pos, String id, Direction facing) {
        BlockState state = block(id).getDefaultState();
        if (state.contains(MachineBlock.Level.FACING)) state = state.with(MachineBlock.Level.FACING, facing);
        if (state.contains(MachineBlock.Omni.FACING)) state = state.with(MachineBlock.Omni.FACING, facing);
        test.setBlockState(pos, state);
        return (Machine) test.getBlockEntity(pos);
    }
    private static Machine place(TestContext test, String id) { return place(test, AT, id, Direction.EAST); }
    private static void power(TestContext test) { test.setBlockState(AT.down(), Blocks.COAL_BLOCK); }
    private static void set(Machine machine, String key, int value) {
        NbtCompound tag = machine.createNbt();
        tag.putInt(key, value);
        machine.readNbt(tag);
    }
    private static int count(Machine machine, Item item) { return machine.count(item); }
    private static PlayerEntity player(TestContext test, ItemStack held) {
        PlayerEntity player = test.createMockCreativePlayer();
        player.getAbilities().creativeMode = false;
        player.setStackInHand(Hand.MAIN_HAND, held);
        return player;
    }
    private static void click(TestContext test, Machine machine, PlayerEntity player, Direction side, double x, double y, double z) {
        BlockPos pos = machine.getPos();
        machine.use(player, Hand.MAIN_HAND, new BlockHitResult(new Vec3d(pos.getX() + x, pos.getY() + y, pos.getZ() + z), side, pos, false));
    }
    private static Panel panel(TestContext test, Machine machine, PlayerEntity player) { return new Panel(1, player.getInventory(), machine); }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void fanPushesOnlyWithRedstoneAndStopsAtWalls(TestContext test) {
        BlockPos at = new BlockPos(1, 2, 3);
        place(test, at, "fan", Direction.EAST);
        var idle = test.spawnItem(Items.STICK, 2.5f, 2.2f, 3.5f);
        // The arena has no floor.
        idle.setNoGravity(true);
        test.waitAndRun(5, () -> {
            test.assertTrue(Math.abs(idle.getVelocity().x) < 0.01, "An unpowered fan must rest");
            test.setBlockState(new BlockPos(5, 2, 3), Blocks.STONE);
            var behind = test.spawnItem(Items.STICK, 6.5f, 2.2f, 3.5f);
            behind.setNoGravity(true);
            test.setBlockState(at.down(), Blocks.REDSTONE_BLOCK);
            test.waitAndRun(3, () -> {
                test.assertTrue(idle.getVelocity().x > 0.1, "A powered fan must push");
                test.assertTrue(Math.abs(behind.getVelocity().x) < 0.01, "A wall must stop the wind");
                test.expectBlockProperty(at, MachineBlock.Lit.LIT, true);
                test.complete();
            });
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE, tickLimit = 200)
    public void harvesterPicksRipeCropsAndReplants(TestContext test) {
        BlockPos at = new BlockPos(1, 2, 3), ripe = new BlockPos(3, 2, 3), young = new BlockPos(3, 2, 4);
        for (BlockPos crop : new BlockPos[] {ripe, young}) test.setBlockState(crop.down(), Blocks.FARMLAND);
        test.setBlockState(ripe, Blocks.WHEAT.getDefaultState().with(CropBlock.AGE, 7));
        test.setBlockState(young, Blocks.WHEAT.getDefaultState().with(CropBlock.AGE, 3));
        var machine = place(test, at, "harvester", Direction.EAST);
        test.setBlockState(at.down(), Blocks.COAL_BLOCK);
        set(machine, "Size", 1);
        set(machine, "Area", 1);
        test.waitAndRun(155, () -> {
            test.assertTrue(count(machine, Items.WHEAT) == 1, "Expected one wheat");
            test.checkBlockState(ripe, state -> state.isOf(Blocks.WHEAT) && state.get(CropBlock.AGE) == 0, () -> "Expected a replanted crop");
            test.checkBlockState(young, state -> state.get(CropBlock.AGE) < 7 && state.get(CropBlock.AGE) >= 3, () -> "A young crop must stay");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void harvesterLeavesRootsAndNeedsPower(TestContext test) {
        BlockPos cane = new BlockPos(3, 2, 3);
        test.setBlockState(cane.down(), Blocks.DIRT);
        test.setBlockState(cane.down().east(), Blocks.WATER);
        for (int i = 0; i < 3; i++) test.setBlockState(cane.up(i), Blocks.SUGAR_CANE);
        var machine = place(test, new BlockPos(1, 2, 3), "harvester", Direction.EAST);
        set(machine, "Timer", 1);
        test.waitAndRun(5, () -> {
            test.assertTrue(machine.isEmpty(), "Without power it must not harvest");
            var drops = Harvester.harvest(test.getWorld(), test.getAbsolutePos(cane));
            test.assertTrue(drops.stream().mapToInt(ItemStack::getCount).sum() == 2, "Expected two canes");
            test.expectBlock(Blocks.SUGAR_CANE, cane);
            test.expectBlock(Blocks.AIR, cane.up());
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void crafterUsesInputsKeepsPatternAndReturnsBuckets(TestContext test) {
        power(test);
        var machine = place(test, "auto_crafter");
        Item[] cake = {Items.MILK_BUCKET, Items.MILK_BUCKET, Items.MILK_BUCKET, Items.SUGAR, Items.EGG, Items.SUGAR, Items.WHEAT, Items.WHEAT, Items.WHEAT};
        for (int i = 0; i < 9; i++) machine.setStack(10 + i, new ItemStack(cake[i]));
        for (int i = 0; i < 3; i++) machine.setStack(i, new ItemStack(Items.MILK_BUCKET));
        machine.setStack(3, new ItemStack(Items.SUGAR, 5));
        machine.setStack(4, new ItemStack(Items.EGG, 2));
        machine.setStack(5, new ItemStack(Items.WHEAT, 64));
        test.waitAndRun(45, () -> {
            test.assertTrue(count(machine, Items.CAKE) == 1, "Expected one cake");
            test.assertTrue(count(machine, Items.BUCKET) == 3, "Expected the buckets back");
            test.assertTrue(machine.getStack(3).getCount() == 3 && machine.getStack(5).getCount() == 61, "Wrong inputs taken");
            for (int i = 0; i < 9; i++) test.assertTrue(machine.getStack(10 + i).isOf(cake[i]), "The pattern must stay");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void crafterStopsWhenItsOutputIsFull(TestContext test) {
        power(test);
        var machine = place(test, "auto_crafter");
        machine.setStack(10, new ItemStack(Items.OAK_LOG));
        machine.setStack(0, new ItemStack(Items.OAK_LOG, 8));
        for (int i = 19; i < 29; i++) machine.setStack(i, new ItemStack(Items.STICK, 64));
        test.waitAndRun(45, () -> {
            test.assertTrue(machine.getStack(0).getCount() == 8, "Nothing may be used up");
            test.assertTrue(!machine.canInsert(10, new ItemStack(Items.STONE), Direction.UP), "Pipes must not change the pattern");
            test.assertTrue(!machine.canExtract(0, machine.getStack(0), Direction.DOWN), "Pipes must not take inputs");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void tanksDrainDownAndKeepTheirContents(TestContext test) {
        var top = place(test, AT.up(), "fluid_storage_tank", Direction.UP);
        var bottom = place(test, "fluid_storage_tank");
        top.vat.add("biomass", 1200);
        test.waitAndRun(5, () -> {
            test.assertTrue(top.vat.volume == 0 && bottom.vat.volume == 1200, "Expected the fluid below");
            test.expectBlockProperty(AT, MachineBlock.Glass.CONTENTS, Vat.Look.BIOMASS);
            test.expectBlockProperty(AT, MachineBlock.Glass.ABOVE, true);
            var drop = Block.getDroppedStacks(test.getBlockState(AT), test.getWorld(), test.getAbsolutePos(AT), bottom);
            test.assertTrue(drop.size() == 1 && drop.get(0).getSubNbt("BlockEntityTag").getInt("Volume") == 1200, "A mined tank keeps its fluid");
            var empty = Block.getDroppedStacks(test.getBlockState(AT.up()), test.getWorld(), test.getAbsolutePos(AT.up()), top);
            test.assertTrue(!empty.get(0).hasNbt(), "An empty tank must stack");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void bucketsFillAndEmptyTanks(TestContext test) {
        var tank = place(test, "fluid_storage_tank");
        for (Item bucket : new Item[] {Items.WATER_BUCKET, Items.LAVA_BUCKET, Items.MILK_BUCKET}) {
            var player = player(test, new ItemStack(bucket));
            click(test, tank, player, Direction.UP, .5, 1, .5);
            test.assertTrue(tank.vat.volume == 1000 && player.getMainHandStack().isOf(Items.BUCKET), "Expected a bucket of " + bucket);
            click(test, tank, player, Direction.UP, .5, 1, .5);
            test.assertTrue(tank.vat.volume == 0 && player.getMainHandStack().isOf(bucket), "Expected it back: " + bucket);
        }
        tank.vat.add("water", 1000);
        var player = player(test, new ItemStack(Items.LAVA_BUCKET));
        click(test, tank, player, Direction.UP, .5, 1, .5);
        test.assertTrue(tank.vat.volume == 1000 && player.getMainHandStack().isOf(Items.LAVA_BUCKET), "Fluids must not mix");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void trashDestroysAndCanBeSwitchedOff(TestContext test) {
        var trash = place(test, "trash_void");
        trash.setStack(0, new ItemStack(Items.DIRT, 64));
        trash.vat.add("water", 1000);
        test.waitAndRun(3, () -> {
            test.assertTrue(trash.isEmpty() && trash.vat.volume == 0, "Expected everything gone");
            var player = player(test, ItemStack.EMPTY);
            var panel = panel(test, trash, player);
            panel.onSlotClick(10, 0, SlotActionType.PICKUP, player);
            test.assertTrue(!trash.accepts(0, new ItemStack(Items.DIRT)), "Expected items to be refused");
            trash.setStack(0, new ItemStack(Items.DIRT));
            test.waitAndRun(3, () -> {
                test.assertTrue(!trash.isEmpty(), "Expected the item to stay");
                test.complete();
            });
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void shelfStoresAndReturnsBooksPerQuarter(TestContext test) {
        var shelf = (Bookshelf) place(test, "ender_bookshelf");
        ItemStack book = EnchantedBookItem.forEnchantment(new EnchantmentLevelEntry(Enchantments.SHARPNESS, 3));
        // The top left quarter of a front that faces east lies to the south.
        var player = player(test, book.copy());
        click(test, shelf, player, Direction.EAST, 1, .8, .8);
        test.assertTrue(player.getMainHandStack().isOf(Items.BOOK), "Expected a plain book");
        test.assertTrue(shelf.createNbt().getCompound("TL").getInt("eCount") == 1, "Expected the top left quarter");
        click(test, shelf, player, Direction.NORTH, .5, .8, 0);
        test.assertTrue(player.getMainHandStack().isOf(Items.BOOK), "The sides must not react");
        click(test, shelf, player, Direction.EAST, 1, .8, .8);
        test.assertTrue(player.getInventory().contains(book), "Expected the enchantment back");
        test.assertTrue(!shelf.createNbt().contains("TL"), "Expected an empty quarter");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void shelfKeepsEnchantmentsOfAbsentMods(TestContext test) {
        var shelf = place(test, "ender_bookshelf");
        var stored = new NbtCompound();
        stored.putString("ench", "cofhcore:vorpal");
        stored.putInt("level", 3);
        stored.putInt("eCount", 7);
        var tag = new NbtCompound();
        tag.put("BR", stored);
        shelf.readNbt(tag);
        var player = player(test, new ItemStack(Items.BOOK));
        click(test, shelf, player, Direction.EAST, 1, .2, .2);
        test.assertTrue(player.getMainHandStack().isOf(Items.BOOK), "An unknown enchantment stays put");
        test.assertTrue(NbtHelper.matches(tag, shelf.createNbt(), true), "Nothing may be lost");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE, tickLimit = 200)
    public void libraryFilesEveryEnchantmentOfABook(TestContext test) {
        var library = place(test, "ender_library");
        var shelf = place(test, AT.east(2), "ender_bookshelf", Direction.NORTH);
        ItemStack book = EnchantedBookItem.forEnchantment(new EnchantmentLevelEntry(Enchantments.SHARPNESS, 3));
        EnchantedBookItem.addEnchantment(book, new EnchantmentLevelEntry(Enchantments.MENDING, 1));
        library.setStack(0, book);
        test.waitAndRun(65, () -> {
            test.assertTrue(library.getStack(0).isEmpty() && library.getStack(1).isOf(Items.BOOK), "Expected a plain book out");
            var tag = shelf.createNbt();
            test.assertTrue(tag.contains("TL") && tag.contains("TR") && !tag.contains("BL"), "Expected two quarters in use");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void anvilRepairsForEnergyAndHandsOn(TestContext test) {
        power(test);
        var anvil = place(test, "powered_diamond_anvil");
        ItemStack tool = new ItemStack(Items.IRON_PICKAXE);
        tool.setDamage(5);
        anvil.setStack(0, tool);
        test.waitAndRun(10, () -> {
            ItemStack done = anvil.getStack(1);
            test.assertTrue(done.isOf(Items.IRON_PICKAXE) && !done.isDamaged(), "Expected a repaired tool");
            test.assertTrue(anvil.energy < 100, "Must draw no more than it needs");
            test.setBlockState(AT.down(), Blocks.AIR);
            tool.setDamage(5);
            anvil.setStack(1, ItemStack.EMPTY);
            anvil.setStack(0, done);
            done.setDamage(5);
            anvil.energy = 0;
            test.waitAndRun(5, () -> {
                test.assertTrue(anvil.getStack(0).getDamage() == 5, "No repair without energy");
                test.complete();
            });
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void hydratorSoaksItemsAndUsesWater(TestContext test) {
        power(test);
        var machine = place(test, "hydrator");
        machine.vat.add("water", 60);
        machine.setStack(0, new ItemStack(Items.RED_CONCRETE_POWDER, 5));
        test.waitAndRun(60, () -> {
            test.assertTrue(count(machine, Items.RED_CONCRETE) == 2, "Water for two");
            test.assertTrue(machine.vat.volume == 10 && machine.getStack(0).getCount() == 3, "Wrong amounts used");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE, tickLimit = 200)
    public void melterNeedsHeat(TestContext test) {
        var machine = place(test, AT.up(), "melter", Direction.UP);
        var tank = place(test, "fluid_storage_tank");
        machine.setStack(0, new ItemStack(Items.CARROT, 1));
        test.waitAndRun(10, () -> {
            test.assertTrue(machine.timer == 160, "Cold machines must wait");
            for (Direction side : Direction.Type.HORIZONTAL) test.setBlockState(AT.up().offset(side), Blocks.LAVA);
            test.waitAndRun(30, () -> {
                test.assertTrue(tank.vat.medium.equals("biomass") && tank.vat.volume == 100, "Expected biomass below");
                test.assertTrue(machine.isEmpty(), "Expected the carrot gone");
                test.complete();
            });
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void placerFillsTheSpaceInFront(TestContext test) {
        var machine = place(test, "block_placer");
        machine.setStack(4, new ItemStack(Items.OAK_LOG, 3));
        test.waitAndRun(5, () -> {
            test.expectBlock(Blocks.OAK_LOG, AT.east());
            test.assertTrue(machine.getStack(4).getCount() == 2, "One block per space");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void diceSettles(TestContext test) {
        var dice = place(test, "dice");
        test.assertTrue(dice.comparator() == 12, "East is six");
        click(test, dice, player(test, ItemStack.EMPTY), Direction.UP, .5, 1, .5);
        test.assertTrue(dice.comparator() == 0, "No signal while rolling");
        test.waitAndRun(50, () -> {
            int signal = dice.comparator();
            test.assertTrue(signal >= 2 && signal <= 12 && signal % 2 == 0, "Unexpected signal " + signal);
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void imbuedArrowsCarryTheirEffect(TestContext test) {
        var station = place(test, "imbue_station");
        test.setBlockState(AT.down(), Blocks.REDSTONE_BLOCK);
        station.setStack(0, new ItemStack(Items.BOW));
        station.setStack(1, new ItemStack(Items.SPIDER_EYE, 2));
        test.waitAndRun(5, () -> {
            test.assertTrue(station.getStack(0).isEmpty() && station.getStack(1).getCount() == 1, "Expected the bow out");
            var bow = test.getWorld().getEntitiesByType(EntityType.ITEM, new net.minecraft.util.math.Box(test.getAbsolutePos(AT)).expand(3),
                item -> item.getStack().isOf(Items.BOW)).get(0).getStack();
            test.assertTrue(bow.getNbt().getInt("ImbueCharge") == 20, "Expected twenty arrows");
            var player = player(test, bow);
            var arrow = EntityType.ARROW.create(test.getWorld());
            arrow.setOwner(player);
            arrow.setPosition(Vec3d.ofCenter(test.getAbsolutePos(AT.up(3))));
            test.getWorld().spawnEntity(arrow);
            test.assertTrue(bow.getNbt().getInt("ImbueCharge") == 19, "Expected one charge used");
            var cow = test.spawnMob(EntityType.COW, 5, 2, 5);
            ImbueStation.strike(arrow, cow);
            test.assertTrue(cow.hasStatusEffect(StatusEffects.POISON), "Expected poison");
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void workbenchKeepsItsGrid(TestContext test) {
        var bench = place(test, "stone_workbench");
        bench.setStack(0, new ItemStack(Items.OAK_LOG, 2));
        var player = player(test, ItemStack.EMPTY);
        ScreenHandler grid = new Workbench.Grid(1, player.getInventory(), (Workbench) bench);
        test.assertTrue(grid.getSlot(0).getStack().isOf(Items.OAK_PLANKS), "Expected planks on offer");
        grid.onSlotClick(0, 0, SlotActionType.QUICK_MOVE, player);
        test.assertTrue(player.getInventory().count(Items.OAK_PLANKS) == 8, "Expected both logs crafted");
        test.assertTrue(bench.isEmpty(), "Expected the logs gone");
        bench.setStack(4, new ItemStack(Items.DIAMOND));
        grid.onClosed(player);
        test.assertTrue(bench.getStack(4).isOf(Items.DIAMOND), "Closing must leave the grid");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void buttonsNeverGiveItems(TestContext test) {
        for (String id : new String[] {"fan", "harvester", "auto_crafter", "trash_void", "powered_diamond_anvil", "melter", "hydrator", "block_placer"}) {
            var machine = place(test, id);
            var player = player(test, ItemStack.EMPTY);
            var panel = panel(test, machine, player);
            for (SlotActionType action : SlotActionType.values())
                for (int slot = 0; slot < machine.rows() * 9; slot++)
                    for (int key = 0; key < 3; key++) panel.onSlotClick(slot, key, action, player);
            test.assertTrue(player.getInventory().isEmpty() && panel.getCursorStack().isEmpty(), "Items leaked from " + id);
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void shiftClickRespectsSlots(TestContext test) {
        var crafter = place(test, "auto_crafter");
        var player = player(test, new ItemStack(Items.COBBLESTONE, 64));
        var panel = panel(test, crafter, player);
        panel.onSlotClick(panel.slots.size() - 9, 0, SlotActionType.QUICK_MOVE, player);
        test.assertTrue(crafter.getStack(0).getCount() == 64, "Expected it in the first input");
        test.assertTrue(player.getInventory().isEmpty(), "Expected nothing left behind");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void hoppersFeedMachinesAndContentsSpill(TestContext test) {
        var crafter = place(test, "auto_crafter");
        test.setBlockState(AT.up(), Blocks.HOPPER);
        ((HopperBlockEntity) test.getBlockEntity(AT.up())).setStack(0, new ItemStack(Items.OAK_LOG, 3));
        test.waitAndRun(40, () -> {
            test.assertTrue(crafter.getStack(0).getCount() == 3, "Expected the logs inside");
            test.setBlockState(AT, Blocks.AIR);
            test.expectItemsAt(Items.OAK_LOG, AT, 2, 3);
            test.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void everyMachineSurvivesASave(TestContext test) {
        for (Block block : Registries.BLOCK) {
            if (!(block instanceof MachineBlock)) continue;
            test.setBlockState(AT, block);
            var machine = (Machine) test.getBlockEntity(AT);
            if (machine.vat != null) machine.vat.add("water", 1000);
            if (machine.size() > 0) machine.setStack(0, new ItemStack(Items.APPLE, 7));
            machine.energy = 1234;
            var saved = machine.createNbt();
            var copy = ((MachineBlock) block).factory.apply(machine.getPos(), block.getDefaultState());
            copy.readNbt(saved);
            test.assertTrue(copy.createNbt().equals(saved), "Lost data: " + block);
        }
        test.complete();
    }
}
