// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

final class OpenBlocksRulesTest {
    @Test void elevatorChoosesNearestUsableFloorWithinOriginalRange() {
        assertEquals(84, OpenBlocksRules.destination(64, 1, y -> y == 84));
        assertEquals(54, OpenBlocksRules.destination(64, -1, y -> y == 54 || y == 51));
        assertEquals(64, OpenBlocksRules.destination(64, -1, y -> y == 43));
        assertThrows(IllegalArgumentException.class, () -> OpenBlocksRules.destination(64, 0, y -> true));
    }

    @Test void bucketStagesKeepSmallBalancesVisibleAndRejectOverflow() {
        assertEquals(0, OpenBlocksRules.level(0));
        assertEquals(1, OpenBlocksRules.level(2));
        assertEquals(1, OpenBlocksRules.level(1000));
        assertEquals(2, OpenBlocksRules.level(1001));
        assertEquals(16, OpenBlocksRules.level(16000));
        assertThrows(IllegalArgumentException.class, () -> OpenBlocksRules.level(16001));
        assertThrows(IllegalArgumentException.class, () -> OpenBlocksRules.level(-1));
    }
}
