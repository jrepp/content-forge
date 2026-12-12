package forge.veilstone;

import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.structure.StructurePlacementData;

public class CryptTest implements FabricGameTest {
    @GameTest(templateName = EMPTY_STRUCTURE)
    public void placeCrypt(TestContext context) {
        var world = context.getWorld();
        var id = new Identifier("veilstone", "crypt");
        var registries = world.getRegistryManager();
        context.assertTrue(registries.get(RegistryKeys.STRUCTURE_SET).containsId(id), "Missing crypt set");
        context.assertTrue(registries.get(RegistryKeys.STRUCTURE).containsId(id), "Missing crypt");
        var template = world.getStructureTemplateManager().getTemplate(id).orElseThrow();
        var pos = context.getAbsolutePos(new BlockPos(4, 0, 0));
        context.assertTrue(template.place(world, pos, pos, new StructurePlacementData(), world.random, 2), "Placement failed");
        context.assertTrue(world.getBlockState(pos.up(1).east(3).up(4)).getLuminance() == 11, "Missing beacon");
        context.complete();
    }
}
