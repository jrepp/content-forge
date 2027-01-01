// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ButtonBlock;
import net.minecraft.block.CropBlock;
import net.minecraft.block.enums.BlockFace;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.item.ItemUsageContext;
import net.minecraft.registry.Registries;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.GameMode;

public final class SimpleBlockTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    private static Block block(String id) { return CyclicMachines.block(id); }
    private static void touch(TestContext test, BlockPos at, Entity entity) {
        BlockPos pos = test.getAbsolutePos(at);
        BlockState state = test.getWorld().getBlockState(pos);
        state.getBlock().onEntityCollision(state, test.getWorld(), pos, entity);
    }
    private static void near(TestContext test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-3, message + ": " + actual);
    }
    private static List<ItemStack> drops(TestContext test, BlockState state) {
        return Block.getDroppedStacks(state, test.getWorld(), test.getAbsolutePos(AT), null).stream().filter(s -> !s.isEmpty()).toList();
    }

    private static void with(TestContext test, Consumer<ServerPlayerEntity> body) {
        ServerPlayerEntity player = test.createMockCreativeServerPlayerInWorld();
        try {
            player.changeGameMode(GameMode.SURVIVAL);
            player.refreshPositionAndAngles(test.getAbsolutePos(AT), 0, 0);
            player.resetPosition();
            body.accept(player);
        } finally {
            test.getWorld().getServer().getPlayerManager().remove(player);
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void onlyResponsiveScaffoldingFallsTogether(TestContext test) {
        for (int y = 2; y < 7; y++) {
            test.setBlockState(new BlockPos(1, y, 1), block("block_fragile_auto"));
            test.setBlockState(new BlockPos(5, y, 5), block("block_fragile"));
        }
        test.getWorld().breakBlock(test.getAbsolutePos(new BlockPos(1, 2, 1)), false);
        test.getWorld().breakBlock(test.getAbsolutePos(new BlockPos(5, 2, 5)), false);
        for (int y = 3; y < 7; y++) {
            test.expectBlock(Blocks.AIR, new BlockPos(1, y, 1));
            test.expectBlock(block("block_fragile"), new BlockPos(5, y, 5));
        }
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void fragileScaffoldingCrumbles(TestContext test) {
        test.setBlockState(AT, block("block_fragile"));
        test.assertTrue(test.getBlockState(AT).hasRandomTicks(), "Fragile scaffolding must take random ticks");
        test.assertFalse(block("block_fragile_auto").getDefaultState().hasRandomTicks(), "Responsive scaffolding must last");
        for (int i = 0; i < 60 && !test.getBlockState(AT).isAir(); i++)
            test.getBlockState(AT).randomTick(test.getWorld(), test.getAbsolutePos(AT), test.getWorld().random);
        test.expectBlock(Blocks.AIR, AT);
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void replaceableScaffoldingGivesWay(TestContext test) {
        with(test, player -> {
            test.setBlockState(AT.down(), Blocks.STONE);
            test.setBlockState(AT, block("block_fragile_weak"));
            player.refreshPositionAndAngles(test.getAbsolutePos(AT.add(2, 0, 2)), 0, 0);
            BlockPos pos = test.getAbsolutePos(AT);
            var hit = new BlockHitResult(pos.toCenterPos(), Direction.UP, pos, false);
            player.setStackInHand(Hand.MAIN_HAND, new ItemStack(Items.STICK));
            test.getBlockState(AT).onUse(test.getWorld(), player, Hand.MAIN_HAND, hit);
            test.expectBlock(block("block_fragile_weak"), AT);
            player.setStackInHand(Hand.MAIN_HAND, new ItemStack(Items.DIRT, 2));
            test.getBlockState(AT).onUse(test.getWorld(), player, Hand.MAIN_HAND, hit);
            test.expectBlock(Blocks.DIRT, AT);
            test.assertTrue(player.getMainHandStack().getCount() == 1, "One block must be used");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void scaffoldingGoesInMidAirAndThroughWalls(TestContext test) {
        with(test, player -> {
            Block scaffold = block("block_fragile");
            player.setStackInHand(Hand.MAIN_HAND, new ItemStack(scaffold, 3));
            player.getMainHandStack().use(test.getWorld(), player, Hand.MAIN_HAND);
            test.expectBlock(scaffold, AT.up().south());
            test.setBlockState(new BlockPos(5, 2, 4), Blocks.STONE);
            test.setBlockState(new BlockPos(5, 2, 5), Blocks.STONE);
            player.setSneaking(true);
            BlockPos wall = test.getAbsolutePos(new BlockPos(5, 2, 4));
            player.getMainHandStack().useOnBlock(new ItemUsageContext(player, Hand.MAIN_HAND,
                new BlockHitResult(wall.toCenterPos(), Direction.NORTH, wall, false)));
            test.expectBlock(scaffold, new BlockPos(5, 2, 6));
            test.assertTrue(player.getMainHandStack().getCount() == 1, "Two blocks must be used");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void playersClimbScaffoldingByJumping(TestContext test) {
        with(test, player -> {
            test.setBlockState(AT.south(), block("block_fragile"));
            Vec3d at = test.getAbsolute(new Vec3d(3.5, 2.2, 3.69));
            player.refreshPositionAndAngles(at.x, at.y, at.z, 0, 0);
            player.setOnGround(false);
            player.prevY = at.y - 0.2;
            player.setVelocity(Vec3d.ZERO);
            Scaffold.climb(player);
            near(test, player.getVelocity().y, 0.31, "Rising players must climb");
            player.setSneaking(true);
            Scaffold.climb(player);
            near(test, player.getVelocity().y, 0, "Sneaking must hold the player");
            player.setSneaking(false);
            player.prevY = at.y + 0.2;
            player.setVelocity(0, -0.5, 0);
            Scaffold.climb(player);
            near(test, player.getVelocity().y, -0.5, "Falling players must fall");
            test.setBlockState(AT.south(), Blocks.STONE);
            player.prevY = at.y - 0.2;
            Scaffold.climb(player);
            near(test, player.getVelocity().y, -0.5, "Other blocks must not lift anyone");
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void redstonePushesSpikesOut(TestContext test) {
        test.setBlockState(AT.down(), Blocks.STONE);
        test.setBlockState(AT, block("spikes_iron"));
        var pig = test.spawnEntity(EntityType.PIG, new BlockPos(6, 2, 6));
        float health = pig.getHealth();
        touch(test, AT, pig);
        near(test, pig.getHealth(), health, "Flat spikes must not hurt");
        test.setBlockState(AT.east(), Blocks.REDSTONE_BLOCK);
        test.expectBlockProperty(AT, Spikes.ACTIVATED, true);
        touch(test, AT, pig);
        near(test, pig.getHealth(), health - 1, "Iron spikes must do one damage");
        test.setBlockState(AT.east(), Blocks.AIR);
        test.expectBlockProperty(AT, Spikes.ACTIVATED, false);
        test.setBlockState(AT.down(), Blocks.AIR);
        test.expectBlock(Blocks.AIR, AT);
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void diamondSpikesHurtAsAPlayer(TestContext test) {
        test.setBlockState(AT.down(), Blocks.STONE);
        test.setBlockState(AT, block("spikes_diamond").getDefaultState().with(Spikes.ACTIVATED, true));
        var pig = test.spawnEntity(EntityType.PIG, new BlockPos(6, 2, 6));
        float health = pig.getHealth();
        touch(test, AT, pig);
        near(test, pig.getHealth(), health - 5, "Diamond spikes must do five damage");
        test.assertTrue(pig.getRecentDamageSource().isOf(net.minecraft.entity.damage.DamageTypes.PLAYER_ATTACK), "The damage must come from a player");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void shearingBlockShearsOnce(TestContext test) {
        test.setBlockState(AT, block("block_shears"));
        var sheep = test.spawnEntity(EntityType.SHEEP, new BlockPos(6, 2, 6));
        touch(test, AT, sheep);
        test.assertTrue(sheep.isSheared(), "The sheep must lose its wool");
        int wool = test.getWorld().getEntitiesByType(EntityType.ITEM, sheep.getBoundingBox().expand(3), e -> true).size();
        test.assertTrue(wool > 0, "The wool must drop");
        touch(test, AT, sheep);
        test.assertTrue(wool == test.getWorld().getEntitiesByType(EntityType.ITEM, sheep.getBoundingBox().expand(3), e -> true).size(), "A shorn sheep has no wool");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void strangeFiresAffectTheirTargets(TestContext test) {
        test.setBlockState(AT.down(), Blocks.STONE);
        test.setBlockState(AT, block("fire_dark"));
        var pig = test.spawnEntity(EntityType.PIG, new BlockPos(6, 2, 6));
        var husk = test.spawnEntity(EntityType.HUSK, new BlockPos(1, 2, 1));
        touch(test, AT, pig);
        touch(test, AT, husk);
        test.assertTrue(husk.getFireTicks() == 200 && pig.getFireTicks() <= 0, "Dark fire must burn monsters only");
        test.setBlockState(AT, block("fire_frost"));
        touch(test, AT, pig);
        test.assertTrue(pig.hasStatusEffect(StatusEffects.SLOWNESS) && pig.hasStatusEffect(StatusEffects.WEAKNESS), "Frost fire must slow and weaken");
        test.assertTrue(drops(test, test.getBlockState(AT)).isEmpty(), "Fire must drop nothing");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void strangeFireSpreadsWithoutBurningFuel(TestContext test) {
        for (int x = 1; x < 6; x++) test.setBlockState(new BlockPos(x, 2, 3), Blocks.OAK_PLANKS);
        BlockPos lit = new BlockPos(3, 3, 3);
        test.setBlockState(lit, block("fire_dark"));
        boolean spread = false;
        for (int i = 0; i < 400; i++) {
            if (!test.getBlockState(lit).isOf(block("fire_dark"))) test.setBlockState(lit, block("fire_dark"));
            test.getBlockState(lit).scheduledTick(test.getWorld(), test.getAbsolutePos(lit), test.getWorld().random);
            for (int x = 1; x < 6; x++) spread |= x != 3 && test.getBlockState(new BlockPos(x, 3, 3)).isOf(block("fire_dark"));
        }
        test.assertTrue(spread, "The fire must spread along the planks");
        for (int x = 1; x < 6; x++) test.expectBlock(Blocks.OAK_PLANKS, new BlockPos(x, 2, 3));
        for (BlockPos pos : BlockPos.iterate(0, 2, 0, 7, 7, 7)) test.setBlockState(pos, Blocks.AIR);
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void applesRipenUnderLeaves(TestContext test) {
        Block apple = block("apple");
        test.assertFalse(apple.getDefaultState().canPlaceAt(test.getWorld(), test.getAbsolutePos(AT)), "Apples need leaves");
        test.setBlockState(AT.up(), Blocks.OAK_LEAVES.getDefaultState().with(net.minecraft.block.LeavesBlock.PERSISTENT, true));
        test.assertTrue(apple.getDefaultState().canPlaceAt(test.getWorld(), test.getAbsolutePos(AT)), "Apples must hang under leaves");
        test.setBlockState(AT, apple);
        for (int i = 0; i < 9; i++) test.getBlockState(AT).scheduledTick(test.getWorld(), test.getAbsolutePos(AT), test.getWorld().random);
        test.expectBlockProperty(AT, CropBlock.AGE, 7);
        int sprouts = 0;
        for (int i = 0; i < 300; i++) {
            var got = drops(test, test.getBlockState(AT));
            test.assertTrue(got.stream().filter(s -> s.isOf(Items.APPLE)).mapToInt(ItemStack::getCount).sum() == 1, "A ripe sprout must give one apple");
            int more = got.stream().filter(s -> s.isOf(apple.asItem())).mapToInt(ItemStack::getCount).sum();
            test.assertTrue(more <= 3, "Too many sprouts: " + more);
            sprouts += more;
        }
        test.assertTrue(sprouts > 400 && sprouts < 630, "300 ripe sprouts must give about 514 more: " + sprouts);
        var young = drops(test, apple.getDefaultState());
        test.assertTrue(young.size() == 1 && young.get(0).isOf(apple.asItem()), "A young sprout must drop itself");
        test.setBlockState(AT.up(), Blocks.AIR);
        test.expectBlock(Blocks.AIR, AT);
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void magicBeansGrowSurprises(TestContext test) {
        with(test, player -> {
            var seed = Registries.ITEM.get(new Identifier("forge_utilities", "sprout_seed"));
            test.setBlockState(AT.down(), Blocks.FARMLAND);
            player.refreshPositionAndAngles(test.getAbsolutePos(AT.add(2, 0, 2)), 0, 0);
            player.setStackInHand(Hand.MAIN_HAND, new ItemStack(seed));
            BlockPos soil = test.getAbsolutePos(AT.down());
            player.getMainHandStack().useOnBlock(new ItemUsageContext(player, Hand.MAIN_HAND,
                new BlockHitResult(soil.toCenterPos().add(0, 0.45, 0), Direction.UP, soil, false)));
            test.expectBlock(block("sprout"), AT);
            var young = drops(test, test.getBlockState(AT));
            test.assertTrue(young.size() == 1 && young.get(0).isOf(seed), "A young sprout must return its bean");
            var ripe = block("sprout").getDefaultState().with(CropBlock.AGE, 7);
            var kinds = new java.util.HashSet<net.minecraft.item.Item>();
            for (int i = 0; i < 300; i++) {
                var got = drops(test, ripe);
                test.assertTrue(got.stream().mapToInt(ItemStack::getCount).sum() == 2, "A ripe sprout must give two things");
                got.forEach(s -> kinds.add(s.getItem()));
            }
            test.assertTrue(kinds.size() > 30 && !kinds.contains(seed), "The surprises must vary: " + kinds.size());
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void buttonsPressAndOnlyTheLargeOnePowers(TestContext test) {
        with(test, player -> {
            Map.of("button_large", 15, "doorbell_simple", 0).forEach((id, power) -> {
                test.setBlockState(AT.down(), Blocks.STONE);
                test.setBlockState(AT, block(id).getDefaultState().with(ButtonBlock.FACE, BlockFace.FLOOR));
                BlockPos pos = test.getAbsolutePos(AT);
                test.getBlockState(AT).onUse(test.getWorld(), player, Hand.MAIN_HAND, new BlockHitResult(pos.toCenterPos(), Direction.UP, pos, false));
                test.expectBlockProperty(AT, ButtonBlock.POWERED, true);
                test.assertTrue(test.getWorld().getReceivedRedstonePower(pos.down()) == power, id + " must give power " + power);
                test.getBlockState(AT).scheduledTick(test.getWorld(), pos, test.getWorld().random);
                test.expectBlockProperty(AT, ButtonBlock.POWERED, false);
                test.setBlockState(AT, Blocks.AIR);
            });
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void soundproofingMufflesNearbySounds(TestContext test) {
        BlockPos pos = test.getAbsolutePos(AT);
        Consumer<Float> expect = volume -> near(test, SimpleBlocks.muffle(test.getWorld(), pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5, 1), volume, "Wrong volume");
        expect.accept(1f);
        test.setBlockState(AT.east(), block("block_soundproofing"));
        expect.accept(0.04f);
        test.setBlockState(AT.west(), block("block_soundproofing"));
        expect.accept(0.02f);
        test.setBlockState(AT.east(), Blocks.AIR);
        test.setBlockState(AT.west(), Blocks.AIR);
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void temperedGlassStopsLightAndExplosions(TestContext test) {
        BlockState glass = block("glass_strong").getDefaultState();
        BlockPos pos = test.getAbsolutePos(AT);
        test.assertTrue(glass.getOpacity(test.getWorld(), pos) == test.getWorld().getMaxLightLevel(), "No light may pass");
        test.assertFalse(glass.isOpaque(), "The glass must be clear");
        test.assertTrue(glass.getBlock().getBlastResistance() >= 3600000, "No explosion may break it");
        test.complete();
    }

    @GameTest(templateName = EMPTY_STRUCTURE)
    public void simpleBlocksDropThemselvesAndHaveRecipes(TestContext test) {
        int states = 0;
        for (String id : List.of("block_fragile", "block_fragile_auto", "block_fragile_weak", "spikes_iron",
                "spikes_diamond", "block_shears", "fire_dark", "fire_frost", "apple", "sprout", "glass_strong", "button_large",
                "doorbell_simple", "block_soundproofing")) {
            Block block = block(id);
            states += block.getStateManager().getStates().size();
            if (id.startsWith("fire_") || id.equals("sprout")) continue;
            test.assertTrue(test.getWorld().getRecipeManager().get(new Identifier("forge_utilities", id)).isPresent(), id + " needs a recipe");
            var got = drops(test, block.getDefaultState());
            test.assertTrue(got.size() == 1 && got.get(0).isOf(block.asItem()), id + " must drop itself");
        }
        test.assertTrue(test.getWorld().getRecipeManager().get(new Identifier("forge_utilities", "sprout_seed")).isPresent(), "The bean needs a recipe");
        test.assertTrue(states == 350, "The handoff names 350 block states, but there are " + states);
        test.complete();
    }
}
