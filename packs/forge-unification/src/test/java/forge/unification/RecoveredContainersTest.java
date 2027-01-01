// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import net.minecraft.SharedConstants;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.TagParser;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static forge.unification.RecoveredContainers.*;
import static forge.unification.RecoveredContainers.Kind.*;
import static org.junit.jupiter.api.Assertions.*;

final class RecoveredContainersTest {
    private final UUID owner = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    @BeforeAll static void start() {
        SharedConstants.tryDetectVersion();
        Bootstrap.bootStrap();
    }

    private static CompoundTag archive(Kind kind, String tag) throws Exception {
        return TagParser.parseTag("{ContentForgeArchive:{id:\"" + kind.source + "\",Count:1b,Damage:"
            + kind.variant + "s,tag:" + tag + "}}");
    }

    @Test void publicAndRestrictedChestsRespectAccessAndRejectInvalidSlots() throws Exception {
        var root = archive(PERSONAL, "{mekData:{security:0,ownerUUID:\"" + owner + "\",Items:[]}}");
        var mek = root.getCompound("ContentForgeArchive").getCompound("tag").getCompound("mekData");
        assertEquals(1, inspect(PERSONAL, root, other).pages());
        for (int mode : new int[]{1, 2}) {
            mek.putInt("security", mode);
            assertNull(inspect(PERSONAL, root, other));
            assertTrue(inspect(PERSONAL, root, owner).entries().isEmpty());
        }
        mek.remove("security");
        assertNull(inspect(PERSONAL, root, owner));
        mek.putInt("security", 0);
        var items = new ListTag();
        var item = TagParser.parseTag("{id:\"mod:item\",Slot:54b,Damage:3s,Count:2b}");
        items.add(item);
        mek.put("Items", items);
        assertEquals(54, inspect(PERSONAL, root, owner).entries().get(0).slot());
        items.add(item.copy());
        assertNull(inspect(PERSONAL, root, owner));
        items.remove(1);
        item.putByte("Slot", (byte)55);
        assertNull(inspect(PERSONAL, root, owner));
        assertNull(inspect(PACK, root, owner));
    }

    @Test void backpackKeepsOriginalSlotIndicesAndOwner() throws Exception {
        var root = archive(PACK, "{packInfo:{own:\"" + owner + "\",type:\"ironbackpacks:diamond\"},"
            + "packInv:[{id:\"minecraft:air\"},{id:\"example:gem\",Count:4b,Damage:2s}]}");
        var original = root.copy();
        assertNull(inspect(PACK, root, other));
        var preview = inspect(PACK, root, owner);
        assertEquals(1, preview.entries().size());
        assertEquals(1, preview.entries().get(0).slot());
        assertEquals(2, preview.entries().get(0).damage());
        assertEquals(original, root);
    }

    @Test void shulkersPageByOccupiedSlotWithoutTransferringItemsOrExecutingData() throws Exception {
        var root = archive(CRYSTAL, "{BlockEntityTag:{ShulkerBoxSize:108}}");
        var box = root.getCompound("ContentForgeArchive").getCompound("tag").getCompound("BlockEntityTag");
        var items = new ListTag();
        for (int i = 100; i >= 0; i--)
            items.add(TagParser.parseTag("{id:\"minecraft:stone\",Slot:" + i + "b,Count:6b,Damage:0s,"
                + "tag:{display:{Name:\"Untrusted\"},private:7L}}"));
        box.put("Items", items);
        var original = root.copy();
        var view = inspect(CRYSTAL, root, other);
        assertEquals(3, view.pages());
        assertEquals(0, view.entries().get(0).slot());
        assertEquals(1, view.turn(0, 53, 0, ClickType.PICKUP));
        assertEquals(0, view.turn(1, 45, 0, ClickType.PICKUP));
        assertEquals(2, view.turn(2, 53, 0, ClickType.PICKUP));
        assertEquals(0, view.turn(0, 53, 0, ClickType.QUICK_MOVE));
        var player = new Inventory(null);
        var held = new ItemStack(Items.BOOK);
        player.setItem(0, held);
        var menu = new Viewer(1, player, InteractionHand.MAIN_HAND, held, view);
        var icon = menu.getSlot(0).getItem();
        assertFalse(icon.getTag().contains("private"));
        assertFalse(icon.getHoverName().getString().contains("Untrusted"));
        for (ClickType type : ClickType.values()) {
            menu.clicked(0, 0, type, null);
            menu.clicked(81, 0, type, null);
            assertSame(held, player.getItem(0));
            assertTrue(menu.getCarried().isEmpty());
            assertSame(icon, menu.getSlot(0).getItem());
        }
        assertTrue(menu.quickMoveStack(null, 0).isEmpty());
        assertFalse(menu.canDragTo(menu.getSlot(0)));
        assertFalse(menu.canTakeItemForPickAll(held, menu.getSlot(0)));
        assertEquals(original, root);
        box.putString("Lock", "key");
        assertNull(inspect(CRYSTAL, root, owner));
        assertNull(inspect(IRON, root, owner));
    }

    @Test void registrationRequiresAnExactSingleCarrier(@TempDir Path world) throws Exception {
        var file = world.resolve("recovered-items.json");
        String json = "{\"" + IRON.key + "\":{\"source\":\"" + IRON.source
            + "@0\",\"recovery\":\"carrier\",\"single\":true}}";
        Files.writeString(file, json);
        assertTrue(RecoveredGoods.read(world).get(IRON.key).single());
        for (String bad : new String[]{json.replace("true", "false"), json.replace("@0", "@5"), json.replace("carrier", "icon")}) {
            Files.writeString(file, bad);
            assertThrows(IllegalArgumentException.class, () -> RecoveredGoods.read(world));
        }
    }
}
