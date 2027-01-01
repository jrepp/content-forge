// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities.cyclic;

import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.context.UseOnContext;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.ButtonBlock;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.AttachFace;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

public final class SimpleBlockTests implements FabricGameTest {
    private static final BlockPos AT = new BlockPos(3, 2, 3);

    private static Block block(String id) { return CyclicMachines.block(id); }
    private static void touch(GameTestHelper test, BlockPos at, Entity entity) {
        BlockPos pos = test.absolutePos(at);
        BlockState state = test.getLevel().getBlockState(pos);
        state.getBlock().entityInside(state, test.getLevel(), pos, entity);
    }
    private static void near(GameTestHelper test, double actual, double expected, String message) {
        test.assertTrue(Math.abs(actual - expected) < 1e-3, message + ": " + actual);
    }
    private static List<ItemStack> drops(GameTestHelper test, BlockState state) {
        return Block.getDrops(state, test.getLevel(), test.absolutePos(AT), null).stream().filter(s -> !s.isEmpty()).toList();
    }

    private static void with(GameTestHelper test, Consumer<ServerPlayer> body) {
        ServerPlayer player = test.makeMockServerPlayerInLevel();
        try {
            player.setGameMode(GameType.SURVIVAL);
            player.moveTo(test.absolutePos(AT), 0, 0);
            player.setOldPosAndRot();
            body.accept(player);
        } finally {
            test.getLevel().getServer().getPlayerList().remove(player);
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void onlyResponsiveScaffoldingFallsTogether(GameTestHelper test) {
        for (int y = 2; y < 7; y++) {
            test.setBlock(new BlockPos(1, y, 1), block("block_fragile_auto"));
            test.setBlock(new BlockPos(5, y, 5), block("block_fragile"));
        }
        test.getLevel().destroyBlock(test.absolutePos(new BlockPos(1, 2, 1)), false);
        test.getLevel().destroyBlock(test.absolutePos(new BlockPos(5, 2, 5)), false);
        for (int y = 3; y < 7; y++) {
            test.assertBlockPresent(Blocks.AIR, new BlockPos(1, y, 1));
            test.assertBlockPresent(block("block_fragile"), new BlockPos(5, y, 5));
        }
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void fragileScaffoldingCrumbles(GameTestHelper test) {
        test.setBlock(AT, block("block_fragile"));
        test.assertTrue(test.getBlockState(AT).isRandomlyTicking(), "Fragile scaffolding must take random ticks");
        test.assertFalse(block("block_fragile_auto").defaultBlockState().isRandomlyTicking(), "Responsive scaffolding must last");
        for (int i = 0; i < 60 && !test.getBlockState(AT).isAir(); i++)
            test.getBlockState(AT).randomTick(test.getLevel(), test.absolutePos(AT), test.getLevel().random);
        test.assertBlockPresent(Blocks.AIR, AT);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void replaceableScaffoldingGivesWay(GameTestHelper test) {
        with(test, player -> {
            test.setBlock(AT.below(), Blocks.STONE);
            test.setBlock(AT, block("block_fragile_weak"));
            player.moveTo(test.absolutePos(AT.offset(2, 0, 2)), 0, 0);
            BlockPos pos = test.absolutePos(AT);
            var hit = new BlockHitResult(pos.getCenter(), Direction.UP, pos, false);
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(Items.STICK));
            test.getBlockState(AT).use(test.getLevel(), player, InteractionHand.MAIN_HAND, hit);
            test.assertBlockPresent(block("block_fragile_weak"), AT);
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(Items.DIRT, 2));
            test.getBlockState(AT).use(test.getLevel(), player, InteractionHand.MAIN_HAND, hit);
            test.assertBlockPresent(Blocks.DIRT, AT);
            test.assertTrue(player.getMainHandItem().getCount() == 1, "One block must be used");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void scaffoldingGoesInMidAirAndThroughWalls(GameTestHelper test) {
        with(test, player -> {
            Block scaffold = block("block_fragile");
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(scaffold, 3));
            player.getMainHandItem().use(test.getLevel(), player, InteractionHand.MAIN_HAND);
            test.assertBlockPresent(scaffold, AT.above().south());
            test.setBlock(new BlockPos(5, 2, 4), Blocks.STONE);
            test.setBlock(new BlockPos(5, 2, 5), Blocks.STONE);
            player.setShiftKeyDown(true);
            BlockPos wall = test.absolutePos(new BlockPos(5, 2, 4));
            player.getMainHandItem().useOn(new UseOnContext(player, InteractionHand.MAIN_HAND,
                new BlockHitResult(wall.getCenter(), Direction.NORTH, wall, false)));
            test.assertBlockPresent(scaffold, new BlockPos(5, 2, 6));
            test.assertTrue(player.getMainHandItem().getCount() == 1, "Two blocks must be used");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void playersClimbScaffoldingByJumping(GameTestHelper test) {
        with(test, player -> {
            test.setBlock(AT.south(), block("block_fragile"));
            Vec3 at = test.absoluteVec(new Vec3(3.5, 2.2, 3.69));
            player.moveTo(at.x, at.y, at.z, 0, 0);
            player.setOnGround(false);
            player.yo = at.y - 0.2;
            player.setDeltaMovement(Vec3.ZERO);
            Scaffold.climb(player);
            near(test, player.getDeltaMovement().y, 0.31, "Rising players must climb");
            player.setShiftKeyDown(true);
            Scaffold.climb(player);
            near(test, player.getDeltaMovement().y, 0, "Sneaking must hold the player");
            player.setShiftKeyDown(false);
            player.yo = at.y + 0.2;
            player.setDeltaMovement(0, -0.5, 0);
            Scaffold.climb(player);
            near(test, player.getDeltaMovement().y, -0.5, "Falling players must fall");
            test.setBlock(AT.south(), Blocks.STONE);
            player.yo = at.y - 0.2;
            Scaffold.climb(player);
            near(test, player.getDeltaMovement().y, -0.5, "Other blocks must not lift anyone");
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void redstonePushesSpikesOut(GameTestHelper test) {
        test.setBlock(AT.below(), Blocks.STONE);
        test.setBlock(AT, block("spikes_iron"));
        var pig = test.spawn(EntityType.PIG, new BlockPos(6, 2, 6));
        float health = pig.getHealth();
        touch(test, AT, pig);
        near(test, pig.getHealth(), health, "Flat spikes must not hurt");
        test.setBlock(AT.east(), Blocks.REDSTONE_BLOCK);
        test.assertBlockProperty(AT, Spikes.ACTIVATED, true);
        touch(test, AT, pig);
        near(test, pig.getHealth(), health - 1, "Iron spikes must do one damage");
        test.setBlock(AT.east(), Blocks.AIR);
        test.assertBlockProperty(AT, Spikes.ACTIVATED, false);
        test.setBlock(AT.below(), Blocks.AIR);
        test.assertBlockPresent(Blocks.AIR, AT);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void diamondSpikesHurtAsAPlayer(GameTestHelper test) {
        test.setBlock(AT.below(), Blocks.STONE);
        test.setBlock(AT, block("spikes_diamond").defaultBlockState().setValue(Spikes.ACTIVATED, true));
        var pig = test.spawn(EntityType.PIG, new BlockPos(6, 2, 6));
        float health = pig.getHealth();
        touch(test, AT, pig);
        near(test, pig.getHealth(), health - 5, "Diamond spikes must do five damage");
        test.assertTrue(pig.getLastDamageSource().is(net.minecraft.world.damagesource.DamageTypes.PLAYER_ATTACK), "The damage must come from a player");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void shearingBlockShearsOnce(GameTestHelper test) {
        test.setBlock(AT, block("block_shears"));
        var sheep = test.spawn(EntityType.SHEEP, new BlockPos(6, 2, 6));
        touch(test, AT, sheep);
        test.assertTrue(sheep.isSheared(), "The sheep must lose its wool");
        int wool = test.getLevel().getEntities(EntityType.ITEM, sheep.getBoundingBox().inflate(3), e -> true).size();
        test.assertTrue(wool > 0, "The wool must drop");
        touch(test, AT, sheep);
        test.assertTrue(wool == test.getLevel().getEntities(EntityType.ITEM, sheep.getBoundingBox().inflate(3), e -> true).size(), "A shorn sheep has no wool");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void strangeFiresAffectTheirTargets(GameTestHelper test) {
        test.setBlock(AT.below(), Blocks.STONE);
        test.setBlock(AT, block("fire_dark"));
        var pig = test.spawn(EntityType.PIG, new BlockPos(6, 2, 6));
        var husk = test.spawn(EntityType.HUSK, new BlockPos(1, 2, 1));
        touch(test, AT, pig);
        touch(test, AT, husk);
        test.assertTrue(husk.getRemainingFireTicks() == 200 && pig.getRemainingFireTicks() <= 0, "Dark fire must burn monsters only");
        test.setBlock(AT, block("fire_frost"));
        touch(test, AT, pig);
        test.assertTrue(pig.hasEffect(MobEffects.MOVEMENT_SLOWDOWN) && pig.hasEffect(MobEffects.WEAKNESS), "Frost fire must slow and weaken");
        test.assertTrue(drops(test, test.getBlockState(AT)).isEmpty(), "Fire must drop nothing");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void strangeFireSpreadsWithoutBurningFuel(GameTestHelper test) {
        for (int x = 1; x < 6; x++) test.setBlock(new BlockPos(x, 2, 3), Blocks.OAK_PLANKS);
        BlockPos lit = new BlockPos(3, 3, 3);
        test.setBlock(lit, block("fire_dark"));
        boolean spread = false;
        for (int i = 0; i < 400; i++) {
            if (!test.getBlockState(lit).is(block("fire_dark"))) test.setBlock(lit, block("fire_dark"));
            test.getBlockState(lit).tick(test.getLevel(), test.absolutePos(lit), test.getLevel().random);
            for (int x = 1; x < 6; x++) spread |= x != 3 && test.getBlockState(new BlockPos(x, 3, 3)).is(block("fire_dark"));
        }
        test.assertTrue(spread, "The fire must spread along the planks");
        for (int x = 1; x < 6; x++) test.assertBlockPresent(Blocks.OAK_PLANKS, new BlockPos(x, 2, 3));
        for (BlockPos pos : BlockPos.betweenClosed(0, 2, 0, 7, 7, 7)) test.setBlock(pos, Blocks.AIR);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void applesRipenUnderLeaves(GameTestHelper test) {
        Block apple = block("apple");
        test.assertFalse(apple.defaultBlockState().canSurvive(test.getLevel(), test.absolutePos(AT)), "Apples need leaves");
        test.setBlock(AT.above(), Blocks.OAK_LEAVES.defaultBlockState().setValue(net.minecraft.world.level.block.LeavesBlock.PERSISTENT, true));
        test.assertTrue(apple.defaultBlockState().canSurvive(test.getLevel(), test.absolutePos(AT)), "Apples must hang under leaves");
        test.setBlock(AT, apple);
        for (int i = 0; i < 9; i++) test.getBlockState(AT).tick(test.getLevel(), test.absolutePos(AT), test.getLevel().random);
        test.assertBlockProperty(AT, CropBlock.AGE, 7);
        int sprouts = 0;
        for (int i = 0; i < 300; i++) {
            var got = drops(test, test.getBlockState(AT));
            test.assertTrue(got.stream().filter(s -> s.is(Items.APPLE)).mapToInt(ItemStack::getCount).sum() == 1, "A ripe sprout must give one apple");
            int more = got.stream().filter(s -> s.is(apple.asItem())).mapToInt(ItemStack::getCount).sum();
            test.assertTrue(more <= 3, "Too many sprouts: " + more);
            sprouts += more;
        }
        test.assertTrue(sprouts > 400 && sprouts < 630, "300 ripe sprouts must give about 514 more: " + sprouts);
        var young = drops(test, apple.defaultBlockState());
        test.assertTrue(young.size() == 1 && young.get(0).is(apple.asItem()), "A young sprout must drop itself");
        test.setBlock(AT.above(), Blocks.AIR);
        test.assertBlockPresent(Blocks.AIR, AT);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void magicBeansGrowSurprises(GameTestHelper test) {
        with(test, player -> {
            var seed = BuiltInRegistries.ITEM.get(new ResourceLocation("forge_utilities", "sprout_seed"));
            test.setBlock(AT.below(), Blocks.FARMLAND);
            player.moveTo(test.absolutePos(AT.offset(2, 0, 2)), 0, 0);
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(seed));
            BlockPos soil = test.absolutePos(AT.below());
            player.getMainHandItem().useOn(new UseOnContext(player, InteractionHand.MAIN_HAND,
                new BlockHitResult(soil.getCenter().add(0, 0.45, 0), Direction.UP, soil, false)));
            test.assertBlockPresent(block("sprout"), AT);
            var young = drops(test, test.getBlockState(AT));
            test.assertTrue(young.size() == 1 && young.get(0).is(seed), "A young sprout must return its bean");
            var ripe = block("sprout").defaultBlockState().setValue(CropBlock.AGE, 7);
            var kinds = new java.util.HashSet<net.minecraft.world.item.Item>();
            for (int i = 0; i < 300; i++) {
                var got = drops(test, ripe);
                test.assertTrue(got.stream().mapToInt(ItemStack::getCount).sum() == 2, "A ripe sprout must give two things");
                got.forEach(s -> kinds.add(s.getItem()));
            }
            test.assertTrue(kinds.size() > 30 && !kinds.contains(seed), "The surprises must vary: " + kinds.size());
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void buttonsPressAndOnlyTheLargeOnePowers(GameTestHelper test) {
        with(test, player -> {
            Map.of("button_large", 15, "doorbell_simple", 0).forEach((id, power) -> {
                test.setBlock(AT.below(), Blocks.STONE);
                test.setBlock(AT, block(id).defaultBlockState().setValue(ButtonBlock.FACE, AttachFace.FLOOR));
                BlockPos pos = test.absolutePos(AT);
                test.getBlockState(AT).use(test.getLevel(), player, InteractionHand.MAIN_HAND, new BlockHitResult(pos.getCenter(), Direction.UP, pos, false));
                test.assertBlockProperty(AT, ButtonBlock.POWERED, true);
                test.assertTrue(test.getLevel().getBestNeighborSignal(pos.below()) == power, id + " must give power " + power);
                test.getBlockState(AT).tick(test.getLevel(), pos, test.getLevel().random);
                test.assertBlockProperty(AT, ButtonBlock.POWERED, false);
                test.setBlock(AT, Blocks.AIR);
            });
        });
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void soundproofingMufflesNearbySounds(GameTestHelper test) {
        BlockPos pos = test.absolutePos(AT);
        Consumer<Float> expect = volume -> near(test, SimpleBlocks.muffle(test.getLevel(), pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5, 1), volume, "Wrong volume");
        expect.accept(1f);
        test.setBlock(AT.east(), block("block_soundproofing"));
        expect.accept(0.04f);
        test.setBlock(AT.west(), block("block_soundproofing"));
        expect.accept(0.02f);
        test.setBlock(AT.east(), Blocks.AIR);
        test.setBlock(AT.west(), Blocks.AIR);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void temperedGlassStopsLightAndExplosions(GameTestHelper test) {
        BlockState glass = block("glass_strong").defaultBlockState();
        BlockPos pos = test.absolutePos(AT);
        test.assertTrue(glass.getLightBlock(test.getLevel(), pos) == test.getLevel().getMaxLightLevel(), "No light may pass");
        test.assertFalse(glass.canOcclude(), "The glass must be clear");
        test.assertTrue(glass.getBlock().getExplosionResistance() >= 3600000, "No explosion may break it");
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void simpleBlocksDropThemselvesAndHaveRecipes(GameTestHelper test) {
        int states = 0;
        for (String id : List.of("block_fragile", "block_fragile_auto", "block_fragile_weak", "spikes_iron",
                "spikes_diamond", "block_shears", "fire_dark", "fire_frost", "apple", "sprout", "glass_strong", "button_large",
                "doorbell_simple", "block_soundproofing")) {
            Block block = block(id);
            states += block.getStateDefinition().getPossibleStates().size();
            if (id.startsWith("fire_") || id.equals("sprout")) continue;
            test.assertTrue(test.getLevel().getRecipeManager().byKey(new ResourceLocation("forge_utilities", id)).isPresent(), id + " needs a recipe");
            var got = drops(test, block.defaultBlockState());
            test.assertTrue(got.size() == 1 && got.get(0).is(block.asItem()), id + " must drop itself");
        }
        test.assertTrue(test.getLevel().getRecipeManager().byKey(new ResourceLocation("forge_utilities", "sprout_seed")).isPresent(), "The bean needs a recipe");
        test.assertTrue(states == 350, "The handoff names 350 block states, but there are " + states);
        test.succeed();
    }
}
