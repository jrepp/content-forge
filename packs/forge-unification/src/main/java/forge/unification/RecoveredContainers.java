// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import net.minecraft.ChatFormatting;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;

/** Inspect archived cargo without materializing the nested stacks or granting item capabilities. */
final class RecoveredContainers {
    enum Kind {
        PERSONAL("mekanism:machineblock", 13, 55, "Personal Chest"),
        PACK("ironbackpacks:backpack", 0, 77, "Diamond Backpack"),
        IRON("ironchest:iron_shulker_box_purple", 0, 54, "Iron Shulker"),
        CRYSTAL("ironchest:iron_shulker_box_purple", 5, 108, "Crystal Shulker");

        final String source, title, key;
        final int variant, capacity;

        Kind(String source, int variant, int capacity, String title) {
            this.source = source;
            this.variant = variant;
            this.capacity = capacity;
            this.title = title;
            key = "stored_archive_" + source.replace(':', '_') + "_" + variant;
        }

        static Kind forItem(String key) {
            for (var kind : values()) if (kind.key.equals(key)) return kind;
            return null;
        }
    }

    private static final int PAGE_SIZE = 45;
    record Entry(int slot, ResourceLocation id, int damage, int count) {}
    record View(Kind kind, List<Entry> entries) {
        int pages() { return Math.max(1, (entries.size() + PAGE_SIZE - 1) / PAGE_SIZE); }

        int turn(int page, int slot, int button, ClickType type) {
            if (type != ClickType.PICKUP || button != 0) return page;
            if (slot == 45 && page > 0) return page - 1;
            if (slot == 53 && page + 1 < pages()) return page + 1;
            return page;
        }
    }

