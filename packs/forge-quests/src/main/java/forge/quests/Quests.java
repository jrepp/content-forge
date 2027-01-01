// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.quests;

import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import forge.quests.QuestBook.Quest;
import forge.quests.QuestBook.Reward;
import forge.quests.QuestBook.Stack;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.BiPredicate;
import java.util.function.Predicate;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.attachment.v1.AttachmentRegistry;
import net.fabricmc.fabric.api.attachment.v1.AttachmentType;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.entity.event.v1.ServerEntityCombatEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.fabricmc.fabric.api.event.player.UseItemCallback;
import net.minecraft.ChatFormatting;
import net.minecraft.commands.Commands;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtUtils;
import net.minecraft.nbt.TagParser;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.tags.TagKey;
import net.minecraft.util.GsonHelper;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.storage.loot.LootDataType;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.level.storage.loot.LootTable;
import net.minecraft.world.level.storage.loot.parameters.LootContextParamSets;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Connects the quest rules to the server. The book is read from {@code data/<namespace>/quests/} of every data pack. */
public final class Quests implements ModInitializer {
    private static final Logger LOG = LoggerFactory.getLogger("forge_quests");
    private static final String FOLDER = "quests";

    /** The items and blocks that open the book. */
    private static final ResourceLocation OPENS = new ResourceLocation("forge_quests", "opens_quest_book");
    private static final TagKey<Item> OPENS_ITEM = TagKey.create(Registries.ITEM, OPENS);
    private static final TagKey<Block> OPENS_BLOCK = TagKey.create(Registries.BLOCK, OPENS);
    private static final int CHECK_TICKS = 20;

    /** Saved with the player, next to the inventory. A reward and the note that it was taken are always written together. */
    private static final AttachmentType<QuestProgress> PROGRESS = AttachmentRegistry.<QuestProgress>builder()
        .persistent(QuestProgress.CODEC).initializer(QuestProgress::new).copyOnDeath()
        .buildAndRegister(new ResourceLocation("forge_quests", "progress"));

    private static QuestBook book = new QuestBook(List.of(), Map.of());

