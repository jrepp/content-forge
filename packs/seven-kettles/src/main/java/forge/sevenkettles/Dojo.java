package forge.sevenkettles;

import static com.mojang.brigadier.arguments.IntegerArgumentType.getInteger;
import static com.mojang.brigadier.arguments.IntegerArgumentType.integer;
import static com.mojang.brigadier.arguments.StringArgumentType.getString;
import static com.mojang.brigadier.arguments.StringArgumentType.word;
import static net.minecraft.commands.Commands.argument;
import static net.minecraft.commands.Commands.literal;

import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.SharedSuggestionProvider;
import net.minecraft.commands.arguments.EntityArgument;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Difficulty;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.monster.Monster;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameRules;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.AABB;

final class Dojo {
    static final int Y = 72;
    static final int SPACING = 28;
    private static final String LAB = "seven_kettles.lab";
    private static final String BUILT = "seven_kettles_built";
    private static final String BASELINE = "seven_kettles_baseline";
    private static final List<String> POSES = List.of("idle", "walk", "drink", "throw", "signature",
            "break_ward", "hurt", "death", "still_bell", "stitch_dawn", "ascend");
    private static final Map<Integer, Block> FLOOR = Map.of(
            0, Blocks.SPRUCE_PLANKS, 1, Blocks.MOSSY_STONE_BRICKS, 2, Blocks.POLISHED_GRANITE,
            3, Blocks.MUD_BRICKS, 4, Blocks.DEEPSLATE_TILES, 5, Blocks.CUT_COPPER,
            6, Blocks.POLISHED_BASALT, 7, Blocks.POLISHED_BLACKSTONE_BRICKS);

