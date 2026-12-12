package forge.sevenkettles;

import static com.mojang.brigadier.arguments.IntegerArgumentType.getInteger;
import static com.mojang.brigadier.arguments.IntegerArgumentType.integer;
import static com.mojang.brigadier.arguments.StringArgumentType.getString;
import static com.mojang.brigadier.arguments.StringArgumentType.word;
import static net.minecraft.server.command.CommandManager.argument;
import static net.minecraft.server.command.CommandManager.literal;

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
import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.command.CommandSource;
import net.minecraft.command.argument.EntityArgumentType;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.mob.HostileEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.command.ServerCommandSource;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.world.Difficulty;
import net.minecraft.world.GameRules;
import net.minecraft.world.World;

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
            var world = player.getServerWorld();
            if (world == server.getOverworld() && server.getScoreboard().getNullableObjective(BUILT) != null
                    && player.getY() < Y - 2) {
                player.teleport(world, center(1).getX() + .5, Y + .02, 5.5, 180, 4);
            }
        });
    }

    static void registerCounters() {
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(player instanceof ServerPlayerEntity serverPlayer) || !(world instanceof ServerWorld serverWorld)) {
                return ActionResult.PASS;
            }
            for (CourtWitch witch : serverWorld.getEntitiesByClass(CourtWitch.class,
                    new Box(hit.getBlockPos()).expand(8), CourtWitch::isAlive)) {
                if (witch.isCounterMarker(hit.getBlockPos())) {
                    witch.tryCounter(serverPlayer, hand);
                    return ActionResult.SUCCESS;
                }
            }
            return ActionResult.PASS;
        });
    }

    private static void commands(CommandDispatcher<ServerCommandSource> dispatcher) {
        var station = argument("tier", integer(0, 7));
        dispatcher.register(literal("witchdojo").requires(source -> source.hasPermissionLevel(2))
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
                                List.of(context.getSource().getPlayerOrThrow())))
                        .then(argument("party", EntityArgumentType.players()).executes(context ->
                                spawn(context.getSource(), getInteger(context, "tier"), false, null, 0,
                                        List.copyOf(EntityArgumentType.getPlayers(context, "party")))))))
                .then(literal("practice").then(argument("tier", integer(1, 7))
                        .executes(context -> spawn(context.getSource(), getInteger(context, "tier"), true, null, 0,
                                List.of(context.getSource().getPlayerOrThrow())))))
                .then(literal("pose").then(argument("tier", integer(1, 7)).then(argument("clip", word())
                        .suggests((context, builder) -> CommandSource.suggestMatching(POSES, builder))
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

    private static Box area(int tier) {
        return new Box(center(tier)).expand(11, 10, 11);
    }

    private static boolean ready(ServerCommandSource source) {
        if (source.getWorld().getRegistryKey() == World.OVERWORLD
                && source.getServer().getScoreboard().getNullableObjective(BUILT) != null) return true;
        fail(source, "Build the dojo in its dedicated Overworld first.");
        return false;
    }

    private static int build(ServerCommandSource source) {
        ServerWorld world = source.getWorld();
        if (world.getRegistryKey() != World.OVERWORLD || !source.getServer().getSaveProperties().getLevelName().equals("Seven Kettles Dojo")) {
            return fail(source, "Dojo construction requires the dedicated Seven Kettles Dojo level.");
        }
        var scoreboard = source.getServer().getScoreboard();
        if (scoreboard.getNullableObjective(BUILT) != null) return fail(source, "The dojo is already built.");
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
                    place(world, c.add(x, -1, z), edge ? Blocks.POLISHED_ANDESITE : FLOOR.get(tier));
                    if (edge && (Math.abs(x) != 9 || Math.abs(z) > 1) && (Math.abs(z) != 9 || Math.abs(x) > 1)) {
                        place(world, c.add(x, 0, z), Blocks.POLISHED_ANDESITE);
                    }
                }
            }
            for (int x : new int[]{-8, 8}) {
                for (int z : new int[]{-8, 8}) {
                    place(world, c.add(x, 0, z), Blocks.CHAIN);
                    place(world, c.add(x, 1, z), Blocks.SOUL_LANTERN);
                }
            }
            place(world, c.add(0, -1, 2), Blocks.CHISELED_QUARTZ_BLOCK);
            place(world, c.add(5, 0, 7), Blocks.CRAFTING_TABLE);
            place(world, c.add(6, 0, 7), Blocks.CAULDRON);
            place(world, c.add(-6, 0, -5), Blocks.CYAN_STAINED_GLASS);
            place(world, c.add(-5, 0, -5), Blocks.GLOWSTONE);
            place(world, c.add(-4, 0, -5), Blocks.OBSIDIAN);
            for (int x = 0; x < SPACING && tier < 7; x++) {
                for (int z = 12; z <= 14; z++) place(world, c.add(x, -1, z), Blocks.SMOOTH_STONE);
            }
            for (int z = 9; z <= 14; z++) {
                for (int x = -1; x <= 1; x++) place(world, c.add(x, -1, z), Blocks.SMOOTH_STONE);
            }
        }
        buildHut(world);
        scoreboard.addObjective(BUILT, net.minecraft.scoreboard.ScoreboardCriterion.DUMMY,
                Text.literal("Seven Kettles Dojo"), net.minecraft.scoreboard.ScoreboardCriterion.RenderType.INTEGER, false, null);
        var rules = world.getGameRules();
        rules.get(GameRules.DO_MOB_SPAWNING).set(false, source.getServer());
        rules.get(GameRules.DO_DAYLIGHT_CYCLE).set(false, source.getServer());
        rules.get(GameRules.DO_WEATHER_CYCLE).set(false, source.getServer());
        rules.get(GameRules.KEEP_INVENTORY).set(true, source.getServer());
        rules.get(GameRules.DO_FIRE_TICK).set(false, source.getServer());
        rules.get(GameRules.SPAWN_RADIUS).set(0, source.getServer());
        world.setSpawnPos(center(1).south(8), 180);
        world.setWeather(1000000, 0, false, false);
        world.setTimeOfDay(6000);
        baseline(world);
        source.sendFeedback(() -> Text.literal("Seven Kettles Dojo built. Use /witchdojo view 0–7."), true);
        return 1;
    }

    private static void buildHut(ServerWorld world) {
        BlockPos center = center(0);
        for (int x = -4; x <= 4; x++) {
            for (int z = -7; z <= -2; z++) {
                place(world, center.add(x, 4, z), Blocks.DARK_OAK_SLAB);
                for (int y = 0; y < 4; y++) {
                    if ((Math.abs(x) == 4 || z == -7 || z == -2) && !(x == 0 && z == -2 && y < 2)) {
                        place(world, center.add(x, y, z), (x == 4 || x == -4) && (z == -7 || z == -2)
                                ? Blocks.SPRUCE_LOG : Blocks.SPRUCE_PLANKS);
                    }
                }
            }
        }
        place(world, center.add(2, 0, -4), Blocks.CAULDRON);
        place(world, center.add(-2, 0, -4), Blocks.CRAFTING_TABLE);
    }

    private static void baseline(ServerWorld world) {
        var witch = EntityType.WITCH.create(world);
        witch.addCommandTag(BASELINE);
        witch.setAiDisabled(true);
        witch.setPersistent();
        witch.refreshPositionAndAngles(.5, Y, .5, 0, 0);
        world.spawnEntity(witch);
    }

    private static void place(ServerWorld world, BlockPos pos, Block block) {
        world.setBlockState(pos, block.getDefaultState(), Block.NOTIFY_LISTENERS);
    }

    private static int view(ServerCommandSource source, int tier) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrThrow();
        var pos = center(tier);
        float pitch = tier == 7 ? -9 : 4;
        player.teleport(source.getWorld(), pos.getX() + .5, Y + .02, tier == 7 ? 8.5 : 5.5, 180, pitch);
        return report(source, tier == 0 ? "Vanilla witch and comparison hut" : Tier.values()[tier - 1].id);
    }

    private static List<CourtWitch> witches(ServerWorld world, int tier) {
        return world.getEntitiesByClass(CourtWitch.class, area(tier), entity -> !entity.isRemoved());
    }

    private static int status(ServerCommandSource source, int tier) {
        if (!ready(source)) return 0;
        var active = witches(source.getWorld(), tier).stream().filter(CourtWitch::isEncounterActor).toList();
        if (active.isEmpty()) return report(source, "Station idle");
        return report(source, active.get(0).status());
    }

    private static int collision(ServerCommandSource source, int tier) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrThrow();
        if (player.isSpectator()) return fail(source, "Use an ordinary player collision context.");
        var witches = witches(source.getWorld(), tier).stream().filter(CourtWitch::isEncounterActor).toList();
        if (witches.size() != 1) return fail(source, "The collision probe requires one witch at the station.");
        return report(source, DojoCollision.sample(source.getWorld(), player, witches.get(0), center(tier)));
    }

    private static int reset(ServerCommandSource source, int tier) {
        if (!ready(source)) return 0;
        if (tier == 0) {
            source.getWorld().getOtherEntities(null, area(0), entity -> entity.getCommandTags().contains(BASELINE))
                    .forEach(Entity::discard);
            baseline(source.getWorld());
        } else {
            witches(source.getWorld(), tier).forEach(Entity::discard);
        }
        return report(source, "Station " + tier + " reset.");
    }

    private static int pose(ServerCommandSource source, int tier, String clip, int tick) throws CommandSyntaxException {
        return spawn(source, tier, true, clip, tick, List.of(source.getPlayerOrThrow()));
    }

    private static int spawn(ServerCommandSource source, int number, boolean practice, String pose, int tick,
                             List<ServerPlayerEntity> players) {
        if (!ready(source)) return 0;
        ServerWorld world = source.getWorld();
        Tier tier = Tier.values()[number - 1];
        var center = center(number);
        if (world.getDifficulty() == Difficulty.PEACEFUL) return fail(source, "Set difficulty above Peaceful.");
        if (!world.getEntitiesByClass(HostileEntity.class, area(number), entity -> !entity.isRemoved()).isEmpty()) {
            return fail(source, "Clear or reset this station first.");
        }
        if (!practice && !world.getEntitiesByClass(CourtWitch.class, new Box(center).expand(96), CourtWitch::isAlive).isEmpty()) {
            return fail(source, "A witch is active within 96 blocks.");
        }
        if (players.isEmpty() || players.size() > 4 || players.stream().anyMatch(player ->
                player.getWorld() != world || player.isSpectator() || !player.isAlive()
                        || player.squaredDistanceTo(center.getX() + .5, Y, .5) > 144)) {
            return fail(source, "Bring one to four active players within twelve blocks of this station.");
        }
        if (!practice && players.stream().anyMatch(player -> !Progress.get(source.getServer()).qualifies(player, tier))) {
            return fail(source, "Each player needs the prior clear and " + tier.counter + ".");
        }
        if (pose != null && (!POSES.contains(pose) || tier != Tier.MIDNIGHT && POSES.indexOf(pose) >= 8)) {
            return fail(source, "That clip is unavailable at this station.");
        }
        Set<UUID> party = players.stream().map(ServerPlayerEntity::getUuid).collect(Collectors.toSet());
        CourtWitch witch = SevenKettles.TYPES.get(tier).create(world);
        witch.refreshPositionAndAngles(center.getX() + .5, Y, .5, 0, 0);
        witch.start(party, practice, pose != null);
        if (pose != null) {
            witch.setAiDisabled(true);
            witch.pose(pose, tick);
        }
        if (!world.spawnEntity(witch)) return fail(source, "The witch could not enter the station.");
        if (pose != null) source.sendFeedback(() -> Text.literal(
                "Frozen capture pose. Reset the station and use /witchdojo practice " + number + " for live behavior."), false);
        return report(source, witch.status());
    }

    private static int kit(ServerCommandSource source, int number) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var p = source.getPlayerOrThrow();
        if (!p.isCreative()) return fail(source, "The practice kit requires Creative mode.");
        p.giveItemStack(new ItemStack(Items.DIAMOND_SWORD));
        p.giveItemStack(new ItemStack(Items.BOW));
        p.giveItemStack(new ItemStack(Items.ARROW, 32));
        p.giveItemStack(new ItemStack(Items.COOKED_BEEF, 16));
        if (number > 1) CraftingKit.give(p, Tier.values()[number - 1]);
        return report(source, "Kit provided. The crafting table is behind the viewing spot.");
    }

    private static int gear(ServerCommandSource source) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        var player = source.getPlayerOrThrow();
        if (!player.isCreative()) return fail(source, "The display set requires Creative mode.");
        SevenKettles.ITEMS.values().forEach(item -> player.giveItemStack(new ItemStack(item)));
        return report(source, "Display set provided.");
    }

    private static int claim(ServerCommandSource source) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        return Progress.get(source.getServer()).claim(source.getPlayerOrThrow());
    }

    private static int reissue(ServerCommandSource source, int number) throws CommandSyntaxException {
        if (!ready(source)) return 0;
        return Progress.get(source.getServer()).reissue(source.getPlayerOrThrow(),
                Tier.values()[number - 1], source.getWorld().getTimeOfDay() / 24000)
                ? report(source, "Replacement ready to claim.") : fail(source, "Replacement unavailable.");
    }

    private static int light(ServerCommandSource source, long time) {
        if (!ready(source)) return 0;
        source.getWorld().setTimeOfDay(source.getWorld().getTimeOfDay() / 24000 * 24000 + time);
        source.getWorld().setWeather(1000000, 0, false, false);
        return report(source, "Dojo light set to " + time);
    }

    private static int report(ServerCommandSource source, String message) {
        source.sendFeedback(() -> Text.literal(message), false);
        return 1;
    }

    private static int fail(ServerCommandSource source, String message) {
        source.sendError(Text.literal(message));
        return 0;
    }
}
