// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

final class RecoveredClaimsTest {
    @Test void usesExactMembershipAndNegativeChunkCoordinates(@TempDir Path dir) throws Exception {
        UUID member = UUID.randomUUID(), visitor = UUID.randomUUID();
        Path file = dir.resolve("claims.json");
        Files.writeString(file, "[{\"x\":-1,\"z\":3,\"members\":[\"" + member + "\"]}]");
        var claims = new RecoveredClaims(file);
        assertTrue(claims.allows(new BlockPos(-1, 75, 48), member));
        assertFalse(claims.allows(new BlockPos(-1, 75, 48), visitor));
        assertFalse(claims.allows(new BlockPos(-16, 65, 63), visitor));
        assertTrue(claims.allows(new BlockPos(-17, 65, 63), visitor));
        assertTrue(claims.allows(new BlockPos(0, 65, 48), visitor));
    }
}
