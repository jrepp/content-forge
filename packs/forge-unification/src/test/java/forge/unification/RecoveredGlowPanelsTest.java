// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraft.SharedConstants;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.TagParser;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.FluidState;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

final class RecoveredGlowPanelsTest {
    @BeforeAll static void start() { SharedConstants.tryDetectVersion(); }

    @Test void eachDropReattachesToAnyFaceWithoutLosingItsDye() {
        for (int panel = 0; panel < 96; panel++) {
            var tag = RecoveredGlowPanels.dyeTag(panel);
            assertEquals(1 + panel % 16, tag.getInt("CustomModelData"));
            for (var clicked : Direction.values()) {
                int next = RecoveredGlowPanels.placement(clicked, tag);
                assertEquals(clicked.getOpposite(), RecoveredGlowPanels.support(next));
                assertEquals(panel % 16, next % 16);
                assertEquals(tag, RecoveredGlowPanels.dyeTag(next));
            }
        }
    }

    @Test void invalidModelsCannotOverrideTheMountingFace() throws Exception {
        for (var invalid : new String[]{"{CustomModelData:0}", "{CustomModelData:17}", "{CustomModelData:1b}",
                "{BlockStateTag:{panel:2}}", "{BlockEntityTag:{}}"})
            assertEquals(-1, RecoveredGlowPanels.placement(Direction.EAST, TagParser.parseTag(invalid)));
        assertEquals(15, RecoveredGlowPanels.placement(Direction.UP, null));
        assertThrows(IllegalArgumentException.class, () -> RecoveredGlowPanels.support(96));
    }

    @Test void onlyTheClickedSolidWallCanSupportThePanel() {
        Bootstrap.bootStrap();
        var pos = new BlockPos(0, 64, 0);
        class Wall implements BlockGetter {
            BlockPos wall;
            public BlockState getBlockState(BlockPos p) { return (p.equals(wall) ? Blocks.STONE : Blocks.AIR).defaultBlockState(); }
            public BlockEntity getBlockEntity(BlockPos p) { return null; }
            public FluidState getFluidState(BlockPos p) { return getBlockState(p).getFluidState(); }
            public int getHeight() { return 256; }
            public int getMinBuildHeight() { return 0; }
        }
        Wall world = new Wall();
        for (Direction clicked : Direction.values()) {
            int panel = RecoveredGlowPanels.placement(clicked, RecoveredGlowPanels.dyeTag(2));
            world.wall = pos.relative(clicked.getOpposite());
            assertTrue(RecoveredGlowPanels.supported(panel, world, pos));
            world.wall = pos.relative(clicked);
            assertFalse(RecoveredGlowPanels.supported(panel, world, pos));
            world.wall = null;
            assertFalse(RecoveredGlowPanels.supported(panel, world, pos));
        }
    }

    @Test void upgradeRetainsDyeCountAndSlot() throws Exception {
        var items = new ListTag();
        items.add(TagParser.parseTag("{id:\"forge_unification:recovered_panel\",Slot:3b,Count:4b,Damage:0s,tag:{CustomModelData:3}}"));
        CompoundTag stack = RecoveredMachines.upgrade(items, id -> true).getCompound(0);
        assertEquals(3, stack.getByte("Slot"));
        assertEquals(4, stack.getByte("Count"));
        assertEquals(66, RecoveredGlowPanels.placement(Direction.EAST, stack.getCompound("tag")));
    }
}
