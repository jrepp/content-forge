package forge.veilstone;

import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.Registries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings;

public class CryptTest implements FabricGameTest {
    @GameTest(template = EMPTY_STRUCTURE)
    public void placeCrypt(GameTestHelper context) {
        var world = context.getLevel();
        var id = new ResourceLocation("veilstone", "crypt");
        var registries = world.registryAccess();
        context.assertTrue(registries.registryOrThrow(Registries.STRUCTURE_SET).containsKey(id), "Missing crypt set");
        context.assertTrue(registries.registryOrThrow(Registries.STRUCTURE).containsKey(id), "Missing crypt");
        var template = world.getStructureManager().get(id).orElseThrow();
        var pos = context.absolutePos(new BlockPos(4, 0, 0));
        context.assertTrue(template.placeInWorld(world, pos, pos, new StructurePlaceSettings(), world.random, 2), "Placement failed");
        context.assertTrue(world.getBlockState(pos.above(1).east(3).above(4)).getLightEmission() == 11, "Missing beacon");
        context.succeed();
    }
}