    @Override public void onInitialize() {
        ServerLifecycleEvents.SERVER_STARTED.register(Quests::load);
        ServerLifecycleEvents.END_DATA_PACK_RELOAD.register((server, resources, success) -> { if (success) load(server); });
        ServerTickEvents.END_SERVER_TICK.register(server -> {
            if (server.getTickCount() % CHECK_TICKS == 0) server.getPlayerList().getPlayers().forEach(Quests::look);
        });
        ServerEntityCombatEvents.AFTER_KILLED_OTHER_ENTITY.register((level, killer, killed) -> {
            if (!(killer instanceof ServerPlayer player)) return;
            var type = BuiltInRegistries.ENTITY_TYPE.getKey(killed.getType()).toString();
            advance(player, (progress, quest) -> progress.kill(quest, type));
        });
        UseBlockCallback.EVENT.register((player, level, hand, hit) -> {
            if (hand != InteractionHand.MAIN_HAND || player.isSecondaryUseActive() || player.isSpectator()
                || !level.getBlockState(hit.getBlockPos()).is(OPENS_BLOCK)) return InteractionResult.PASS;
            open(player);
            return InteractionResult.SUCCESS;
        });
        UseItemCallback.EVENT.register((player, level, hand) -> {
            var stack = player.getItemInHand(hand);
            if (player.isSpectator() || !stack.is(OPENS_ITEM)) return InteractionResultHolder.pass(stack);
            open(player);
            return InteractionResultHolder.success(stack);
        });
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) ->
            dispatcher.register(Commands.literal("quests").executes(context -> {
                open(context.getSource().getPlayerOrException());
                return 1;
            })));
    }

    private static void open(Player player) {
        if (player instanceof ServerPlayer server) QuestMenu.open(server);
    }

    public static QuestBook book() { return book; }
    public static QuestProgress progress(ServerPlayer player) { return player.getAttachedOrCreate(PROGRESS); }

    private static void load(MinecraftServer server) {
        var files = new TreeMap<String, JsonObject>();
        server.getResourceManager().listResources(FOLDER, id -> id.getPath().endsWith(".json")).forEach((id, resource) -> {
            var name = id.getNamespace() + ":" + id.getPath().substring(FOLDER.length() + 1, id.getPath().length() - ".json".length());
            try (var reader = resource.openAsReader()) {
                files.put(name, GsonHelper.parse(reader));
            } catch (IOException | JsonParseException e) {
                LOG.error("Quests {} cannot be read", name, e);
            }
        });
        book = QuestBook.read(files, new Names(server), problem -> LOG.error("Quests left out: {}", problem));
        LOG.info("Loaded {} quests in {} chapters", book.quests().size(), book.chapters().size());
    }

    private record Names(MinecraftServer server) implements QuestBook.Names {
        @Override public boolean item(String id) {
            if (id.startsWith("#")) return BuiltInRegistries.ITEM.getTag(TagKey.create(Registries.ITEM, new ResourceLocation(id.substring(1)))).isPresent();
            return BuiltInRegistries.ITEM.containsKey(new ResourceLocation(id));
        }
        @Override public boolean nbt(String nbt) { return parse(nbt) != null; }
        @Override public boolean entity(String id) { return BuiltInRegistries.ENTITY_TYPE.containsKey(new ResourceLocation(id)); }
        @Override public boolean loot(String id) { return table(server, id) != LootTable.EMPTY; }
    }

    private static LootTable table(MinecraftServer server, String id) {
        var table = server.getLootData().getElement(LootDataType.TABLE, new ResourceLocation(id));
        return table == null ? LootTable.EMPTY : table;
    }
    private static CompoundTag parse(String nbt) {
        try {
            return TagParser.parseTag(nbt);
        } catch (CommandSyntaxException e) {
            return null;
        }
    }

    /** Checks what the player carries and where they are. */
    static void look(ServerPlayer player) {
        if (player.isSpectator() || !player.isAlive()) return;
        var carried = new Carried(player);
        var dimension = player.level().dimension().location().toString();
        advance(player, (progress, quest) -> progress.carry(quest, carried)
            | progress.visit(quest, dimension, player.getX(), player.getY(), player.getZ()));
    }

    /** What the button of a quest does: marks it as read and hands over the items that it keeps. */
    static void confirm(ServerPlayer player, Quest quest) {
        var carried = new Carried(player);
        if (advance(player, List.of(quest), (progress, q) -> progress.check(q) | progress.deliver(q, carried))) player.inventoryMenu.broadcastChanges();
    }

    private static void advance(ServerPlayer player, BiPredicate<QuestProgress, Quest> step) {
        advance(player, book.quests().values(), step);
    }
    private static boolean advance(ServerPlayer player, Iterable<Quest> quests, BiPredicate<QuestProgress, Quest> step) {
        var progress = progress(player);
        boolean changed = false;
        for (var quest : quests) {
            if (!progress.active(quest) || !step.test(progress, quest)) continue;
            changed = true;
            if (!progress.complete(quest.id())) continue;
            player.sendSystemMessage(Component.literal("Quest complete: ").withStyle(ChatFormatting.GREEN).append(Component.literal(quest.title()).withStyle(ChatFormatting.WHITE)));
            player.playNotifySound(SoundEvents.PLAYER_LEVELUP, SoundSource.PLAYERS, 0.6f, 1.2f);
        }
        if (changed && player.containerMenu instanceof QuestMenu menu) menu.draw();
        return changed;
    }

    /** Gives all rewards or none. Returns whether the player got them. */
    static boolean claim(ServerPlayer player, Quest quest, int choice) {
        return progress(player).claim(quest, choice, rewards -> {
            var items = new ArrayList<ItemStack>();
            for (var reward : rewards) items.addAll(items(player, quest, reward));
            if (!fits(player.getInventory(), items)) {
                player.sendSystemMessage(Component.literal("Make room in your inventory first.").withStyle(ChatFormatting.RED));
                return false;
            }
            items.forEach(player.getInventory()::add);
            for (var reward : rewards) {
                if (reward instanceof QuestBook.Experience experience) player.giveExperiencePoints(experience.points());
                if (reward instanceof QuestBook.Command command) {
                    var source = player.createCommandSourceStack().withPermission(2).withSuppressedOutput();
                    player.server.getCommands().performPrefixedCommand(source, command.command());
                }
            }
            return true;
        });
    }

    private static List<ItemStack> items(ServerPlayer player, Quest quest, Reward reward) {
        var stacks = new ArrayList<ItemStack>();
        if (reward instanceof QuestBook.Items items) {
            for (var item : items.items()) {
                var stack = stack(item);
                for (int left = item.count(); left > 0; left -= stack.getMaxStackSize()) stacks.add(stack.copyWithCount(Math.min(left, stack.getMaxStackSize())));
            }
        }
        if (reward instanceof QuestBook.Loot loot) {
            var params = new LootParams.Builder(player.serverLevel()).withParameter(LootContextParams.ORIGIN, player.position())
                .withParameter(LootContextParams.THIS_ENTITY, player).withLuck(player.getLuck()).create(LootContextParamSets.CHEST);
            // The same player always gets the same roll, so trying again with a full inventory cannot change it.
            long seed = player.getUUID().getMostSignificantBits() ^ player.getUUID().getLeastSignificantBits() * 31 ^ quest.id().hashCode();
            table(player.server, loot.table()).getRandomItems(params, seed == 0 ? 1 : seed, stacks::add);
        }
        return stacks;
    }

    private static boolean fits(Inventory inventory, List<ItemStack> items) {
        var copy = new SimpleContainer(inventory.items.size());
        for (int slot = 0; slot < inventory.items.size(); slot++) copy.setItem(slot, inventory.items.get(slot).copy());
        return items.stream().allMatch(stack -> copy.addItem(stack.copy()).isEmpty());
    }

    /** One stack that shows or is the item. A tag shows its first item. */
    static ItemStack stack(Stack item) {
        ItemStack stack;
        if (item.item().startsWith("#")) {
            stack = BuiltInRegistries.ITEM.getTag(TagKey.create(Registries.ITEM, new ResourceLocation(item.item().substring(1))))
                .flatMap(tag -> tag.stream().findFirst()).map(ItemStack::new).orElse(ItemStack.EMPTY);
        } else {
            stack = new ItemStack(BuiltInRegistries.ITEM.get(new ResourceLocation(item.item())));
        }
        if (item.nbt() != null) stack.setTag(parse(item.nbt()));
        return stack;
    }

    private record Carried(ServerPlayer player) implements QuestProgress.Inventory {
        private static Predicate<ItemStack> match(Stack item) {
            var tag = item.nbt() == null ? null : parse(item.nbt());
            Predicate<ItemStack> type;
            if (item.item().startsWith("#")) {
                var key = TagKey.create(Registries.ITEM, new ResourceLocation(item.item().substring(1)));
                type = stack -> stack.is(key);
            } else {
                var wanted = BuiltInRegistries.ITEM.get(new ResourceLocation(item.item()));
                type = stack -> stack.is(wanted);
            }
            return stack -> !stack.isEmpty() && type.test(stack) && (tag == null || NbtUtils.compareNbt(tag, stack.getTag(), true));
        }

        @Override public int count(Stack item) {
            var match = match(item);
            int count = 0;
            for (int slot = 0; slot < player.getInventory().getContainerSize(); slot++) {
                var stack = player.getInventory().getItem(slot);
                if (match.test(stack)) count += stack.getCount();
            }
            return count;
        }

        @Override public int take(Stack item, int count) {
            var match = match(item);
            int left = count;
            // Only the 36 main slots, so that worn and off-hand items are never taken.
            for (var stack : player.getInventory().items) {
                if (left == 0) break;
                if (!match.test(stack)) continue;
                int taken = Math.min(left, stack.getCount());
                stack.shrink(taken);
                left -= taken;
            }
            player.getInventory().setChanged();
            return count - left;
        }
    }
}