    static void register() {
        if (!Boolean.getBoolean(LAB)) return;
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) -> commands(dispatcher));
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) -> {
            var player = handler.player;
            var world = player.serverLevel();
            if (world == server.overworld() && server.getScoreboard().getObjective(BUILT) != null
                    && player.getY() < Y - 2) {
                player.teleportTo(world, center(1).getX() + .5, Y + .02, 5.5, 180, 4);
            }
        });
    }

    static void registerCounters() {
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(player instanceof ServerPlayer serverPlayer) || !(world instanceof ServerLevel serverWorld)) {
                return InteractionResult.PASS;
            }
            for (CourtWitch witch : serverWorld.getEntitiesOfClass(CourtWitch.class,
                    new AABB(hit.getBlockPos()).inflate(8), CourtWitch::isAlive)) {
                if (witch.isCounterMarker(hit.getBlockPos())) {
                    witch.tryCounter(serverPlayer, hand);
                    return InteractionResult.SUCCESS;
                }
            }
            return InteractionResult.PASS;
        });
    }

    private static void commands(CommandDispatcher<CommandSourceStack> dispatcher) {
        var station = argument("tier", integer(0, 7));
        dispatcher.register(literal("witchdojo").requires(source -> source.hasPermission(2))
                .then(literal("build").executes(context -> build(context.getSource())))
                .then(literal("view").then(station.executes(context -> view(context.getSource(), getInteger(context, "tier")))))
                .then(literal("collision").then(argument("tier", integer(1, 7))
                        .executes(context -> collision(context.getSource(), getInteger(context, "tier")))))
                .then(literal("status").then(argument("tier", integer(1, 7))
                        .executes(context -> status(context.getSource(), getInteger(context, "tier")))))
                .then(literal("reset").then(argument("tier", integer(0, 7))
                        .executes(context -> reset(context.getSource(), getInteger(context, "tier")))))
                .then(literal("kit").then(argument("tier", integer(1, 7))
                        .executes(context -> kit(context.getSource(), getInteger(context, "tier")))))
                .then(literal("gear").executes(context -> gear(context.getSource())))
                .then(literal("claim").executes(context -> claim(context.getSource())))
                .then(literal("reissue").then(argument("tier", integer(1, 6))
                        .executes(context -> reissue(context.getSource(), getInteger(context, "tier")))))
                .then(literal("start").then(argument("tier", integer(1, 7))
                        .executes(context -> spawn(context.getSource(), getInteger(context, "tier"), false, null, 0,
                                List.of(context.getSource().getPlayerOrException())))
                        .then(argument("party", EntityArgument.players()).executes(context ->
                                spawn(context.getSource(), getInteger(context, "tier"), false, null, 0,
                                        List.copyOf(EntityArgument.getPlayers(context, "party")))))))
                .then(literal("practice").then(argument("tier", integer(1, 7))
                        .executes(context -> spawn(context.getSource(), getInteger(context, "tier"), true, null, 0,
                                List.of(context.getSource().getPlayerOrException())))))
                .then(literal("pose").then(argument("tier", integer(1, 7)).then(argument("clip", word())
                        .suggests((context, builder) -> SharedSuggestionProvider.suggest(POSES, builder))
                        .executes(context -> pose(context.getSource(), getInteger(context, "tier"),
                                getString(context, "clip"), 0))
                        .then(argument("tick", integer(0, 80)).executes(context -> pose(context.getSource(),
                                getInteger(context, "tier"), getString(context, "clip"), getInteger(context, "tick")))))))
                .then(literal("fieldguide").then(argument("tier", integer(1, 7)).executes(context -> {
                    Tier tier = Tier.values()[getInteger(context, "tier") - 1];
                    return report(context.getSource(), tier.id + " · " + tier.school + " · " + tier.cue
                            + (tier.counter.isEmpty() ? "" : " · use " + tier.counter));
                })))
                .then(literal("light").then(literal("day").executes(context -> light(context.getSource(), 6000)))
                        .then(literal("night").executes(context -> light(context.getSource(), 18000)))));
    }

    private static BlockPos center(int tier) {
        return new BlockPos(tier * SPACING, Y, 0);
    }

    private static AABB area(int tier) {
        return new AABB(center(tier)).inflate(11, 10, 11);
    }

    private static boolean ready(CommandSourceStack source) {
        if (source.getLevel().dimension() == Level.OVERWORLD
                && source.getServer().getScoreboard().getObjective(BUILT) != null) return true;
        fail(source, "Build the dojo in its dedicated Overworld first.");
        return false;
    }

    private static int build(CommandSourceStack source) {
        ServerLevel world = source.getLevel();
        if (world.dimension() != Level.OVERWORLD || !source.getServer().getWorldData().getLevelName().equals("Seven Kettles Dojo")) {
            return fail(source, "Dojo construction requires the dedicated Seven Kettles Dojo level.");
        }
        var scoreboard = source.getServer().getScoreboard();
        if (scoreboard.getObjective(BUILT) != null) return fail(source, "The dojo is already built.");
        for (int i = -10; i <= 7 * SPACING + 10; i++) {
            for (int z = -10; z <= 14; z++) {
                for (int y = Y - 1; y <= Y + 9; y++) {
                    if (!world.getBlockState(new BlockPos(i, y, z)).isAir()) {
                        return fail(source, "The dojo footprint is obstructed at " + i + " " + y + " " + z);
                    }
                }
            }
        }
        for (int tier = 0; tier <= 7; tier++) {
            BlockPos c = center(tier);
            world.setChunkForced(c.getX() >> 4, 0, true);
            for (int x = -9; x <= 9; x++) {
                for (int z = -9; z <= 9; z++) {
                    boolean edge = Math.abs(x) == 9 || Math.abs(z) == 9;
                    place(world, c.offset(x, -1, z), edge ? Blocks.POLISHED_ANDESITE : FLOOR.get(tier));
                    if (edge && (Math.abs(x) != 9 || Math.abs(z) > 1) && (Math.abs(z) != 9 || Math.abs(x) > 1)) {
                        place(world, c.offset(x, 0, z), Blocks.POLISHED_ANDESITE);
                    }
                }
            }
            for (int x : new int[]{-8, 8}) {
                for (int z : new int[]{-8, 8}) {
                    place(world, c.offset(x, 0, z), Blocks.CHAIN);
                    place(world, c.offset(x, 1, z), Blocks.SOUL_LANTERN);
                }
            }
            place(world, c.offset(0, -1, 2), Blocks.CHISELED_QUARTZ_BLOCK);
            place(world, c.offset(5, 0, 7), Blocks.CRAFTING_TABLE);
            place(world, c.offset(6, 0, 7), Blocks.CAULDRON);
            place(world, c.offset(-6, 0, -5), Blocks.CYAN_STAINED_GLASS);
            place(world, c.offset(-5, 0, -5), Blocks.GLOWSTONE);
            place(world, c.offset(-4, 0, -5), Blocks.OBSIDIAN);
            for (int x = 0; x < SPACING && tier < 7; x++) {
                for (int z = 12; z <= 14; z++) place(world, c.offset(x, -1, z), Blocks.SMOOTH_STONE);
            }
            for (int z = 9; z <= 14; z++) {
                for (int x = -1; x <= 1; x++) place(world, c.offset(x, -1, z), Blocks.SMOOTH_STONE);
            }
        }
        buildHut(world);
        scoreboard.addObjective(BUILT, net.minecraft.world.scores.criteria.ObjectiveCriteria.DUMMY,
                Component.literal("Seven Kettles Dojo"), net.minecraft.world.scores.criteria.ObjectiveCriteria.RenderType.INTEGER, false, null);
        var rules = world.getGameRules();
        rules.getRule(GameRules.RULE_DOMOBSPAWNING).set(false, source.getServer());
        rules.getRule(GameRules.RULE_DAYLIGHT).set(false, source.getServer());
        rules.getRule(GameRules.RULE_WEATHER_CYCLE).set(false, source.getServer());
        rules.getRule(GameRules.RULE_KEEPINVENTORY).set(true, source.getServer());
        rules.getRule(GameRules.RULE_DOFIRETICK).set(false, source.getServer());
        rules.getRule(GameRules.RULE_SPAWN_RADIUS).set(0, source.getServer());
        world.setDefaultSpawnPos(center(1).south(8), 180);
        world.setWeatherParameters(1000000, 0, false, false);
        world.setDayTime(6000);
        baseline(world);
        source.sendSuccess(() -> Component.literal("Seven Kettles Dojo built. Use /witchdojo view 0–7."), true);
        return 1;
    }

    private static void buildHut(ServerLevel world) {
        BlockPos center = center(0);
        for (int x = -4; x <= 4; x++) {
            for (int z = -7; z <= -2; z++) {
                place(world, center.offset(x, 4, z), Blocks.DARK_OAK_SLAB);
                for (int y = 0; y < 4; y++) {
                    if ((Math.abs(x) == 4 || z == -7 || z == -2) && !(x == 0 && z == -2 && y < 2)) {
                        place(world, center.offset(x, y, z), (x == 4 || x == -4) && (z == -7 || z == -2)
                                ? Blocks.SPRUCE_LOG : Blocks.SPRUCE_PLANKS);
                    }
                }
            }
        }
        place(world, center.offset(2, 0, -4), Blocks.CAULDRON);
        place(world, center.offset(-2, 0, -4), Blocks.CRAFTING_TABLE);
    }

    private static void baseline(ServerLevel world) {
        var witch = EntityType.WITCH.create(world);
        witch.addTag(BASELINE);
        witch.setNoAi(true);
        witch.setPersistenceRequired();
        witch.moveTo(.5, Y, .5, 0, 0);
        world.addFreshEntity(witch);
    }

    private static void place(ServerLevel world, BlockPos pos, Block block) {
        world.setBlock(pos, block.defaultBlockState(), Block.UPDATE_CLIENTS);
    }

    private static int view(CommandSourceStack source, int tier) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrException();
        var pos = center(tier);
        float pitch = tier == 7 ? -9 : 4;
        player.teleportTo(source.getLevel(), pos.getX() + .5, Y + .02, tier == 7 ? 8.5 : 5.5, 180, pitch);
        return report(source, tier == 0 ? "Vanilla witch and comparison hut" : Tier.values()[tier - 1].id);
    }

    private static List<CourtWitch> witches(ServerLevel world, int tier) {
        return world.getEntitiesOfClass(CourtWitch.class, area(tier), entity -> !entity.isRemoved());
    }

    private static int status(CommandSourceStack source, int tier) {
        if (!ready(source)) return 0;
        var active = witches(source.getLevel(), tier).stream().filter(CourtWitch::isEncounterActor).toList();
        if (active.isEmpty()) return report(source, "Station idle");
        return report(source, active.get(0).status());
    }

    private static int collision(CommandSourceStack source, int tier) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrException();
        if (player.isSpectator()) return fail(source, "Use an ordinary player collision context.");
        var witches = witches(source.getLevel(), tier).stream().filter(CourtWitch::isEncounterActor).toList();
        if (witches.size() != 1) return fail(source, "The collision probe requires one witch at the station.");
        return report(source, DojoCollision.sample(source.getLevel(), player, witches.get(0), center(tier)));
    }

    private static int reset(CommandSourceStack source, int tier) {
        if (!ready(source)) return 0;
        if (tier == 0) {
            source.getLevel().getEntities((Entity) null, area(0), entity -> entity.getTags().contains(BASELINE))
                    .forEach(Entity::discard);
            baseline(source.getLevel());
        } else {
            witches(source.getLevel(), tier).forEach(Entity::discard);
        }
        return report(source, "Station " + tier + " reset.");
    }

    private static int pose(CommandSourceStack source, int tier, String clip, int tick) throws CommandSyntaxException {
        return spawn(source, tier, true, clip, tick, List.of(source.getPlayerOrException()));
    }

    private static int spawn(CommandSourceStack source, int number, boolean practice, String pose, int tick,
                             List<ServerPlayer> players) {
        if (!ready(source)) return 0;
        ServerLevel world = source.getLevel();
        Tier tier = Tier.values()[number - 1];
        var center = center(number);
        if (world.getDifficulty() == Difficulty.PEACEFUL) return fail(source, "Set difficulty above Peaceful.");
        if (!world.getEntitiesOfClass(Monster.class, area(number), entity -> !entity.isRemoved()).isEmpty()) {
            return fail(source, "Clear or reset this station first.");
        }
        if (!practice && !world.getEntitiesOfClass(CourtWitch.class, new AABB(center).inflate(96), CourtWitch::isAlive).isEmpty()) {
            return fail(source, "A witch is active within 96 blocks.");
        }
        if (players.isEmpty() || players.size() > 4 || players.stream().anyMatch(player ->
                player.level() != world || player.isSpectator() || !player.isAlive()
                        || player.distanceToSqr(center.getX() + .5, Y, .5) > 144)) {
            return fail(source, "Bring one to four active players within twelve blocks of this station.");
        }
        if (!practice && players.stream().anyMatch(player -> !Progress.get(source.getServer()).qualifies(player, tier))) {
            return fail(source, "Each player needs the prior clear and " + tier.counter + ".");
        }
        if (pose != null && (!POSES.contains(pose) || tier != Tier.MIDNIGHT && POSES.indexOf(pose) >= 8)) {
            return fail(source, "That clip is unavailable at this station.");
        }
        Set<UUID> party = players.stream().map(ServerPlayer::getUUID).collect(Collectors.toSet());
        CourtWitch witch = SevenKettles.TYPES.get(tier).create(world);
        witch.moveTo(center.getX() + .5, Y, .5, 0, 0);
        witch.start(party, practice, pose != null);
        if (pose != null) {
            witch.setNoAi(true);
            witch.pose(pose, tick);
        }
        if (!world.addFreshEntity(witch)) return fail(source, "The witch could not enter the station.");
        if (pose != null) source.sendSuccess(() -> Component.literal(
                "Frozen capture pose. Reset the station and use /witchdojo practice " + number + " for live behavior."), false);
        return report(source, witch.status());
    }

    private static int kit(CommandSourceStack source, int number) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var p = source.getPlayerOrException();
        if (!p.isCreative()) return fail(source, "The practice kit requires Creative mode.");
        p.addItem(new ItemStack(Items.DIAMOND_SWORD));
        p.addItem(new ItemStack(Items.BOW));
        p.addItem(new ItemStack(Items.ARROW, 32));
        p.addItem(new ItemStack(Items.COOKED_BEEF, 16));
        if (number > 1) CraftingKit.give(p, Tier.values()[number - 1]);
        return report(source, "Kit provided. The crafting table is behind the viewing spot.");
    }

    private static int gear(CommandSourceStack source) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrException();
        if (!player.isCreative()) return fail(source, "The display set requires Creative mode.");
        SevenKettles.ITEMS.values().forEach(item -> player.addItem(new ItemStack(item)));
        return report(source, "Display set provided.");
    }

    private static int claim(CommandSourceStack source) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        return Progress.get(source.getServer()).claim(source.getPlayerOrException());
    }

    private static int reissue(CommandSourceStack source, int number) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        return Progress.get(source.getServer()).reissue(source.getPlayerOrException(),
                Tier.values()[number - 1], source.getLevel().getDayTime() / 24000)
                ? report(source, "Replacement ready to claim.") : fail(source, "Replacement unavailable.");
    }

    private static int light(CommandSourceStack source, long time) {
        if (!ready(source)) return 0;
        source.getLevel().setDayTime(source.getLevel().getDayTime() / 24000 * 24000 + time);
        source.getLevel().setWeatherParameters(1000000, 0, false, false);
        return report(source, "Dojo light set to " + time);
    }

    private static int report(CommandSourceStack source, String message) {
        source.sendSuccess(() -> Component.literal(message), false);
        return 1;
    }

    private static int fail(CommandSourceStack source, String message) {
        source.sendFailure(Component.literal(message));
        return 0;
    }
}
