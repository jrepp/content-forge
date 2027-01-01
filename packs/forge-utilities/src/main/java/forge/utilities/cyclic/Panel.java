// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.function.Supplier;
import net.minecraft.network.chat.Component;
import net.minecraft.world.Container;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** A machine screen drawn as a vanilla container, so a client needs no code for it. Settings are items to click. */
final class Panel extends AbstractContainerMenu {
    private record Button(Supplier<ItemStack> face, Runnable press) {}

    private final Machine machine;
    private final int cells;
    private final Slot[] plan;
    private final Button[] buttons;
    private final Container faces;

    Panel(int id, Inventory player, Machine machine) {
        super(switch (machine.rows()) {
            case 1 -> MenuType.GENERIC_9x1;
            case 2 -> MenuType.GENERIC_9x2;
            case 3 -> MenuType.GENERIC_9x3;
            case 4 -> MenuType.GENERIC_9x4;
            default -> throw new IllegalArgumentException("Unexpected screen size");
        }, id);
        this.machine = machine;
        cells = machine.rows() * 9;
        plan = new Slot[cells];
        buttons = new Button[cells];
        faces = new SimpleContainer(cells);
        machine.layout(this);
        for (int i = 0; i < cells; i++) {
            if (plan[i] == null) {
                if (buttons[i] == null) button(i % 9, i / 9, () -> label(Items.GRAY_STAINED_GLASS_PANE, " "), () -> {});
                plan[i] = new Slot(faces, i, 0, 0) {
                    @Override public boolean mayPlace(ItemStack stack) { return false; }
                    @Override public boolean mayPickup(Player who) { return false; }
                };
            }
            addSlot(plan[i]);
        }
        for (int i = 0; i < 27; i++) addSlot(new Slot(player, i + 9, 0, 0));
        for (int i = 0; i < 9; i++) addSlot(new Slot(player, i, 0, 0));
        refresh();
    }

    static ItemStack label(Item item, String text) {
        return new ItemStack(item).setHoverName(Component.literal(text).withStyle(style -> style.withItalic(false)));
    }

    void slot(int column, int row, int stored) {
        plan[row * 9 + column] = new Slot(machine, stored, 0, 0) {
            // A player may place anything a pipe may, and also fill the recipe of a crafter.
            @Override public boolean mayPlace(ItemStack stack) { return machine.accepts(stored, stack) || machine.edits(stored); }
        };
    }

    void button(int column, int row, Supplier<ItemStack> face, Runnable press) {
        buttons[row * 9 + column] = new Button(face, press);
    }

    void redstone(int column, int row) {
        button(column, row, () -> label(machine.needsRedstone ? Items.REDSTONE_TORCH : Items.LEVER,
            machine.needsRedstone ? "Runs with a redstone signal" : "Always runs"), () -> machine.needsRedstone ^= true);
    }

    void energy(int column, int row) {
        button(column, row, () -> label(Items.COAL, "Energy " + machine.energy + " / " + Machine.ENERGY), () -> {});
    }

    void fluid(int column, int row) {
        button(column, row, () -> label(Items.BUCKET, machine.vat.describe()), () -> {});
    }

    private void refresh() {
        for (int i = 0; i < cells; i++) {
            if (buttons[i] == null) continue;
            ItemStack face = buttons[i].face.get();
            if (!ItemStack.matches(faces.getItem(i), face)) faces.setItem(i, face);
        }
    }

    @Override public void broadcastChanges() {
        refresh();
        super.broadcastChanges();
    }

    @Override public void clicked(int index, int key, ClickType action, Player player) {
        if (index >= 0 && index < cells && buttons[index] != null) {
            if (action == ClickType.PICKUP) {
                buttons[index].press.run();
                machine.setChanged();
            }
            // The client guessed that the item was picked up. Send the true contents back.
            refresh();
            sendAllDataToRemote();
            return;
        }
        super.clicked(index, key, action, player);
    }

    @Override public ItemStack quickMoveStack(Player player, int index) {
        Slot slot = slots.get(index);
        if (!slot.hasItem() || !slot.mayPickup(player)) return ItemStack.EMPTY;
        ItemStack stack = slot.getItem(), before = stack.copy();
        if (index < cells) {
            if (!moveItemStackTo(stack, cells, slots.size(), true)) return ItemStack.EMPTY;
        } else {
            var targets = new ArrayList<Integer>();
            for (int i = 0; i < cells; i++)
                if (buttons[i] == null && machine.accepts(slots.get(i).getContainerSlot(), stack)) targets.add(i);
            boolean moved = false;
            for (int i : targets) if (!stack.isEmpty()) moved |= moveItemStackTo(stack, i, i + 1, false);
            if (!moved) return ItemStack.EMPTY;
        }
        if (stack.isEmpty()) slot.setByPlayer(ItemStack.EMPTY);
        else slot.setChanged();
        return before;
    }

    @Override public boolean stillValid(Player player) { return machine.stillValid(player); }
}
