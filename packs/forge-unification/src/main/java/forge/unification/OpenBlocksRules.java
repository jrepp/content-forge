// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.function.IntPredicate;

/** Artemis uses the original 20-block search with no XP cost or intervening block limit. */
final class OpenBlocksRules {
    static final int CAPACITY = 16_000;

    static int level(int volume) {
        if (volume < 0 || volume > CAPACITY) throw new IllegalArgumentException("Invalid OpenBlocks XP volume");
        return (volume + 999) / 1000;
    }

    static int destination(int start, int direction, IntPredicate usable) {
        if (direction != 1 && direction != -1) throw new IllegalArgumentException("Invalid elevator direction");
        for (int distance = 1; distance <= 20; distance++) {
            int y = start + direction * distance;
            if (usable.test(y)) return y;
        }
        return start;
    }

    private OpenBlocksRules() {}
}
