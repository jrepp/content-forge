// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.function.BiPredicate;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtUtils;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.EnchantedBookItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.EnchantmentInstance;
import net.minecraft.world.item.enchantment.Enchantments;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.entity.HopperBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

public final class MachineTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);
    /** Stands in for a flux cell: a block of coal next to the machine always has a charge. */
    private static final BiPredicate<Level, BlockPos> GRID = (world, pos) -> {
        for (Direction side : Direction.values()) if (world.getBlockState(pos.relative(side)).is(Blocks.COAL_BLOCK)) return true;
        return false;
    };
    static { FabricLoader.getInstance().getObjectShare().put("forge_machinery:draw_power", GRID); }

    private static Block block(String id) { return BuiltInRegistries.BLOCK.getOptional(new ResourceLocation("forge_utilities", id)).orElseThrow(); }

    private static Machine place(GameTestHelper test, BlockPos pos, String id, Direction facing) {
        BlockState state = block(id).defaultBlockState();
        if (state.hasProperty(MachineBlock.Level.FACING)) state = state.setValue(MachineBlock.Level.FACING, facing);
        if (state.hasProperty(MachineBlock.Omni.FACING)) state = state.setValue(MachineBlock.Omni.FACING, facing);
        test.setBlock(pos, state);
        return (Machine) test.getBlockEntity(pos);
    }
    private static Machine place(GameTestHelper test, String id) { return place(test, AT, id, Direction.EAST); }
    private static void power(GameTestHelper test) { test.setBlock(AT.below(), Blocks.COAL_BLOCK); }
    private static void set(Machine machine, String key, int value) {
        CompoundTag tag = machine.saveWithoutMetadata();
        tag.putInt(key, value);
        machine.load(tag);
    }
    private static int count(Machine machine, Item item) { return machine.countItem(item); }
    private static Player player(GameTestHelper test, ItemStack held) {
        Player player = test.makeMockPlayer();
        player.getAbilities().instabuild = false;
        player.setItemInHand(InteractionHand.MAIN_HAND, held);
        return player;
    }
    private static void click(GameTestHelper test, Machine machine, Player player, Direction side, double x, double y, double z) {
        BlockPos pos = machine.getBlockPos();
        machine.use(player, InteractionHand.MAIN_HAND, new BlockHitResult(new Vec3(pos.getX() + x, pos.getY() + y, pos.getZ() + z), side, pos, false));
    }
    private static Panel panel(GameTestHelper test, Machine machine, Player player) { return new Panel(1, player.getInventory(), machine); }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 160)
    public void fireStarterCraftsAndIgnitesBothSpecialFires(GameTestHelper test) {
        var recipe = test.getLevel().getRecipeManager().byKey(new ResourceLocation("forge_utilities:fire_starter")).orElseThrow();
        test.assertTrue(recipe.value().getResultItem(test.getLevel().registryAccess()).is(block("fire_starter").asItem()),
            "The survival recipe must craft the Fire Starter");
        var dark = place(test, AT, "fire_starter", Direction.EAST);
        var frost = place(test, AT.south(2), "fire_starter", Direction.EAST);
        var user = player(test, ItemStack.EMPTY);
        var darkPanel = panel(test, dark, user);
        var frostPanel = panel(test, frost, user);
        darkPanel.clicked(2, 0, ClickType.PICKUP, user);
        darkPanel.clicked(5, 0, ClickType.PICKUP, user);
        frostPanel.clicked(2, 0, ClickType.PICKUP, user);
        frostPanel.clicked(2, 0, ClickType.PICKUP, user);
        frostPanel.clicked(3, 0, ClickType.PICKUP, user);
        frostPanel.clicked(0, 0, ClickType.PICKUP, user);
        var saved = frost.saveWithoutMetadata();
        frost.load(saved);
        test.assertTrue(frost.saveWithoutMetadata().equals(saved), "Fire settings must survive saving");
        var darkTarget = AT.east(2);
        var frostTarget = AT.south(2).east().above();
        test.setBlock(darkTarget.below(), Blocks.NETHERRACK);
        test.setBlock(frostTarget.below(), Blocks.NETHERRACK);
        test.setBlock(AT.south(2).below(), Blocks.COAL_BLOCK);
        test.runAfterDelay(24, () -> {
            test.assertBlockPresent(Blocks.AIR, darkTarget);
            test.assertBlockPresent(Blocks.AIR, frostTarget);
            test.setBlock(darkTarget, Blocks.STONE);
            power(test);
        });
        test.runAfterDelay(48, () -> {
            test.assertBlockPresent(Blocks.STONE, darkTarget);
            test.assertTrue(dark.energy == 0 && dark.timer == 0, "Blocked targets must not run");
            test.assertBlockPresent(Blocks.AIR, frostTarget);
            test.setBlock(darkTarget, Blocks.AIR);
            test.setBlock(AT.south(3), Blocks.REDSTONE_BLOCK);
        });
        test.succeedWhen(() -> {
            test.assertBlockPresent(block("fire_dark"), darkTarget);
            test.assertBlockPresent(block("fire_frost"), frostTarget);
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void fanPushesOnlyWithRedstoneAndStopsAtWalls(GameTestHelper test) {
        BlockPos at = new BlockPos(1, 2, 3);
        place(test, at, "fan", Direction.EAST);
        var idle = test.spawnItem(Items.STICK, 2.5f, 2.2f, 3.5f);
        // The arena has no floor.
        idle.setNoGravity(true);
        test.runAfterDelay(5, () -> {
            test.assertTrue(Math.abs(idle.getDeltaMovement().x) < 0.01, "An unpowered fan must rest");
            test.setBlock(new BlockPos(5, 2, 3), Blocks.STONE);
            var behind = test.spawnItem(Items.STICK, 6.5f, 2.2f, 3.5f);
            behind.setNoGravity(true);
            test.setBlock(at.below(), Blocks.REDSTONE_BLOCK);
            test.runAfterDelay(3, () -> {
                test.assertTrue(idle.getDeltaMovement().x > 0.1, "A powered fan must push");
                test.assertTrue(Math.abs(behind.getDeltaMovement().x) < 0.01, "A wall must stop the wind");
                test.assertBlockProperty(at, MachineBlock.Lit.LIT, true);
                test.succeed();
            });
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 200)
    public void harvesterPicksRipeCropsAndReplants(GameTestHelper test) {
        BlockPos at = new BlockPos(1, 2, 3), ripe = new BlockPos(3, 2, 3), young = new BlockPos(3, 2, 4);
        for (BlockPos crop : new BlockPos[] {ripe, young}) test.setBlock(crop.below(), Blocks.FARMLAND);
        test.setBlock(ripe, Blocks.WHEAT.defaultBlockState().setValue(CropBlock.AGE, 7));
        test.setBlock(young, Blocks.WHEAT.defaultBlockState().setValue(CropBlock.AGE, 3));
        var machine = place(test, at, "harvester", Direction.EAST);
        test.setBlock(at.below(), Blocks.COAL_BLOCK);
        set(machine, "Size", 1);
        set(machine, "Area", 1);
        test.runAfterDelay(155, () -> {
            test.assertTrue(count(machine, Items.WHEAT) == 1, "Expected one wheat");
            test.assertBlockState(ripe, state -> state.is(Blocks.WHEAT) && state.getValue(CropBlock.AGE) == 0, () -> "Expected a replanted crop");
            test.assertBlockState(young, state -> state.getValue(CropBlock.AGE) < 7 && state.getValue(CropBlock.AGE) >= 3, () -> "A young crop must stay");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void harvesterLeavesRootsAndNeedsPower(GameTestHelper test) {
        BlockPos cane = new BlockPos(3, 2, 3);
        test.setBlock(cane.below(), Blocks.DIRT);
        test.setBlock(cane.below().east(), Blocks.WATER);
        for (int i = 0; i < 3; i++) test.setBlock(cane.above(i), Blocks.SUGAR_CANE);
        var machine = place(test, new BlockPos(1, 2, 3), "harvester", Direction.EAST);
        set(machine, "Timer", 1);
        test.runAfterDelay(5, () -> {
            test.assertTrue(machine.isEmpty(), "Without power it must not harvest");
            var drops = Harvester.harvest(test.getLevel(), test.absolutePos(cane));
            test.assertTrue(drops.stream().mapToInt(ItemStack::getCount).sum() == 2, "Expected two canes");
            test.assertBlockPresent(Blocks.SUGAR_CANE, cane);
            test.assertBlockPresent(Blocks.AIR, cane.above());
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void crafterUsesInputsKeepsPatternAndReturnsBuckets(GameTestHelper test) {
        power(test);
        var machine = place(test, "auto_crafter");
        Item[] cake = {Items.MILK_BUCKET, Items.MILK_BUCKET, Items.MILK_BUCKET, Items.SUGAR, Items.EGG, Items.SUGAR, Items.WHEAT, Items.WHEAT, Items.WHEAT};
        for (int i = 0; i < 9; i++) machine.setItem(10 + i, new ItemStack(cake[i]));
        for (int i = 0; i < 3; i++) machine.setItem(i, new ItemStack(Items.MILK_BUCKET));
        machine.setItem(3, new ItemStack(Items.SUGAR, 5));
        machine.setItem(4, new ItemStack(Items.EGG, 2));
        machine.setItem(5, new ItemStack(Items.WHEAT, 64));
        test.runAfterDelay(45, () -> {
            test.assertTrue(count(machine, Items.CAKE) == 1, "Expected one cake");
            test.assertTrue(count(machine, Items.BUCKET) == 3, "Expected the buckets back");
            test.assertTrue(machine.getItem(3).getCount() == 3 && machine.getItem(5).getCount() == 61, "Wrong inputs taken");
            for (int i = 0; i < 9; i++) test.assertTrue(machine.getItem(10 + i).is(cake[i]), "The pattern must stay");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void crafterStopsWhenItsOutputIsFull(GameTestHelper test) {
        power(test);
        var machine = place(test, "auto_crafter");
        machine.setItem(10, new ItemStack(Items.OAK_LOG));
        machine.setItem(0, new ItemStack(Items.OAK_LOG, 8));
        for (int i = 19; i < 29; i++) machine.setItem(i, new ItemStack(Items.STICK, 64));
        test.runAfterDelay(45, () -> {
            test.assertTrue(machine.getItem(0).getCount() == 8, "Nothing may be used up");
            test.assertTrue(!machine.canPlaceItemThroughFace(10, new ItemStack(Items.STONE), Direction.UP), "Pipes must not change the pattern");
            test.assertTrue(!machine.canTakeItemThroughFace(0, machine.getItem(0), Direction.DOWN), "Pipes must not take inputs");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void tanksDrainDownAndKeepTheirContents(GameTestHelper test) {
        var top = place(test, AT.above(), "fluid_storage_tank", Direction.UP);
        var bottom = place(test, "fluid_storage_tank");
        top.vat.add("biomass", 1200);
        test.runAfterDelay(5, () -> {
            test.assertTrue(top.vat.volume == 0 && bottom.vat.volume == 1200, "Expected the fluid below");
            test.assertBlockProperty(AT, MachineBlock.Glass.CONTENTS, Vat.Look.BIOMASS);
            test.assertBlockProperty(AT, MachineBlock.Glass.ABOVE, true);
            var drop = Block.getDrops(test.getBlockState(AT), test.getLevel(), test.absolutePos(AT), bottom);
            test.assertTrue(drop.size() == 1 && drop.get(0).getTagElement("BlockEntityTag").getInt("Volume") == 1200, "A mined tank keeps its fluid");
            var empty = Block.getDrops(test.getBlockState(AT.above()), test.getLevel(), test.absolutePos(AT.above()), top);
            test.assertTrue(!empty.get(0).hasTag(), "An empty tank must stack");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void bucketsFillAndEmptyTanks(GameTestHelper test) {
        var tank = place(test, "fluid_storage_tank");
        for (Item bucket : new Item[] {Items.WATER_BUCKET, Items.LAVA_BUCKET, Items.MILK_BUCKET}) {
            var player = player(test, new ItemStack(bucket));
            click(test, tank, player, Direction.UP, .5, 1, .5);
            test.assertTrue(tank.vat.volume == 1000 && player.getMainHandItem().is(Items.BUCKET), "Expected a bucket of " + bucket);
            click(test, tank, player, Direction.UP, .5, 1, .5);
            test.assertTrue(tank.vat.volume == 0 && player.getMainHandItem().is(bucket), "Expected it back: " + bucket);
        }
        tank.vat.add("water", 1000);
        var player = player(test, new ItemStack(Items.LAVA_BUCKET));
        click(test, tank, player, Direction.UP, .5, 1, .5);
        test.assertTrue(tank.vat.volume == 1000 && player.getMainHandItem().is(Items.LAVA_BUCKET), "Fluids must not mix");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void trashDestroysAndCanBeSwitchedOff(GameTestHelper test) {
        var trash = place(test, "trash_void");
        trash.setItem(0, new ItemStack(Items.DIRT, 64));
        trash.vat.add("water", 1000);
        test.runAfterDelay(3, () -> {
            test.assertTrue(trash.isEmpty() && trash.vat.volume == 0, "Expected everything gone");
            var player = player(test, ItemStack.EMPTY);
            var panel = panel(test, trash, player);
            panel.clicked(10, 0, ClickType.PICKUP, player);
            test.assertTrue(!trash.accepts(0, new ItemStack(Items.DIRT)), "Expected items to be refused");
            trash.setItem(0, new ItemStack(Items.DIRT));
            test.runAfterDelay(3, () -> {
                test.assertTrue(!trash.isEmpty(), "Expected the item to stay");
                test.succeed();
            });
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void shelfStoresAndReturnsBooksPerQuarter(GameTestHelper test) {
        var shelf = (Bookshelf) place(test, "ender_bookshelf");
        ItemStack book = EnchantedBookItem.createForEnchantment(new EnchantmentInstance(Enchantments.SHARPNESS, 3));
        // The top left quarter of a front that faces east lies to the south.
        var player = player(test, book.copy());
        click(test, shelf, player, Direction.EAST, 1, .8, .8);
        test.assertTrue(player.getMainHandItem().is(Items.BOOK), "Expected a plain book");
        test.assertTrue(shelf.saveWithoutMetadata().getCompound("TL").getInt("eCount") == 1, "Expected the top left quarter");
        click(test, shelf, player, Direction.NORTH, .5, .8, 0);
        test.assertTrue(player.getMainHandItem().is(Items.BOOK), "The sides must not react");
        click(test, shelf, player, Direction.EAST, 1, .8, .8);
        test.assertTrue(player.getInventory().contains(book), "Expected the enchantment back");
        test.assertTrue(!shelf.saveWithoutMetadata().contains("TL"), "Expected an empty quarter");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void shelfKeepsEnchantmentsOfAbsentMods(GameTestHelper test) {
        var shelf = place(test, "ender_bookshelf");
        var stored = new CompoundTag();
        stored.putString("ench", "cofhcore:vorpal");
        stored.putInt("level", 3);
        stored.putInt("eCount", 7);
        var tag = new CompoundTag();
        tag.put("BR", stored);
        shelf.load(tag);
        var player = player(test, new ItemStack(Items.BOOK));
        click(test, shelf, player, Direction.EAST, 1, .2, .2);
        test.assertTrue(player.getMainHandItem().is(Items.BOOK), "An unknown enchantment stays put");
        test.assertTrue(NbtUtils.compareNbt(tag, shelf.saveWithoutMetadata(), true), "Nothing may be lost");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 200)
    public void libraryFilesEveryEnchantmentOfABook(GameTestHelper test) {
        var library = place(test, "ender_library");
        var shelf = place(test, AT.east(2), "ender_bookshelf", Direction.NORTH);
        ItemStack book = EnchantedBookItem.createForEnchantment(new EnchantmentInstance(Enchantments.SHARPNESS, 3));
        EnchantedBookItem.addEnchantment(book, new EnchantmentInstance(Enchantments.MENDING, 1));
        library.setItem(0, book);
        test.runAfterDelay(65, () -> {
            test.assertTrue(library.getItem(0).isEmpty() && library.getItem(1).is(Items.BOOK), "Expected a plain book out");
            var tag = shelf.saveWithoutMetadata();
            test.assertTrue(tag.contains("TL") && tag.contains("TR") && !tag.contains("BL"), "Expected two quarters in use");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void anvilRepairsForEnergyAndHandsOn(GameTestHelper test) {
        power(test);
        var anvil = place(test, "powered_diamond_anvil");
        ItemStack tool = new ItemStack(Items.IRON_PICKAXE);
        tool.setDamageValue(5);
        anvil.setItem(0, tool);
        test.runAfterDelay(10, () -> {
            ItemStack done = anvil.getItem(1);
            test.assertTrue(done.is(Items.IRON_PICKAXE) && !done.isDamaged(), "Expected a repaired tool");
            test.assertTrue(anvil.energy < 100, "Must draw no more than it needs");
            test.setBlock(AT.below(), Blocks.AIR);
            tool.setDamageValue(5);
            anvil.setItem(1, ItemStack.EMPTY);
            anvil.setItem(0, done);
            done.setDamageValue(5);
            anvil.energy = 0;
            test.runAfterDelay(5, () -> {
                test.assertTrue(anvil.getItem(0).getDamageValue() == 5, "No repair without energy");
                test.succeed();
            });
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void hydratorSoaksItemsAndUsesWater(GameTestHelper test) {
        power(test);
        var machine = place(test, "hydrator");
        machine.vat.add("water", 60);
        machine.setItem(0, new ItemStack(Items.RED_CONCRETE_POWDER, 5));
        test.runAfterDelay(60, () -> {
            test.assertTrue(count(machine, Items.RED_CONCRETE) == 2, "Water for two");
            test.assertTrue(machine.vat.volume == 10 && machine.getItem(0).getCount() == 3, "Wrong amounts used");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 200)
    public void melterNeedsHeat(GameTestHelper test) {
        var machine = place(test, AT.above(), "melter", Direction.UP);
        var tank = place(test, "fluid_storage_tank");
        machine.setItem(0, new ItemStack(Items.CARROT, 1));
        test.runAfterDelay(10, () -> {
            test.assertTrue(machine.timer == 160, "Cold machines must wait");
            for (Direction side : Direction.Plane.HORIZONTAL) test.setBlock(AT.above().relative(side), Blocks.LAVA);
            test.runAfterDelay(30, () -> {
                test.assertTrue(tank.vat.medium.equals("biomass") && tank.vat.volume == 100, "Expected biomass below");
                test.assertTrue(machine.isEmpty(), "Expected the carrot gone");
                test.succeed();
            });
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void placerFillsTheSpaceInFront(GameTestHelper test) {
        var machine = place(test, "block_placer");
        machine.setItem(4, new ItemStack(Items.OAK_LOG, 3));
        test.runAfterDelay(5, () -> {
            test.assertBlockPresent(Blocks.OAK_LOG, AT.east());
            test.assertTrue(machine.getItem(4).getCount() == 2, "One block per space");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void diceSettles(GameTestHelper test) {
        var dice = place(test, "dice");
        test.assertTrue(dice.comparator() == 12, "East is six");
        click(test, dice, player(test, ItemStack.EMPTY), Direction.UP, .5, 1, .5);
        test.assertTrue(dice.comparator() == 0, "No signal while rolling");
        test.runAfterDelay(50, () -> {
            int signal = dice.comparator();
            test.assertTrue(signal >= 2 && signal <= 12 && signal % 2 == 0, "Unexpected signal " + signal);
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void imbuedArrowsCarryTheirEffect(GameTestHelper test) {
        var station = place(test, "imbue_station");
        test.setBlock(AT.below(), Blocks.REDSTONE_BLOCK);
        station.setItem(0, new ItemStack(Items.BOW));
        station.setItem(1, new ItemStack(Items.SPIDER_EYE, 2));
        test.runAfterDelay(5, () -> {
            test.assertTrue(station.getItem(0).isEmpty() && station.getItem(1).getCount() == 1, "Expected the bow out");
            var bow = test.getLevel().getEntities(EntityType.ITEM, new net.minecraft.world.phys.AABB(test.absolutePos(AT)).inflate(3),
                item -> item.getItem().is(Items.BOW)).get(0).getItem();
            test.assertTrue(bow.getTag().getInt("ImbueCharge") == 20, "Expected twenty arrows");
            var player = player(test, bow);
            var arrow = EntityType.ARROW.create(test.getLevel());
            arrow.setOwner(player);
            arrow.setPos(Vec3.atCenterOf(test.absolutePos(AT.above(3))));
            test.getLevel().addFreshEntity(arrow);
            test.assertTrue(bow.getTag().getInt("ImbueCharge") == 19, "Expected one charge used");
            var cow = test.spawnWithNoFreeWill(EntityType.COW, 5, 2, 5);
            ImbueStation.strike(arrow, cow);
            test.assertTrue(cow.hasEffect(MobEffects.POISON), "Expected poison");
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void workbenchKeepsItsGrid(GameTestHelper test) {
        var bench = place(test, "stone_workbench");
        bench.setItem(0, new ItemStack(Items.OAK_LOG, 2));
        var player = player(test, ItemStack.EMPTY);
        AbstractContainerMenu grid = new Workbench.Grid(1, player.getInventory(), (Workbench) bench);
        test.assertTrue(grid.getSlot(0).getItem().is(Items.OAK_PLANKS), "Expected planks on offer");
        grid.clicked(0, 0, ClickType.QUICK_MOVE, player);
        test.assertTrue(player.getInventory().countItem(Items.OAK_PLANKS) == 8, "Expected both logs crafted");
        test.assertTrue(bench.isEmpty(), "Expected the logs gone");
        bench.setItem(4, new ItemStack(Items.DIAMOND));
        grid.removed(player);
        test.assertTrue(bench.getItem(4).is(Items.DIAMOND), "Closing must leave the grid");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void buttonsNeverGiveItems(GameTestHelper test) {
        for (String id : new String[] {"fan", "harvester", "auto_crafter", "trash_void", "powered_diamond_anvil", "melter", "hydrator", "block_placer"}) {
            var machine = place(test, id);
            var player = player(test, ItemStack.EMPTY);
            var panel = panel(test, machine, player);
            for (ClickType action : ClickType.values())
                for (int slot = 0; slot < machine.rows() * 9; slot++)
                    for (int key = 0; key < 3; key++) panel.clicked(slot, key, action, player);
            test.assertTrue(player.getInventory().isEmpty() && panel.getCarried().isEmpty(), "Items leaked from " + id);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void shiftClickRespectsSlots(GameTestHelper test) {
        var crafter = place(test, "auto_crafter");
        var player = player(test, new ItemStack(Items.COBBLESTONE, 64));
        var panel = panel(test, crafter, player);
        panel.clicked(panel.slots.size() - 9, 0, ClickType.QUICK_MOVE, player);
        test.assertTrue(crafter.getItem(0).getCount() == 64, "Expected it in the first input");
        test.assertTrue(player.getInventory().isEmpty(), "Expected nothing left behind");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void hoppersFeedMachinesAndContentsSpill(GameTestHelper test) {
        var crafter = place(test, "auto_crafter");
        test.setBlock(AT.above(), Blocks.HOPPER);
        ((HopperBlockEntity) test.getBlockEntity(AT.above())).setItem(0, new ItemStack(Items.OAK_LOG, 3));
        test.runAfterDelay(40, () -> {
            test.assertTrue(crafter.getItem(0).getCount() == 3, "Expected the logs inside");
            test.setBlock(AT, Blocks.AIR);
            test.assertItemEntityCountIs(Items.OAK_LOG, AT, 2, 3);
            test.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void everyMachineSurvivesASave(GameTestHelper test) {
        for (Block block : BuiltInRegistries.BLOCK) {
            if (!(block instanceof MachineBlock)) continue;
            test.setBlock(AT, block);
            var machine = (Machine) test.getBlockEntity(AT);
            if (machine.vat != null) machine.vat.add("water", 1000);
            if (machine.getContainerSize() > 0) machine.setItem(0, new ItemStack(Items.APPLE, 7));
            machine.energy = 1234;
            var saved = machine.saveWithoutMetadata();
            var copy = ((MachineBlock) block).factory.apply(machine.getBlockPos(), block.defaultBlockState());
            copy.load(saved);
            test.assertTrue(copy.saveWithoutMetadata().equals(saved), "Lost data: " + block);
        }
        test.succeed();
    }
}
