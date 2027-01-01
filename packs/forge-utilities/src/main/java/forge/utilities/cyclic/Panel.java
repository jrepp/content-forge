// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.ArrayList;
import java.util.function.Supplier;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.entity.player.PlayerInventory;
import net.minecraft.inventory.Inventory;
import net.minecraft.inventory.SimpleInventory;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.screen.ScreenHandler;
import net.minecraft.screen.ScreenHandlerType;
import net.minecraft.screen.slot.Slot;
import net.minecraft.screen.slot.SlotActionType;
import net.minecraft.text.Text;

/** A machine screen drawn as a vanilla container, so a client needs no code for it. Settings are items to click. */
final class Panel extends ScreenHandler {
    private record Button(Supplier<ItemStack> face, Runnable press) {}

    private final Machine machine;
    private final int cells;
    private final Slot[] plan;
    private final Button[] buttons;
    private final Inventory faces;

    Panel(int id, PlayerInventory player, Machine machine) {
        super(switch (machine.rows()) {
            case 1 -> ScreenHandlerType.GENERIC_9X1;
            case 2 -> ScreenHandlerType.GENERIC_9X2;
            case 3 -> ScreenHandlerType.GENERIC_9X3;
            case 4 -> ScreenHandlerType.GENERIC_9X4;
            default -> throw new IllegalArgumentException("Unexpected screen size");
        }, id);
        this.machine = machine;
        cells = machine.rows() * 9;
        plan = new Slot[cells];
        buttons = new Button[cells];
        faces = new SimpleInventory(cells);
        machine.layout(this);
        for (int i = 0; i < cells; i++) {
            if (plan[i] == null) {
                if (buttons[i] == null) button(i % 9, i / 9, () -> label(Items.GRAY_STAINED_GLASS_PANE, " "), () -> {});
                plan[i] = new Slot(faces, i, 0, 0) {
                    @Override public boolean canInsert(ItemStack stack) { return false; }
                    @Override public boolean canTakeItems(PlayerEntity who) { return false; }
                };
            }
            addSlot(plan[i]);
        }
        for (int i = 0; i < 27; i++) addSlot(new Slot(player, i + 9, 0, 0));
        for (int i = 0; i < 9; i++) addSlot(new Slot(player, i, 0, 0));
        refresh();
    }

    static ItemStack label(Item item, String text) {
        return new ItemStack(item).setCustomName(Text.literal(text).styled(style -> style.withItalic(false)));
    }

    void slot(int column, int row, int index) {
        plan[row * 9 + column] = new Slot(machine, index, 0, 0) {
            // A player may place anything a pipe may, and also fill the recipe of a crafter.
            @Override public boolean canInsert(ItemStack stack) { return machine.accepts(index, stack) || machine.edits(index); }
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
            if (!ItemStack.areEqual(faces.getStack(i), face)) faces.setStack(i, face);
        }
    }

    @Override public void sendContentUpdates() {
        refresh();
        super.sendContentUpdates();
    }

    @Override public void onSlotClick(int index, int key, SlotActionType action, PlayerEntity player) {
        if (index >= 0 && index < cells && buttons[index] != null) {
            if (action == SlotActionType.PICKUP) {
                buttons[index].press.run();
                machine.markDirty();
            }
            // The client guessed that the item was picked up. Send the true contents back.
            refresh();
            syncState();
            return;
        }
        super.onSlotClick(index, key, action, player);
    }

    @Override public ItemStack quickMove(PlayerEntity player, int index) {
        Slot slot = slots.get(index);
        if (!slot.hasStack() || !slot.canTakeItems(player)) return ItemStack.EMPTY;
        ItemStack stack = slot.getStack(), before = stack.copy();
        if (index < cells) {
            if (!insertItem(stack, cells, slots.size(), true)) return ItemStack.EMPTY;
        } else {
            var targets = new ArrayList<Integer>();
            for (int i = 0; i < cells; i++)
                if (buttons[i] == null && machine.accepts(slots.get(i).getIndex(), stack)) targets.add(i);
            boolean moved = false;
            for (int i : targets) if (!stack.isEmpty()) moved |= insertItem(stack, i, i + 1, false);
            if (!moved) return ItemStack.EMPTY;
        }
        if (stack.isEmpty()) slot.setStack(ItemStack.EMPTY);
        else slot.markDirty();
        return before;
    }

    @Override public boolean canUse(PlayerEntity player) { return machine.canPlayerUse(player); }
}
