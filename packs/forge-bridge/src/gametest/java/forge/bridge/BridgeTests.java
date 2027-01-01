// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.FurnaceMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.saveddata.SavedData;
import net.minecraft.world.phys.BlockHitResult;

/** Plays a whole hunt against a small Content Forge in this process. */
public final class BridgeTests implements FabricGameTest {
    private static final int VISUAL = 11, OTHER = 22;

    private static ServerPlayer player(GameTestHelper test) {
        var player = test.makeMockServerPlayerInLevel();
        player.setGameMode(GameType.SURVIVAL);
        player.getInventory().clearContent();
        var feet = test.absolutePos(new BlockPos(1, 1, 1));
        player.teleportTo(test.getLevel(), feet.getX() + 0.5, feet.getY(), feet.getZ() + 0.5, 0, 0);
        return player;
    }
    private static void leave(GameTestHelper test, ServerPlayer player) { test.getLevel().getServer().getPlayerList().remove(player); }
    private static void run(ServerPlayer player, String command) { player.server.getCommands().performPrefixedCommand(player.createCommandSourceStack(), command); }
    private static void click(ServerPlayer player, int slot) { player.containerMenu.clicked(slot, 0, ClickType.PICKUP, player); }

    @GameTest(template = EMPTY_STRUCTURE)
    public void probesABlock(GameTestHelper test) {
        var player = player(test);
        test.setBlock(new BlockPos(1, 2, 4), Blocks.OAK_SIGN);
        test.setBlock(new BlockPos(1, 2, 5), Blocks.STONE);
        player.setXRot(10);
        var scene = new Scene(player, 0);
        test.assertTrue(scene.seen.type().equals("block"), "sees a block and not " + scene.seen.id());
        var json = scene.json(scene.seen);
        var target = json.getAsJsonObject("target");
        test.assertTrue(target.get("id").getAsString().equals(scene.seen.id()), "the target is what was seen");
        test.assertTrue(target.get("nbt").getAsString().contains("front_text") && target.has("light") && target.has("face") && target.has("hit"), "its saved data, the face and its light");
        test.assertTrue(json.getAsJsonObject("player").get("pitch").getAsFloat() == 10, "the exact view");
        var blocks = json.getAsJsonObject("blocks");
        test.assertTrue(blocks.getAsJsonArray("data").size() == 729, "9 x 9 x 9 blocks");
        int middle = blocks.getAsJsonArray("data").get(4 * 81 + 4 * 9 + 4).getAsInt();
        test.assertTrue(blocks.getAsJsonArray("palette").get(middle).getAsString().startsWith(scene.seen.id()), "the target is in the middle");
        test.assertFalse(json.toString().contains(player.getStringUUID()), "the player is not in it");
        leave(test, player);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void probesACreatureAndNotItsOwner(GameTestHelper test) {
        var player = player(test);
        var wolf = test.spawnWithNoFreeWill(EntityType.WOLF, new BlockPos(1, 1, 3));
        wolf.tame(player);
        player.lookAt(net.minecraft.commands.arguments.EntityAnchorArgument.Anchor.EYES, wolf.getBoundingBox().getCenter());
        var scene = new Scene(player, 0);
        var target = scene.json(scene.seen).getAsJsonObject("target");
        test.assertTrue(scene.seen.id().equals("minecraft:wolf"), "sees the wolf and not " + scene.seen.id());
        test.assertTrue(target.get("nbt").getAsString().contains("Health"), "its saved data");
        test.assertFalse(target.get("nbt").getAsString().contains("Owner"), "without the owner");
        test.assertTrue(scene.json(scene.seen).getAsJsonArray("entities").size() >= 1, "it is among the creatures nearby");
        leave(test, player);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void reportsWithTheGun(GameTestHelper test) {
        var player = player(test);
        run(player, "bug gun");
        run(player, "bug gun");
        test.assertTrue(player.getInventory().items.stream().filter(Bridge::isGun).count() == 1, "one gun");
        test.setBlock(new BlockPos(1, 2, 4), Blocks.BRICKS);
        player.getInventory().setItem(1, new ItemStack(Items.APPLE));
        player.getInventory().selected = 1;
        run(player, "bug");
        test.assertTrue(player.containerMenu instanceof BugPanel, "the menu is open");
        click(player, OTHER);
        click(player, VISUAL);
        test.assertFalse(player.containerMenu instanceof BugPanel, "the menu is closed");
        var report = Bridge.hunt().reports(player.getStringUUID()).get(0);
        test.assertTrue(report.subject.id().equals("minecraft:apple"), "about the apple and not " + report.subject.id());
        run(player, "bug say " + report.number + " It is blue");
        test.assertTrue(report.text.equals("It is blue"), "with words");
        run(player, "forge");
        test.assertTrue(player.containerMenu instanceof BoardPanel, "the board is open");
        int before = player.getInventory().items.stream().mapToInt(ItemStack::getCount).sum();
        for (int slot = 0; slot < 54; slot++) player.containerMenu.clicked(slot, 0, ClickType.QUICK_MOVE, player);
        test.assertTrue(before == player.getInventory().items.stream().mapToInt(ItemStack::getCount).sum(), "labels stay in the board");
        leave(test, player);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void theGunKeepsTheBlockClosed(GameTestHelper test) {
        var player = player(test);
        run(player, "bug gun");
        test.setBlock(new BlockPos(1, 2, 4), Blocks.FURNACE);
        var pos = test.absolutePos(new BlockPos(1, 2, 4));
        var hit = new BlockHitResult(pos.getCenter(), Direction.NORTH, pos, false);
        for (var hand : InteractionHand.values()) player.gameMode.useItemOn(player, test.getLevel(), player.getItemInHand(hand), hand, hit);
        test.assertTrue(player.containerMenu instanceof BugPanel, "the gun's menu is open");
        player.closeContainer();
        player.getInventory().clearContent();
        player.gameMode.useItemOn(player, test.getLevel(), ItemStack.EMPTY, InteractionHand.MAIN_HAND, hit);
        test.assertTrue(player.containerMenu instanceof FurnaceMenu, "without the gun the furnace opens");
        leave(test, player);
        test.succeed();
    }

    @GameTest(template = EMPTY_STRUCTURE)
    public void savesAndLoads(GameTestHelper test) {
        var store = Bridge.Store.read(new Bridge.Store(Hunt.create(new byte[32])).save(new CompoundTag()));
        store.hunt.hunter("a", "a").points = 3;
        var tag = ((SavedData) store).save(new CompoundTag());
        test.assertTrue(Bridge.Store.read(tag).hunt.hunter("a", "a").points == 3, "points are kept");
        test.succeed();
    }

    /** Report, picture, confirmation and reward, over HTTP. */
    @GameTest(template = EMPTY_STRUCTURE, timeoutTicks = 1_000_000, batch = "link")
    public void huntsABugToTheEnd(GameTestHelper test) throws IOException {
        Map<String, JsonObject> reports = new ConcurrentHashMap<>();
        Map<String, byte[]> pictures = new ConcurrentHashMap<>();
        var server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/api/game/", in -> {
            var path = in.getRequestURI().getPath();
            var body = in.getRequestBody().readAllBytes();
            var answer = new JsonObject();
            answer.addProperty("contract", 1);
            if (path.endsWith("/reports")) {
                var report = JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject();
                reports.put(report.get("id").getAsString(), report);
            } else if (path.endsWith("/picture")) pictures.put(path.split("/")[4], body);
            else if (path.endsWith("/board")) answer.addProperty("motd", "Hello hunters");
            else if (path.endsWith("/updates")) {
                var updates = new JsonArray();
                for (var id : pictures.keySet()) {
                    var update = new JsonObject();
                    update.addProperty("id", id);
                    update.addProperty("status", "fixed");
                    update.addProperty("note", "Painted again");
                    update.addProperty("version", 2);
                    updates.add(update);
                }
                answer.addProperty("cursor", "" + pictures.size());
                answer.add("reports", updates);
            }
            var bytes = answer.toString().getBytes(StandardCharsets.UTF_8);
            in.sendResponseHeaders(200, bytes.length);
            in.getResponseBody().write(bytes);
            in.close();
        });
        server.start();

        var player = player(test);
        test.setBlock(new BlockPos(1, 2, 4), Blocks.BRICKS);
        run(player, "bug");
        var panel = (BugPanel) player.containerMenu;
        var picture = Arrays.copyOf(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}, 40_000);
        var message = java.nio.ByteBuffer.allocate(6 + picture.length).putInt(2).put("{}".getBytes()).put(picture).array();
        var id = panel.scene().id;
        Bridge.part(player, java.util.UUID.randomUUID(), 0, 1, message); // not asked for
        Bridge.part(player, id, 0, 2, Arrays.copyOf(message, Picture.PART));
        click(player, VISUAL);
        Bridge.part(player, id, 1, 2, Arrays.copyOfRange(message, Picture.PART, message.length));
        var report = Bridge.hunt().reports(player.getStringUUID()).get(0);
        run(player, "bug say " + report.number + " Wrong color");
        Bridge.connect(new Link("http://127.0.0.1:" + server.getAddress().getPort(), "test"));
        test.onEachTick(() -> { if (report.sent) Bridge.hurry(); });
        test.succeedWhen(() -> {
            test.assertTrue(report.status.equals("fixed"), "the report is fixed");
            var sent = reports.get(report.id);
            test.assertTrue(sent.get("text").getAsString().equals("Wrong color"), "the words arrived");
            test.assertTrue(sent.getAsJsonObject("scene").getAsJsonObject("target").get("id").getAsString().equals("minecraft:bricks"), "the probe arrived");
            test.assertTrue(Arrays.equals(pictures.get(report.id), picture), "the picture arrived");
            test.assertTrue(Bridge.hunter(player).points == 15, "15 points");
            test.assertTrue(Bridge.hunter(player).prizes.isEmpty() && player.getInventory().items.stream().anyMatch(stack -> stack.is(Items.EMERALD)), "the reward is in the inventory");
            test.assertTrue(Bridge.board().motd().equals("Hello hunters"), "the board arrived");
            Bridge.disconnect("done");
            server.stop(0);
            leave(test, player);
        });
    }
}
