package forge.sevenkettles;

import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings;

public class CabinTest implements FabricGameTest {
    @GameTest(template = EMPTY_STRUCTURE)
    public void crookedStill(GameTestHelper context) {
        var world = context.getLevel();
        var template = world.getStructureManager().get(SevenKettles.id("crooked_still")).orElseThrow();
        var pos = context.absolutePos(new BlockPos(4, 0, 0));
        context.assertTrue(template.placeInWorld(world, pos, pos, new StructurePlaceSettings(), world.random, 2), "Template placement");
        context.assertTrue(world.getBlockState(pos.offset(5,3,7)).getLightEmission() == 14, "Tallow light");
        context.assertTrue(world.isEmptyBlock(pos.offset(3,3,0)), "Cabin doorway");
        int count = 0;
        for (var id : BuiltInRegistries.ITEM.keySet()) {
            if (!id.getNamespace().equals("seven_kettles") || SevenKettles.ITEMS.containsKey(id.getPath())) continue;
            context.assertTrue(world.getRecipeManager().byKey(id).isPresent(), "Missing recipe " + id);
            count++;
        }
        context.assertTrue(count == 61, "Expected 61 kit recipes");
        var registry = world.registryAccess().registryOrThrow(net.minecraft.core.registries.Registries.STRUCTURE_SET);
        context.assertTrue(registry.containsKey(SevenKettles.id("witch_hut")), "Missing worldgen set");
        context.assertTrue(registry.containsKey(SevenKettles.id("blood_court")), "Missing blood court set");
        var biomes = world.registryAccess().registryOrThrow(net.minecraft.core.registries.Registries.BIOME);
        for (String biome : new String[]{"desecrated_swamp", "goat_farm", "lonely_mountain"})
            context.assertTrue(biomes.containsKey(SevenKettles.id(biome)), "Missing biome " + biome);
        for (var tier : Tier.values()) {
            // Leave each site its own airspace. Sparse templates preserve existing blocks.
            var hutPos = pos.offset(0, 66 + tier.ordinal() * 26, 0);
            var set = tier == Tier.REEDWIFE ? "witch_hut" : tier.id + "_hut";
            context.assertTrue(registry.containsKey(SevenKettles.id(set)), "Missing set " + set);
            var hut = world.getStructureManager().get(SevenKettles.id("huts/" + tier.id)).orElseThrow();
            context.assertTrue(hut.placeInWorld(world, hutPos, hutPos, new StructurePlaceSettings(), world.random, 2), tier.id);
            context.assertTrue(world.isEmptyBlock(hutPos.offset(hut.getSize().getX()/2,5,3)), "Blocked entrance " + tier.id);
        }
        var hall = world.getStructureManager().get(SevenKettles.id("witch_hall")).orElseThrow();
        var origin = pos.offset(0,20,0);
        context.assertTrue(hall.placeInWorld(world, origin, origin, new StructurePlaceSettings(), world.random, 2), "Hall placement");
        context.assertTrue(world.getBlockState(origin.offset(11,5,12)).getLightEmission() == 14, "Missing centerpiece");
        var bounds = net.minecraft.world.phys.AABB.encapsulatingFullBlocks(origin, origin.offset(hall.getSize()));
        int items = world.getEntities((net.minecraft.world.entity.Entity) null, bounds, entity -> entity.getTags().contains("kettle_gallery")).size();
        context.assertTrue(items == 28, "Expected 28 item displays, got " + items);
        var viewer = java.util.UUID.randomUUID();
        context.assertTrue(WitchHall.cast(world, origin, viewer) == 7, "Expected all seven portraits");
        context.assertTrue(WitchHall.cast(world, origin, viewer) == 0, "Duplicate portraits");
        String[] sites = {"red_tide_court", "vesper_cloister", "sanguine_belfry"};
        int[] widths = {17, 19, 15}, centers = {8, 12, 11};
        for (int i = 0; i < sites.length; i++) {
            var siteTemplate = world.getStructureManager().get(SevenKettles.id("blood/" + sites[i])).orElseThrow();
            var sitePos = pos.offset(i * 24, 40, 0);
            context.assertTrue(siteTemplate.placeInWorld(world, sitePos, sitePos, new StructurePlaceSettings(), world.random, 2),
                    "Blood site placement " + sites[i]);
            if (i == 0) {
                var fontPos = sitePos.offset(widths[i] / 2, 2, centers[i]);
                context.assertTrue(world.getBlockState(fontPos).is(BuiltInRegistries.BLOCK.get(SevenKettles.id("blood_font"))),
                        "Blood font click target");
                context.assertTrue(CabinKit.Piece.ringFont(world, fontPos, true), "Empty-hand blood font click effect");
                context.assertTrue(!CabinKit.Piece.ringFont(world, fontPos, false), "Held item must not ring font");
            }
        }
        context.succeed();
    }
}
