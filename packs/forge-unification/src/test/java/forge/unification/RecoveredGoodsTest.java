// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import net.minecraft.SharedConstants;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.TagParser;
import net.minecraft.world.entity.EquipmentSlot;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

final class RecoveredGoodsTest {
    @BeforeAll static void start() {
        SharedConstants.tryDetectVersion();
    }

    @Test void readsOnlyNamedGoodsWithASaneDurability(@TempDir Path world) throws Exception {
        assertEquals(Map.of(), RecoveredGoods.read(world));
        Path file = world.resolve("recovered-items.json");
        Files.writeString(file, "{\"produce_soymilk\":{\"source\":\"a\"},\"stored_tool\":{\"maxDamage\":5056}}");
        assertEquals(Map.of("produce_soymilk", new RecoveredGoods.Spec(0, false, null),
            "stored_tool", new RecoveredGoods.Spec(5056, false, null)), RecoveredGoods.read(world));
        Files.writeString(file, "{\"stored_tool\":{\"single\":true}}");
        assertEquals(new RecoveredGoods.Spec(0, true, null), RecoveredGoods.read(world).get("stored_tool"));
        for (var slot : new EquipmentSlot[]{EquipmentSlot.FEET, EquipmentSlot.LEGS, EquipmentSlot.CHEST, EquipmentSlot.HEAD}) {
            Files.writeString(file, "{\"stored_worn\":{\"single\":true,\"equipment\":\"" + slot.getName() + "\"}}");
            assertEquals(new RecoveredGoods.Spec(0, true, slot), RecoveredGoods.read(world).get("stored_worn"));
        }
        for (String bad : new String[] {"{\"recovered_x\":{}}", "{\"stored_tool\":{\"maxDamage\":40000}}",
            "{\"stored_worn\":{\"equipment\":\"feet\"}}", "{\"stored_worn\":{\"single\":true,\"equipment\":\"mainhand\"}}",
            "{\"stored_tool\":{\"single\":\"false\"}}"}) {
            Files.writeString(file, bad);
            assertThrows(IllegalArgumentException.class, () -> RecoveredGoods.read(world));
        }
    }

    @Test void upgradeKeepsTheDataOfAStoredTool() throws Exception {
        // The nested stack and the capability belong to old mods, so the game must leave them alone.
        String data = "{chiseldata:{mode:\"single\",target:{id:\"minecraft:stone\",Count:1b,Damage:3s}},"
            + "ForgeCaps:{\"mod:holder\":{Most:1L,Least:2L}},Damage:7}";
        CompoundTag old = TagParser.parseTag("{Slot:4b,id:\"forge_unification:stored_tool\",Count:1b,Damage:0s,tag:" + data + "}");
        var goods = new ListTag();
        goods.add(old);
        CompoundTag stack = RecoveredMachines.upgrade(goods, id -> true).getCompound(0);
        assertEquals(TagParser.parseTag(data), stack.getCompound("tag"));
        assertEquals("forge_unification:stored_tool", stack.getString("id"));
        assertEquals(1, stack.getByte("Count"));
        assertEquals(4, stack.getByte("Slot"));
        assertTrue(RecoveredMachines.upgrade(goods, id -> false).isEmpty());
    }

    @Test void upgradePreservesEquipmentSlotsChargeAndNestedInventories() throws Exception {
        var data = TagParser.parseTag("{Damage:31,mekData:{energy:1400.0d},ForgeCaps:{storage:{items:[{Slot:2b,Count:3b}]}}}");
        var worn = new ListTag();
        for (int i = 100; i < 104; i++) {
            var entry = TagParser.parseTag("{id:\"forge_unification:stored_gear\",Count:1b,Damage:0s}");
            entry.putByte("Slot", (byte) i);
            entry.put("tag", data.copy());
            worn.add(entry);
        }
        var upgraded = RecoveredMachines.upgrade(worn, id -> true);
        assertEquals(4, upgraded.size());
        for (int i = 0; i < 4; i++) {
            assertEquals(i + 100, upgraded.getCompound(i).getByte("Slot"));
            assertEquals(data, upgraded.getCompound(i).getCompound("tag"));
        }
    }

    @Test void archivePayloadRemainsOpaqueDuringUpgrade() throws Exception {
        var original = TagParser.parseTag("{id:\"old:leggings\",Slot:101b,Count:1b,Damage:23s,"
            + "tag:{display:{Name:\"Original\"},ench:[{id:16s,lvl:1s}]},ForgeCaps:{energy:100.5d}}");
        var carrier = TagParser.parseTag("{id:\"forge_unification:stored_archive_gear\",Slot:101b,Count:1b,Damage:0s}");
        var tag = new CompoundTag();
        tag.put("ContentForgeArchive", original.copy());
        carrier.put("tag", tag);
        var inventory = new ListTag();
        inventory.add(carrier);
        var upgraded = RecoveredMachines.upgrade(inventory, id -> true).getCompound(0);
        assertEquals(tag, upgraded.getCompound("tag"));
        assertEquals(original, upgraded.getCompound("tag").getCompound("ContentForgeArchive"));
        assertEquals(101, upgraded.getByte("Slot"));
    }
}
