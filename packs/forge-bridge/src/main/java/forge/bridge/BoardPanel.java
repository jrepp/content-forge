// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.ChatFormatting;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** What Content Forge is doing and what the player did for it. One kind of thing in each row. */
final class BoardPanel extends Panel {
    private static final int MOTD = 4, FOCUS = 9, WORKING = 18, CHANGES = 27, MINE = 45, MINE_SHOWN = 7, BEST = 53;

    private BoardPanel(int id, Inventory inventory, ServerPlayer player) { super(id, inventory, 6, player); }
    static void open(ServerPlayer player) { open(player, "Content Forge", (id, inventory) -> new BoardPanel(id, inventory, player)); }

    @Override void draw() {
        var board = Bridge.board();
        put(MOTD, new ItemStack(Items.BELL), "Content Forge", wrap(board.motd().isEmpty() ? "Thank you for testing" : board.motd(), ChatFormatting.GOLD), null);

        put(FOCUS, new ItemStack(Items.SPYGLASS), "Needs testing", List.of(text("Reports about these count double", ChatFormatting.GRAY), text("Click for a Bug Gun", ChatFormatting.GREEN)), () -> Bridge.gun(player));
        int slot = FOCUS;
        for (var focus : board.focus(Instant.now())) {
            put(++slot, icon(focus.subjects().isEmpty() ? "" : focus.subjects().get(0)), focus.title(), wrap(focus.text(), ChatFormatting.GRAY), null);
        }

        put(WORKING, new ItemStack(Items.ANVIL), "Being worked on", List.of(), null);
        slot = WORKING;
        for (var work : board.working()) {
            put(++slot, icon(work.subject()), work.title(), List.of(text(work.by().equals("person") ? "by a person" : "by an agent", ChatFormatting.GRAY)), null);
        }

        put(CHANGES, new ItemStack(Items.WRITABLE_BOOK), "Changed lately", List.of(), null);
        slot = CHANGES;
        for (var change : board.changes()) {
            if (++slot % 9 == 0) slot++; // below the label
            var lines = new ArrayList<Component>();
            lines.add(text((change.date() + " " + change.version()).strip(), ChatFormatting.GRAY));
            if (change.reports() > 0) lines.add(text("Thanks to " + change.reports() + (change.reports() == 1 ? " report" : " reports"), ChatFormatting.GREEN));
            put(slot, icon(change.subject()), change.title(), lines, null);
        }

        var hunter = Bridge.hunter(player);
        put(MINE, new ItemStack(Items.EXPERIENCE_BOTTLE), Hunt.rank(hunter.points), List.of(text(hunter.points + " points", ChatFormatting.GOLD)), null);
        slot = MINE;
        for (var report : Bridge.hunt().reports(player.getStringUUID())) {
            if (slot == MINE + MINE_SHOWN) break;
            var lines = new ArrayList<Component>();
            lines.add(text(report.kind.title + ", " + report.status, ChatFormatting.AQUA));
            lines.addAll(wrap(report.text, ChatFormatting.GRAY));
            lines.addAll(wrap(report.note, ChatFormatting.GREEN));
            put(++slot, icon(report.subject.id()), "Report " + report.number, lines, null);
        }
        var best = new ArrayList<Component>();
        for (var other : Bridge.hunt().best(10)) best.add(text(other.points + "  " + other.name, ChatFormatting.GRAY));
        if (best.isEmpty()) best.add(text("Nobody yet. Be the first!", ChatFormatting.GRAY));
        put(BEST, new ItemStack(Items.GOLDEN_HELMET), "Best hunters", best, null);
    }
}
