// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.mojang.brigadier.arguments.IntegerArgumentType;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.builder.LiteralArgumentBuilder;
import com.mojang.brigadier.context.CommandContext;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import forge.bridge.Hunt.Kind;
import forge.bridge.Hunt.Subject;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.Consumer;
import java.util.function.Function;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.fabricmc.fabric.api.event.player.UseEntityCallback;
import net.fabricmc.fabric.api.event.player.UseItemCallback;
import net.fabricmc.fabric.api.networking.v1.PacketByteBufs;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.ChatFormatting;
import net.minecraft.SharedConstants;
import net.minecraft.Util;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.datafix.DataFixTypes;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.saveddata.SavedData;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.level.storage.loot.parameters.LootContextParamSets;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Connects players and Content Forge. Requests run on a thread of their own, everything else on the server's. */
public final class Bridge implements ModInitializer {
    private static final Logger LOG = LoggerFactory.getLogger("forge_bridge");
    private static final String GUN = "forge_bridge_gun";
    private static final ResourceLocation PICTURE = new ResourceLocation("forge_bridge", "picture");
    private static final long PICTURE_WAIT = 20_000, POLL = 60_000, LONGEST_WAIT = 15 * 60_000;

    private static MinecraftServer server;
    private static Hunt hunt;
    private static Board board = Board.EMPTY;
    /** The last scene of each player. */
    private static final Map<UUID, Scene> scenes = new HashMap<>();
    private static Link link;
    private static ExecutorService thread;
    private static boolean busy;
    private static long nextPoll, wait, retry;
    private static String state = "not set up";

