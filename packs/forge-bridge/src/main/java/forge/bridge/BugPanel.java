// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.bridge;

import forge.bridge.Hunt.Kind;
import forge.bridge.Hunt.Subject;
import java.util.List;
import net.minecraft.ChatFormatting;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** Asks what is wrong with what the player looks at or holds. */
final class BugPanel extends Panel {
    private static final int SUBJECT = 4, KINDS = 11, OTHER = 22;
    private static final Item[] ICONS = {Items.PAINTING, Items.REDSTONE, Items.BARRIER, Items.OAK_SIGN, Items.TORCH};

    private final Scene scene;
    private final Subject seen, held;
    private Subject subject;

    Scene scene() { return scene; }

    private BugPanel(int id, Inventory inventory, ServerPlayer player, Scene scene) {
        super(id, inventory, 3, player);
        this.scene = scene;
        seen = scene.seen;
        held = scene.held;
        subject = seen == Subject.NONE ? held : seen;
    }

    static void open(ServerPlayer player, Scene scene) {
        open(player, "What is wrong?", (id, inventory) -> new BugPanel(id, inventory, player, scene));
    }

    @Override public void removed(net.minecraft.world.entity.player.Player player) {
        super.removed(player);
        Bridge.forget(scene);
    }

    @Override void draw() {
        boolean none = subject == Subject.NONE;
        put(SUBJECT, none ? new ItemStack(Items.SPYGLASS) : icon(subject.id()), none ? "Nothing in particular" : Bridge.name(subject),
            List.of(text(none ? "Look at something or hold it to report it" : subject.id(), ChatFormatting.DARK_GRAY)), null);
        for (var kind : Kind.values()) {
            if (none && kind != Kind.IDEA && kind != Kind.VISUAL) continue;
            put(KINDS + kind.ordinal(), new ItemStack(ICONS[kind.ordinal()]), kind.title, kind == Kind.IDEA ? List.of(text("Click to tell us", ChatFormatting.GRAY))
                : List.of(text("Click to report", ChatFormatting.GRAY), text("Sends where you are and what you see", ChatFormatting.DARK_GRAY)), () -> {
                Bridge.report(player, kind, subject, scene, "", true);
                player.closeContainer();
            });
        }
        if (seen == Subject.NONE || held == Subject.NONE) return;
        var other = subject == seen ? held : seen;
        put(OTHER, icon(other.id()), "Report " + Bridge.name(other) + " instead", List.of(text(other == held ? "It is in your hand" : "You look at it", ChatFormatting.GRAY)), () -> subject = other);
    }
}
