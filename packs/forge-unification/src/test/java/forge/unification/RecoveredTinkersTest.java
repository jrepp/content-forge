// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.SharedConstants;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.TagParser;
import net.minecraft.world.entity.EquipmentSlot;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static forge.unification.RecoveredTinkers.Kind.*;
import static forge.unification.RecoveredTinkers.Stats;
import static org.junit.jupiter.api.Assertions.*;

final class RecoveredTinkersTest {
    @BeforeAll static void start() { SharedConstants.tryDetectVersion(); }

    private static CompoundTag saved(String source) throws Exception {
        return TagParser.parseTag("{ContentForgeWear:48,ContentForgeArchive:{id:\"" + source + "\","
            + "Count:1b,Damage:48s,tag:{TinkerData:{Materials:[\"fixture\"]},Stats:{Durability:50,"
            + "Attack:5f,AttackSpeedMultiplier:1.5f,MiningSpeed:10f,HarvestLevel:2,Defense:10f,Toughness:2f}}}}");
    }

    @Test void sourceModifiersAndWearArePerStack() throws Exception {
        var root = saved(HAMMER.source);
        var stats = Stats.read(root, HAMMER);
        assertTrue(stats.active());
        assertEquals(6.0, stats.attack(), 0.001);
        assertEquals(1.2, stats.speed(), 0.001);
        assertEquals(4, stats.mining());
        assertEquals(2, stats.tier());
        assertNull(Stats.read(root, PICKAXE));
        var original = root.getCompound("ContentForgeArchive").copy();
        assertTrue(RecoveredTinkers.consume(root, HAMMER, 1));
        assertEquals(49, Stats.read(root, HAMMER).wear());
        assertTrue(RecoveredTinkers.consume(root, HAMMER, Integer.MAX_VALUE));
        assertFalse(Stats.read(root, HAMMER).active());
        assertFalse(RecoveredTinkers.consume(root, HAMMER, 1));
        assertEquals(50, Stats.read(root, HAMMER).wear());
        assertEquals(original, root.getCompound("ContentForgeArchive"));
        assertEquals(48, Stats.read(saved(HAMMER.source), HAMMER).wear());
    }

    @Test void malformedBrokenOrRewoundToolsNeverGrantStats() throws Exception {
        assertNull(Stats.read(null, PICKAXE));
        var root = saved(PICKAXE.source);
        var stats = root.getCompound("ContentForgeArchive").getCompound("tag").getCompound("Stats");
        stats.putBoolean("Broken", true);
        assertFalse(Stats.read(root, PICKAXE).active());
        assertFalse(RecoveredTinkers.consume(root, PICKAXE, 2));
        stats.remove("Broken");
        stats.putFloat("MiningSpeed", Float.NaN);
        assertNull(Stats.read(root, PICKAXE));
        root = saved(PICKAXE.source);
        root.putInt("ContentForgeWear", 47);
        assertNull(Stats.read(root, PICKAXE));
    }

    @Test void leggingsWeightDefenseAndRequireTheRightIdentityAndSlot(@TempDir Path world) throws Exception {
        var file = world.resolve("recovered-items.json");
        String manifest = "{\"stored_conarm_leggings\":{\"single\":true,\"equipment\":\"legs\","
            + "\"recovery\":\"tinker\",\"source\":\"conarm:leggings\"}}";
        Files.writeString(file, manifest);
        var spec = RecoveredGoods.read(world).get("stored_conarm_leggings");
        assertEquals(LEGGINGS, spec.tinker());
        assertEquals(EquipmentSlot.LEGS, spec.equipment());
        var stats = Stats.read(saved(LEGGINGS.source), LEGGINGS);
        assertEquals(3, stats.armor());
        assertEquals(2, stats.toughness());
        for (String invalid : new String[]{manifest.replace("legs", "head"), manifest.replace("true", "false"),
            manifest.replace("conarm:leggings", "tconstruct:hammer")}) {
            Files.writeString(file, invalid);
            assertThrows(IllegalArgumentException.class, () -> RecoveredGoods.read(world));
        }
    }
}