    @Override public void onInitialize() {
        ServerLifecycleEvents.SERVER_STARTED.register(Bridge::start);
        ServerLifecycleEvents.SERVER_STOPPING.register(s -> disconnect("stopped"));
        ServerTickEvents.END_SERVER_TICK.register(s -> { if (s.getTickCount() % 20 == 0) step(System.currentTimeMillis()); });
        ServerPlayConnectionEvents.DISCONNECT.register((handler, s) -> scenes.remove(handler.player.getUUID()));
        ServerPlayNetworking.registerGlobalReceiver(PICTURE, (s, player, handler, in, sender) -> {
            if (in.readableBytes() > Picture.PART + 32) return;
            var id = in.readUUID();
            int part = in.readVarInt(), parts = in.readVarInt();
            var bytes = new byte[in.readableBytes()];
            in.readBytes(bytes);
            s.execute(() -> part(player, id, part, parts, bytes));
        });
        ServerPlayConnectionEvents.JOIN.register((handler, sender, s) -> welcome(handler.player));
        UseItemCallback.EVENT.register((player, level, hand) -> {
            var stack = player.getItemInHand(hand);
            return use(player, hand) == InteractionResult.PASS ? InteractionResultHolder.pass(stack) : InteractionResultHolder.success(stack);
        });
        UseBlockCallback.EVENT.register((player, level, hand, hit) -> use(player, hand));
        UseEntityCallback.EVENT.register((player, level, hand, entity, hit) -> use(player, hand));
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) -> {
            dispatcher.register(bug());
            dispatcher.register(Commands.literal("forge").executes(c -> {
                BoardPanel.open(c.getSource().getPlayerOrException());
                return 1;
            }).then(Commands.literal("content").requires(s -> s.hasPermission(3)).executes(Bridge::content))
              .then(Commands.literal("fetch").requires(s -> s.hasPermission(3)).then(Commands.argument("pack", StringArgumentType.word()).executes(Bridge::fetch))));
        });
    }

    static Hunt hunt() { return hunt; }
    static Board board() { return board; }
    static Hunt.Hunter hunter(ServerPlayer player) { return hunt.hunter(player.getStringUUID(), player.getGameProfile().getName()); }

    // Commands

    private interface Act { void on(ServerPlayer player) throws CommandSyntaxException; }
    private static com.mojang.brigadier.Command<CommandSourceStack> act(Act act) {
        return c -> {
            act.on(c.getSource().getPlayerOrException());
            return 1;
        };
    }

    private static LiteralArgumentBuilder<CommandSourceStack> bug() {
        var bug = Commands.literal("bug").executes(act(Bridge::ask));
        var held = Commands.literal("held");
        for (var kind : Kind.values()) {
            bug.then(kind(kind, scene -> scene.seen));
            held.then(kind(kind, scene -> scene.held));
        }
        return bug.then(held)
            .then(Commands.literal("gun").executes(act(Bridge::gun)))
            .then(Commands.literal("mine").executes(act(Bridge::mine)))
            .then(Commands.literal("top").executes(c -> {
                var best = hunt.best(10);
                say(c, best.isEmpty() ? "Nobody has points yet." : "Best hunters");
                for (var hunter : best) say(c, hunter.points + "  " + hunter.name + ", " + Hunt.rank(hunter.points));
                return 1;
            }))
            .then(Commands.literal("say").then(Commands.argument("number", IntegerArgumentType.integer(1)).then(Commands.argument("text", StringArgumentType.greedyString()).executes(c -> {
                var player = c.getSource().getPlayerOrException();
                var report = hunt.report(IntegerArgumentType.getInteger(c, "number")).filter(r -> r.player.equals(player.getStringUUID())).orElse(null);
                if (report == null) say(c, "That is not one of your reports.");
                else if (hunt.describe(report, StringArgumentType.getString(c, "text"), System.currentTimeMillis())) say(c, "Added to report " + report.number + ".");
                else say(c, "Report " + report.number + " was already sent.");
                return 1;
            }))))
            .then(Commands.literal("goto").requires(s -> s.hasPermission(2)).then(Commands.argument("number", IntegerArgumentType.integer(1)).executes(c -> {
                var player = c.getSource().getPlayerOrException();
                var report = hunt.report(IntegerArgumentType.getInteger(c, "number")).orElse(null);
                var key = report == null ? null : ResourceLocation.tryParse(report.place.dimension());
                var level = key == null ? null : c.getSource().getServer().getLevel(ResourceKey.create(Registries.DIMENSION, key));
                if (level == null) {
                    say(c, "There is no such report or place.");
                    return 0;
                }
                player.teleportTo(level, report.place.x(), report.place.y(), report.place.z(), report.place.yaw(), report.place.pitch());
                say(c, report.kind.title + ": " + name(report.subject) + (report.text.isEmpty() ? "" : ". " + report.text));
                return 1;
            })))
            .then(Commands.literal("status").requires(s -> s.hasPermission(2)).executes(c -> {
                say(c, "Content Forge: " + state + ". Reports waiting: " + hunt.waiting());
                return 1;
            }));
    }

    private static LiteralArgumentBuilder<CommandSourceStack> kind(Kind kind, Function<Scene, Subject> subject) {
        return Commands.literal(kind.id()).executes(act(p -> report(p, kind, subject, "", true)))
            .then(Commands.argument("text", StringArgumentType.greedyString()).executes(c -> {
                report(c.getSource().getPlayerOrException(), kind, subject, StringArgumentType.getString(c, "text"), false);
                return 1;
            }));
    }
    private static void report(ServerPlayer player, Kind kind, Function<Scene, Subject> subject, String text, boolean draft) {
        var scene = scene(player);
        if (scene == null) line(player, "One at a time, please.", ChatFormatting.RED);
        else report(player, kind, subject.apply(scene), scene, text, draft);
    }

    private static void say(CommandContext<CommandSourceStack> c, String text) { c.getSource().sendSuccess(() -> Component.literal(text), false); }

    private static void mine(ServerPlayer player) {
        deliver(player);
        var hunter = hunter(player);
        line(player, Hunt.rank(hunter.points) + ", " + hunter.points + " points", ChatFormatting.GOLD);
        for (var report : hunt.reports(player.getStringUUID()).stream().limit(10).toList()) {
            line(player, report.number + "  " + name(report.subject) + ": " + report.kind.title + ", " + report.status + (report.note.isEmpty() ? "" : ". " + report.note), ChatFormatting.GRAY);
        }
    }

    // Reports

    private static InteractionResult use(Player player, InteractionHand hand) {
        // Some clients go on with the other hand, which would open the block behind the menu
        boolean gun = isGun(player.getItemInHand(hand)) || hand == InteractionHand.OFF_HAND && isGun(player.getMainHandItem());
        if (player.isSpectator() || !gun) return InteractionResult.PASS;
        ask(player);
        return InteractionResult.SUCCESS;
    }
    private static void ask(Player player) {
        if (!(player instanceof ServerPlayer p) || p.containerMenu instanceof BugPanel) return;
        var scene = scene(p);
        if (scene != null) BugPanel.open(p, scene);
    }

    static boolean isGun(ItemStack stack) { return stack.is(Items.SPYGLASS) && stack.hasTag() && stack.getTag().getBoolean(GUN); }
    static void gun(ServerPlayer player) {
        if (player.getInventory().items.stream().anyMatch(Bridge::isGun) || isGun(player.getOffhandItem())) {
            line(player, "You already have a Bug Gun.", ChatFormatting.GRAY);
            return;
        }
        var gun = new ItemStack(Items.SPYGLASS);
        gun.getOrCreateTag().putBoolean(GUN, true);
        gun.setHoverName(Panel.text("Bug Gun", ChatFormatting.GREEN));
        if (!player.getInventory().add(gun)) line(player, "Make room in your inventory first.", ChatFormatting.RED);
    }

    /** Takes everything in at once, and asks the client for a picture. Null if the last time was just now. */
    private static Scene scene(ServerPlayer player) {
        long now = System.currentTimeMillis();
        var last = scenes.get(player.getUUID());
        if (last != null && now - last.at < 1000) return null;
        var scene = new Scene(player, now);
        scenes.put(player.getUUID(), scene);
        if (ServerPlayNetworking.canSend(player, PICTURE)) {
            var ask = PacketByteBufs.create();
            ask.writeVarInt(Link.CONTRACT);
            ask.writeUUID(scene.id);
            ask.writeVarInt(Picture.MOST);
            ServerPlayNetworking.send(player, PICTURE, ask);
        }
        return scene;
    }
    /** The menu was closed. Without a report nothing of it is kept. */
    static void forget(Scene scene) { if (scene.report == null) scenes.values().remove(scene); }

    /** One part of a picture. Only for the scene that was asked for, and not for long. */
    static void part(ServerPlayer player, UUID id, int part, int parts, byte[] bytes) {
        var scene = scenes.get(player.getUUID());
        if (scene == null || !scene.id.equals(id) || scene.picture != null || System.currentTimeMillis() - scene.at > PICTURE_WAIT) return;
        try {
            if (!scene.parts.add(part, parts, bytes)) return;
            scene.picture = scene.parts.picture();
            if (scene.report != null) evidence(scene);
        } catch (IllegalArgumentException e) {
            LOG.warn("A picture was left out: {}", e.getMessage());
            if (scene.report != null) scene.report.hold = 0;
            scenes.values().remove(scene);
        }
    }

    // What belongs to a report waits in files next to the world, as it is too large to save with the rest.
    private static Path folder() { return server.getWorldPath(LevelResource.ROOT).resolve("forge_bridge"); }
    private static Path file(String report, String what) { return folder().resolve(report + what); }

    /** Writes the scene, and the picture once it is there. */
    private static void evidence(Scene scene) {
        var report = scene.report;
        if (report.sent || report.sending) return;
        try {
            Files.createDirectories(folder());
            if (scene.picture != null) Files.write(file(report.id, ".picture"), scene.picture.bytes());
            Files.writeString(file(report.id, ".json"), scene.json(report.subject).toString());
        } catch (IOException e) {
            LOG.error("The scene of report {} cannot be saved", report.number, e);
        }
        if (scene.picture == null) return;
        report.hold = 0;
        scenes.values().remove(scene);
    }
    private static JsonObject scene(Hunt.Report report) {
        try {
            var file = file(report.id, ".json");
            return Files.exists(file) ? JsonParser.parseString(Files.readString(file)).getAsJsonObject() : null;
        } catch (IOException | JsonParseException | IllegalStateException e) {
            return null;
        }
    }
    private static Picture picture(Hunt.Report report) {
        try {
            var file = file(report.id, ".picture");
            if (!Files.exists(file)) return null;
            var bytes = Files.readAllBytes(file);
            return Picture.type(bytes) == null ? null : new Picture(new JsonObject(), Picture.type(bytes), bytes);
        } catch (IOException e) {
            return null;
        }
    }
    private static void clean(Hunt.Report report) {
        for (var what : List.of(".json", ".picture")) {
            try {
                Files.deleteIfExists(file(report.id, what));
            } catch (IOException e) {
                LOG.warn("{} cannot be deleted", file(report.id, what));
            }
        }
    }

    /** The name that players know. A server without the language of a mod shows the id. */
    static String name(Subject subject) {
        var id = ResourceLocation.tryParse(subject.id());
        if (id == null || subject.type().equals("none")) return "General";
        var key = Util.makeDescriptionId(subject.type(), id);
        var name = Component.translatable(key).getString();
        return name.equals(key) ? subject.id() : name;
    }

    static void report(ServerPlayer player, Kind kind, Subject subject, Scene scene, String text, boolean draft) {
        long now = System.currentTimeMillis();
        var who = player.getStringUUID();
        var refusal = hunt.refuses(who, kind, subject, now);
        if (refusal != null) {
            line(player, refusal, ChatFormatting.RED);
            forget(scene);
            return;
        }
        hunter(player);
        boolean focus = board.inFocus(subject, Instant.now());
        var report = hunt.add(who, kind, subject, scene.place, text, focus, draft, now);
        if (kind != Kind.IDEA) {
            scene.report = report;
            if (scene.picture == null && ServerPlayNetworking.canSend(player, PICTURE)) report.hold = scene.at + PICTURE_WAIT;
            evidence(scene);
        }
        player.playNotifySound(SoundEvents.BOOK_PAGE_TURN, SoundSource.PLAYERS, 1, 1);
        var message = Component.literal("Report " + report.number + ": " + name(subject) + ", " + kind.title + ". Thank you!" + (focus ? " It counts double." : "")).withStyle(ChatFormatting.GREEN);
        if (draft) {
            message.append(Component.literal(" [Add words]").withStyle(s -> s.withColor(ChatFormatting.AQUA)
                .withClickEvent(new ClickEvent(ClickEvent.Action.SUGGEST_COMMAND, "/bug say " + report.number + " "))));
        }
        player.sendSystemMessage(message);
    }

    // News and rewards

    private static void line(ServerPlayer player, String text, ChatFormatting color) { player.sendSystemMessage(Component.literal(text).withStyle(color)); }

    private static void welcome(ServerPlayer player) {
        if (hunt == null) return;
        if (!board.motd().isEmpty()) line(player, board.motd(), ChatFormatting.GOLD);
        var focus = board.focus(Instant.now());
        if (!focus.isEmpty()) {
            player.sendSystemMessage(Component.literal("Needs testing: " + String.join(", ", focus.stream().map(Board.Focus::title).toList()) + ". ").withStyle(ChatFormatting.GRAY)
                .append(Component.literal("[Show]").withStyle(s -> s.withColor(ChatFormatting.AQUA).withClickEvent(new ClickEvent(ClickEvent.Action.RUN_COMMAND, "/forge")))));
        }
        deliver(player);
    }

    /** Shows news and gives the rewards that fit. The others wait. */
    private static void deliver(ServerPlayer player) {
        var hunter = hunter(player);
        hunter.news.forEach(news -> line(player, news, ChatFormatting.AQUA));
        hunter.news.clear();
        while (!hunter.prizes.isEmpty()) {
            var prize = hunter.prizes.get(0);
            var items = loot(player, prize);
            var copy = new SimpleContainer(player.getInventory().items.size());
            for (int slot = 0; slot < copy.getContainerSize(); slot++) copy.setItem(slot, player.getInventory().items.get(slot).copy());
            if (!items.stream().allMatch(stack -> copy.addItem(stack.copy()).isEmpty())) {
                line(player, "A reward is waiting. Make room and use /bug mine.", ChatFormatting.GOLD);
                return;
            }
            hunter.prizes.remove(0);
            items.forEach(player.getInventory()::add);
            player.playNotifySound(SoundEvents.PLAYER_LEVELUP, SoundSource.PLAYERS, 0.6f, 1.2f);
        }
    }

    private static List<ItemStack> loot(ServerPlayer player, String prize) {
        var table = player.server.getLootData().getLootTable(new ResourceLocation("forge_bridge", prize.substring(0, prize.indexOf('/'))));
        var params = new LootParams.Builder(player.serverLevel()).withParameter(LootContextParams.ORIGIN, player.position())
            .withParameter(LootContextParams.THIS_ENTITY, player).create(LootContextParamSets.CHEST);
        // The same roll each time, so that a full inventory is no way to try again.
        long seed = player.getUUID().getLeastSignificantBits() ^ prize.hashCode() * 0x9E3779B97F4A7C15L;
        var items = new java.util.ArrayList<ItemStack>();
        table.getRandomItems(params, seed == 0 ? 1 : seed, items::add);
        return items;
    }

    // Content Forge

    private static void start(MinecraftServer s) {
        server = s;
        hunt = s.overworld().getDataStorage().computeIfAbsent(Store.FACTORY, "forge_bridge").hunt;
        board = Board.EMPTY;
        scenes.clear();
        // Of reports that were sent just before a crash
        try (var files = Files.isDirectory(folder()) ? Files.list(folder()) : java.util.stream.Stream.<Path>empty()) {
            for (var file : files.toList()) {
                var name = file.getFileName().toString();
                if (name.matches("[0-9a-f-]{36}\\.(json|picture)") && !hunt.waits(name.substring(0, 36))) Files.deleteIfExists(file);
            }
        } catch (IOException e) {
            LOG.warn("Old files in {} cannot be deleted", folder());
        }
        var file = FabricLoader.getInstance().getConfigDir().resolve("forge_bridge.json");
        try {
            if (Files.notExists(file)) {
                Files.createDirectories(file.getParent());
                Files.createFile(file);
                // It will hold a secret
                if (file.getFileSystem().supportedFileAttributeViews().contains("posix")) Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
                Files.writeString(file, "{\n  \"url\": \"\",\n  \"token\": \"\"\n}\n");
            }
            var config = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
            var url = Board.text(config, "url", 300);
            if (url.isEmpty()) LOG.info("Not connected. Put the address and token of Content Forge in {}", file);
            else connect(new Link(url, Board.text(config, "token", 500)));
        } catch (IOException | JsonParseException | IllegalStateException e) {
            state = "config/forge_bridge.json cannot be read";
            LOG.error("{} cannot be read", file);
        } catch (IllegalArgumentException e) {
            state = "config/forge_bridge.json is wrong: " + e.getMessage();
            LOG.error("{} is wrong: {}", file, e.getMessage());
        }
    }

    static void connect(Link to) {
        disconnect("connecting");
        link = to;
        thread = Executors.newSingleThreadExecutor(task -> {
            var t = new Thread(task, "Content Forge");
            t.setDaemon(true);
            return t;
        });
        nextPoll = retry = wait = 0;
    }
    static void disconnect(String why) {
        if (thread != null) thread.shutdownNow();
        thread = null;
        link = null;
        busy = false;
        state = why;
    }
    /** Asks for news at the next step instead of after a minute. */
    static void hurry() { nextPoll = retry = 0; }

    private interface Job<T> { T run() throws IOException, InterruptedException; }

    /** Runs a request away from the server's thread, and what follows on it. Only one at a time. */
    private static <T> void request(Job<T> job, Consumer<T> done, Consumer<Exception> failed) {
        busy = true;
        var in = server;
        var by = thread;
        try {
            by.execute(() -> {
                T result = null;
                Exception error = null;
                try {
                    result = job.run();
                } catch (InterruptedException e) {
                    return;
                } catch (IOException | RuntimeException e) {
                    error = e;
                }
                var value = result;
                var problem = error;
                in.execute(() -> {
                    if (by != thread) return; // disconnected since
                    busy = false;
                    if (problem == null) done.accept(value);
                    else failed.accept(problem);
                });
            });
        } catch (RejectedExecutionException e) {
            busy = false;
        }
    }

    private record News(Link.Updates updates, Board board) {}

    private static void step(long now) {
        if (link == null || busy || now < retry) return;
        var to = link;
        var due = hunt.due(now).orElse(null);
        if (due != null) {
            due.sending = true;
            var mods = new TreeMap<String, String>();
            FabricLoader.getInstance().getModContainer(due.subject.namespace()).ifPresent(mod -> mods.put(due.subject.namespace(), mod.getMetadata().getVersion().getFriendlyString()));
            var picture = picture(due);
            var body = Link.body(due, hunt.reporter(due.player), SharedConstants.getCurrentVersion().getName(), mods, scene(due), picture);
            request(() -> {
                to.report(body);
                return picture == null || to.picture(due.id, picture);
            }, ok -> {
                due.sending = false;
                due.sent = true;
                if (!ok) LOG.warn("The picture of report {} was refused", due.number);
                clean(due);
                worked();
            }, error -> {
                due.sending = false;
                if (error instanceof Link.Refused) {
                    LOG.warn("Report {} was refused", due.number);
                    hunt.refused(due);
                    clean(due);
                    online(due.player);
                } else failed(error);
            });
        } else if (now >= nextPoll) {
            var cursor = hunt.cursor;
            request(() -> new News(to.updates(cursor), to.board()), news -> {
                worked();
                hunt.cursor = news.updates().cursor();
                for (var update : news.updates().reports()) hunt.update(update).ifPresent(Bridge::online);
                if (news.board() != null) board = news.board();
                boolean more = !news.updates().reports().isEmpty() && !hunt.cursor.equals(cursor);
                nextPoll = more ? 0 : System.currentTimeMillis() + POLL;
            }, Bridge::failed);
        }
    }

    private static void online(String player) {
        var there = server.getPlayerList().getPlayer(UUID.fromString(player));
        if (there != null) deliver(there);
    }

    private static void worked() {
        if (!state.equals("connected")) LOG.info("Connected to Content Forge");
        state = "connected";
        wait = 0;
    }
    private static void failed(Exception error) {
        var problem = String.valueOf(error.getMessage());
        if (!state.equals(problem)) LOG.warn("Reports wait here: {}", problem);
        state = problem;
        wait = Math.min(LONGEST_WAIT, Math.max(5_000, wait * 2));
        retry = System.currentTimeMillis() + wait;
    }

    private static boolean ready(CommandContext<CommandSourceStack> c) {
        if (link != null && !busy) return true;
        say(c, link == null ? "Content Forge: " + state : "Busy. Try again in a moment.");
        return false;
    }
    private static int content(CommandContext<CommandSourceStack> c) {
        if (!ready(c)) return 0;
        var to = link;
        request(to::content, packs -> {
            say(c, packs.isEmpty() ? "Nothing is released yet." : "Released content. Get one with /forge fetch <id>");
            for (var pack : packs) say(c, pack.id() + " " + pack.version() + ", " + pack.type() + ", " + (pack.size() >> 10) + " kB");
        }, error -> say(c, "Content Forge: " + error.getMessage()));
        return 1;
    }

    /** Saves a file for the operator, who decides what to do with it. Nothing is loaded. */
    private static int fetch(CommandContext<CommandSourceStack> c) {
        if (!ready(c)) return 0;
        var id = StringArgumentType.getString(c, "pack");
        var to = link;
        Path folder = FabricLoader.getInstance().getGameDir().resolve("forge_bridge");
        request(() -> {
            var pack = to.content().stream().filter(p -> p.id().equals(id)).findFirst().orElseThrow(() -> new IOException("there is no " + id));
            var bytes = to.download(pack);
            Files.createDirectories(folder);
            var file = folder.resolve(pack.id() + "-" + pack.version() + (pack.type().equals("mod") ? ".jar" : ".zip"));
            var part = Files.createTempFile(folder, "part", null);
            try {
                Files.write(part, bytes);
                Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(part);
            }
            return file.getFileName().toString();
        }, name -> say(c, "Saved as forge_bridge/" + name + ", and its hash is right. Install it when you are ready."), error -> say(c, "Content Forge: " + error.getMessage()));
        return 1;
    }

    /** Saved with the world, so that reports, points and inventories are always from about the same time. */
    static final class Store extends SavedData {
        static final Factory<Store> FACTORY = new Factory<>(() -> new Store(Hunt.create(SecureRandom.getSeed(32))), Store::read, DataFixTypes.LEVEL);
        final Hunt hunt;

        Store(Hunt hunt) { this.hunt = hunt; }
        static Store read(CompoundTag tag) { return new Store(Hunt.CODEC.parse(NbtOps.INSTANCE, tag.get("hunt")).getOrThrow(false, LOG::error)); }
        @Override public CompoundTag save(CompoundTag tag) {
            tag.put("hunt", Hunt.CODEC.encodeStart(NbtOps.INSTANCE, hunt).getOrThrow(false, LOG::error));
            return tag;
        }
        @Override public boolean isDirty() { return true; }
    }
}