    /** Only display fields cross the menu boundary. Never resolve custom names or execute saved JSON. */
    static View inspect(Kind kind, CompoundTag root, UUID actor) {
        if (root == null || actor == null) return null;
        var original = root.getCompound("ContentForgeArchive");
        if (!original.getString("id").equals(kind.source) || original.getByte("Count") != 1
                || !original.contains("Damage", Tag.TAG_SHORT) || original.getShort("Damage") != kind.variant) return null;
        var tag = original.getCompound("tag");
        Tag payload;
        if (kind == Kind.PERSONAL) {
            var mek = tag.getCompound("mekData");
            if (!mek.contains("security", Tag.TAG_INT)) return null;
            int mode = mek.getInt("security");
            // SecurityMode.PUBLIC is zero. Trusted membership is unavailable, so restrict both other modes to owner.
            if (mode < 0 || mode > 2 || (mode != 0 && !actor.toString().equals(mek.getString("ownerUUID")))) return null;
            payload = mek.get("Items");
        } else if (kind == Kind.PACK) {
            var info = tag.getCompound("packInfo");
            if (!"ironbackpacks:diamond".equals(info.getString("type")) || !actor.toString().equals(info.getString("own")))
                return null;
            payload = tag.get("packInv");
        } else {
            var shulker = tag.getCompound("BlockEntityTag");
            if (shulker.getInt("ShulkerBoxSize") != kind.capacity || shulker.contains("Lock") || shulker.contains("LootTable"))
                return null;
            payload = shulker.get("Items");
        }
        if (!(payload instanceof ListTag list) || list.size() > kind.capacity
                || (!list.isEmpty() && list.getElementType() != Tag.TAG_COMPOUND)) return null;
        var occupied = new boolean[kind.capacity];
        var entries = new ArrayList<Entry>();
        for (int i = 0; i < list.size(); i++) {
            var item = list.getCompound(i);
            if (kind == Kind.PACK ? item.contains("Slot") : !item.contains("Slot", Tag.TAG_BYTE)) return null;
            int slot = kind == Kind.PACK ? i : item.getByte("Slot");
            if (slot < 0 || slot >= kind.capacity || occupied[slot]) return null;
            occupied[slot] = true;
            String name = item.getString("id");
            if (kind == Kind.PACK && name.equals("minecraft:air")) continue;
            if (!item.contains("Count", Tag.TAG_BYTE) || !item.contains("Damage", Tag.TAG_SHORT)
                    || name.length() > 128 || !name.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")) return null;
            int count = item.getByte("Count"), damage = item.getShort("Damage");
            if (damage < 0 || count < 1 || count > 64 || name.equals("minecraft:air")) return null;
            entries.add(new Entry(slot, new ResourceLocation(name), damage, count));
        }
        entries.sort(java.util.Comparator.comparingInt(Entry::slot));
        return new View(kind, List.copyOf(entries));
    }

    static final class ArchiveItem extends Item {
        private final Kind kind;

        ArchiveItem(Kind kind) {
            super(new Properties().stacksTo(1));
            this.kind = kind;
        }

        @Override public InteractionResultHolder<ItemStack> use(Level level, Player player, InteractionHand hand) {
            var held = player.getItemInHand(hand);
            if (!level.isClientSide) {
                var view = held.getCount() == 1 ? inspect(kind, held.getTag(), player.getUUID()) : null;
                if (view == null) {
                    player.displayClientMessage(Component.literal("Archive unavailable. Check ownership and saved data."), true);
                    return InteractionResultHolder.fail(held);
                }
                player.openMenu(new SimpleMenuProvider((id, inventory, user) -> new Viewer(id, inventory, hand, held, view),
                    Component.literal(kind.title + " (read only)")));
            }
            return InteractionResultHolder.sidedSuccess(held, level.isClientSide);
        }
    }

    static final class Viewer extends ChestMenu {
        private final InteractionHand hand;
        private final ItemStack held;
        private final View view;
        private int page;

        Viewer(int id, Inventory inventory, InteractionHand hand, ItemStack held, View view) {
            super(MenuType.GENERIC_9x6, id, inventory, new SimpleContainer(54), 6);
            this.hand = hand;
            this.held = held;
            this.view = view;
            render();
        }

        private void render() {
            var menu = getContainer();
            menu.clearContent();
            int start = page * PAGE_SIZE;
            for (int i = start; i < Math.min(view.entries.size(), start + PAGE_SIZE); i++) {
                var entry = view.entries.get(i);
                Item icon = Items.PAPER;
                if (entry.id.getNamespace().equals("minecraft") && entry.damage == 0)
                    icon = BuiltInRegistries.ITEM.getOptional(entry.id).orElse(Items.PAPER);
                // Only disposable presentation stacks go into this temporary menu. Never copy original NBT.
                var preview = new ItemStack(icon, Math.min(icon.getMaxStackSize(), entry.count));
                String name = entry.count + " × " + entry.id + (entry.damage == 0 ? "" : " @" + entry.damage)
                    + "  •  Slot " + (entry.slot + 1);
                menu.setItem(i - start, preview.setHoverName(Component.literal(name).withStyle(ChatFormatting.AQUA)));
            }
            if (page > 0) menu.setItem(45, new ItemStack(Items.ARROW).setHoverName(Component.literal("Previous page")));
            int quantity = view.entries.stream().mapToInt(Entry::count).sum();
            String status = view.entries.size() + " stacks, " + quantity + " items  •  " + (page + 1) + "/" + view.pages();
            menu.setItem(49, new ItemStack(Items.BOOK).setHoverName(Component.literal(status)));
            if (page + 1 < view.pages()) menu.setItem(53, new ItemStack(Items.ARROW).setHoverName(Component.literal("Next page")));
        }

        @Override public boolean stillValid(Player player) {
            return player.getItemInHand(hand) == held && held.getCount() == 1 && super.stillValid(player);
        }

        @Override public void clicked(int slot, int button, ClickType type, Player player) {
            int next = view.turn(page, slot, button, type);
            if (next != page && stillValid(player)) {
                page = next;
                render();
            }
            // Reject even inventory clicks while open, including hotbar swaps, throws and drag distribution.
            sendAllDataToRemote();
        }

        @Override public ItemStack quickMoveStack(Player player, int slot) { return ItemStack.EMPTY; }
        @Override public boolean canDragTo(Slot slot) { return false; }
        @Override public boolean canTakeItemForPickAll(ItemStack stack, Slot slot) { return false; }
    }

    private RecoveredContainers() {}
}
