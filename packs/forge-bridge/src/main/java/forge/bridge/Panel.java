// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.ChatFormatting;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.StringTag;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.SpawnEggItem;

/** A chest that any client can show. Its items are labels and buttons: clicking one never moves it. */
abstract class Panel extends ChestMenu {
    private static final int LINE = 42;

    final ServerPlayer player;
    private final SimpleContainer shown;
    private final Map<Integer, Runnable> buttons = new HashMap<>();

    Panel(int id, Inventory inventory, int rows, ServerPlayer player) { this(id, inventory, rows, new SimpleContainer(rows * 9), player); }
    private Panel(int id, Inventory inventory, int rows, SimpleContainer shown, ServerPlayer player) {
        super(rows == 6 ? MenuType.GENERIC_9x6 : MenuType.GENERIC_9x3, id, inventory, shown, rows);
        this.player = player;
        this.shown = shown;
    }

    interface Maker { Panel make(int id, Inventory inventory); }
    static void open(ServerPlayer player, String title, Maker maker) {
        player.openMenu(new SimpleMenuProvider((id, inventory, p) -> {
            var panel = maker.make(id, inventory);
            panel.redraw();
            return panel;
        }, Component.literal(title)));
    }

    abstract void draw();
    final void redraw() {
        shown.clearContent();
        buttons.clear();
        draw();
    }

    @Override public void clicked(int slot, int button, ClickType type, Player clicker) {
        var click = type == ClickType.PICKUP ? buttons.get(slot) : null;
        if (click != null) {
            click.run();
            if (player.containerMenu != this) return;
            redraw();
        }
        // The client has already moved the item on its side, so send everything again.
        sendAllDataToRemote();
    }
    @Override public ItemStack quickMoveStack(Player player, int slot) { return ItemStack.EMPTY; }
    @Override public boolean stillValid(Player player) { return true; }

    final void put(int slot, ItemStack icon, String name, List<Component> lines, Runnable click) {
        icon.setHoverName(text(name, ChatFormatting.WHITE));
        var lore = new ListTag();
        lines.forEach(line -> lore.add(StringTag.valueOf(Component.Serializer.toJson(line))));
        icon.getOrCreateTagElement("display").put("Lore", lore);
        shown.setItem(slot, icon);
        if (click != null) buttons.put(slot, click);
    }

    static Component text(String text, ChatFormatting color) { return Component.literal(text).withStyle(Style.EMPTY.withItalic(false).withColor(color)); }

    static List<Component> wrap(String text, ChatFormatting color) {
        var lines = new ArrayList<Component>();
        var line = new StringBuilder();
        for (var word : text.split(" ")) {
            if (line.length() > 0 && line.length() + word.length() >= LINE) {
                lines.add(text(line.toString(), color));
                line.setLength(0);
            }
            line.append(line.length() == 0 ? "" : " ").append(word);
        }
        if (line.length() > 0) lines.add(text(line.toString(), color));
        return lines;
    }

    /** A picture of a block, item or creature. */
    static ItemStack icon(String id) {
        var key = ResourceLocation.tryParse(id);
        if (key != null && !id.isEmpty()) {
            var item = BuiltInRegistries.ITEM.containsKey(key) ? BuiltInRegistries.ITEM.get(key) : BuiltInRegistries.BLOCK.get(key).asItem();
            if (item == Items.AIR && BuiltInRegistries.ENTITY_TYPE.containsKey(key)) {
                var egg = SpawnEggItem.byId(BuiltInRegistries.ENTITY_TYPE.get(key));
                if (egg != null) item = egg;
            }
            if (item != Items.AIR) return new ItemStack(item);
        }
        return new ItemStack(id.endsWith(":*") ? Items.BOOKSHELF : Items.PAPER);
    }
}
