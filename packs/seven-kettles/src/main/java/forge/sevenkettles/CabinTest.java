package forge.sevenkettles;

import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.registry.Registries;
import net.minecraft.structure.StructurePlacementData;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.math.BlockPos;

public class CabinTest implements FabricGameTest {
    @GameTest(templateName = EMPTY_STRUCTURE)
    public void crookedStill(TestContext context) {
        var world = context.getWorld();
        var template = world.getStructureTemplateManager().getTemplate(SevenKettles.id("crooked_still")).orElseThrow();
        var pos = context.getAbsolutePos(new BlockPos(4, 0, 0));
        context.assertTrue(template.place(world, pos, pos, new StructurePlacementData(), world.random, 2), "Template placement");
        context.assertTrue(world.getBlockState(pos.add(5,3,7)).getLuminance() == 14, "Tallow light");
        context.assertTrue(world.isAir(pos.add(3,3,0)), "Cabin doorway");
        int count = 0;
        for (var id : Registries.ITEM.getIds()) {
            if (!id.getNamespace().equals("seven_kettles") || SevenKettles.ITEMS.containsKey(id.getPath())) continue;
            context.assertTrue(world.getRecipeManager().get(id).isPresent(), "Missing recipe " + id);
            count++;
        }
        context.assertTrue(count == 61, "Expected 61 kit recipes");
        var registry = world.getRegistryManager().get(net.minecraft.registry.RegistryKeys.STRUCTURE_SET);
        context.assertTrue(registry.containsId(SevenKettles.id("witch_hut")), "Missing worldgen set");
        context.assertTrue(registry.containsId(SevenKettles.id("blood_court")), "Missing blood court set");
        var biomes = world.getRegistryManager().get(net.minecraft.registry.RegistryKeys.BIOME);
        for (String biome : new String[]{"desecrated_swamp", "goat_farm", "lonely_mountain"})
            context.assertTrue(biomes.containsId(SevenKettles.id(biome)), "Missing biome " + biome);
        for (var tier : Tier.values()) {
            // Leave each site its own airspace. Sparse templates preserve existing blocks.
            var hutPos = pos.add(0, 66 + tier.ordinal() * 26, 0);
            var set = tier == Tier.REEDWIFE ? "witch_hut" : tier.id + "_hut";
            context.assertTrue(registry.containsId(SevenKettles.id(set)), "Missing set " + set);
            var hut = world.getStructureTemplateManager().getTemplate(SevenKettles.id("huts/" + tier.id)).orElseThrow();
            context.assertTrue(hut.place(world, hutPos, hutPos, new StructurePlacementData(), world.random, 2), tier.id);
            context.assertTrue(world.isAir(hutPos.add(hut.getSize().getX()/2,5,3)), "Blocked entrance " + tier.id);
        }
        var hall = world.getStructureTemplateManager().getTemplate(SevenKettles.id("witch_hall")).orElseThrow();
        var origin = pos.add(0,20,0);
        context.assertTrue(hall.place(world, origin, origin, new StructurePlacementData(), world.random, 2), "Hall placement");
        context.assertTrue(world.getBlockState(origin.add(11,5,12)).getLuminance() == 14, "Missing centerpiece");
        var bounds = net.minecraft.util.math.Box.enclosing(origin, origin.add(hall.getSize()));
        int items = world.getOtherEntities(null, bounds, entity -> entity.getCommandTags().contains("kettle_gallery")).size();
        context.assertTrue(items == 28, "Expected 28 item displays, got " + items);
        var viewer = java.util.UUID.randomUUID();
        context.assertTrue(WitchHall.cast(world, origin, viewer) == 7, "Expected all seven portraits");
        context.assertTrue(WitchHall.cast(world, origin, viewer) == 0, "Duplicate portraits");
        String[] sites = {"red_tide_court", "vesper_cloister", "sanguine_belfry"};
        int[] widths = {17, 19, 15}, centers = {8, 12, 11};
        for (int i = 0; i < sites.length; i++) {
            var siteTemplate = world.getStructureTemplateManager().getTemplate(SevenKettles.id("blood/" + sites[i])).orElseThrow();
            var sitePos = pos.add(i * 24, 40, 0);
            context.assertTrue(siteTemplate.place(world, sitePos, sitePos, new StructurePlacementData(), world.random, 2),
                    "Blood site placement " + sites[i]);
            if (i == 0) {
                var fontPos = sitePos.add(widths[i] / 2, 2, centers[i]);
                context.assertTrue(world.getBlockState(fontPos).isOf(Registries.BLOCK.get(SevenKettles.id("blood_font"))),
                        "Blood font click target");
                context.assertTrue(CabinKit.Piece.ringFont(world, fontPos, true), "Empty-hand blood font click effect");
                context.assertTrue(!CabinKit.Piece.ringFont(world, fontPos, false), "Held item must not ring font");
            }
        }
        context.complete();
    }
}
