package forge.lanternroad;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.Map;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.block.Blocks;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.server.world.ChunkTicketType;
import net.minecraft.test.GameTest;
import net.minecraft.test.TestContext;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.ChunkPos;
import net.minecraft.util.math.Vec3d;

public final class CompanyTest implements FabricGameTest {
    private static final ChunkTicketType<Integer> REGROUP_TEST =
            ChunkTicketType.create("lantern_road_regroup_test", Comparator.<Integer>naturalOrder(), 120);

    @GameTest(templateName = EMPTY_STRUCTURE, batchId = "lantern_company_journey", tickLimit = 120)
    public void companyFollows(TestContext context) {
        var world = context.getWorld();
        BlockPos origin = context.getAbsolutePos(new BlockPos(1, 3, 1));
        BlockPos regroup = origin.east(34);
        world.getChunkManager().addTicket(REGROUP_TEST, new ChunkPos(regroup), 2, regroup.hashCode());
        layFloor(context, origin, -4, 39);
        context.assertTrue(Company.spawnParty(world, origin), "No company spawned on level ground");
        context.assertFalse(Company.spawnParty(world, origin), "Second spawn at the same site duplicated the company");

        Map<Company.Role, RoadMob> party = new EnumMap<>(Company.Role.class);
        for (RoadMob mob : world.getEntitiesByClass(RoadMob.class, Box.of(Vec3d.ofCenter(origin), 9, 5, 9),
                candidate -> true)) {
            context.assertTrue(party.putIfAbsent(mob.role, mob) == null, "Duplicate character " + mob.role.id);
        }
        context.assertTrue(party.size() == 8, "Expected the wizard and seven different halflings");
        RoadMob wizard = party.get(Company.Role.WIZARD);
        RoadMob pip = party.get(Company.Role.PIP);
        wizard.setAiDisabled(true);
        for (var member : party.values()) {
            if (member != wizard) context.assertTrue(member.guide() == wizard, "Missing guide for " + member.role.id);
        }

        NbtCompound roster = wizard.writeNbt(new NbtCompound());
        NbtCompound pipData = pip.writeNbt(new NbtCompound());
        wizard.readNbt(roster);
        pip.readNbt(pipData);
        context.assertTrue(pip.guide() == wizard, "Company link was lost after an NBT round trip");

        Vec3d near = Vec3d.ofBottomCenter(origin.east(9));
        wizard.teleport(near.x, near.y, near.z);
        double before = pip.squaredDistanceTo(wizard);
        context.waitAndRun(45, () -> {
            context.assertTrue(pip.squaredDistanceTo(wizard) < before - 20, "Pip did not navigate toward the wizard");
            Vec3d start = Vec3d.ofBottomCenter(origin.north(2));
            pip.teleport(start.x, start.y, start.z);
            Vec3d far = Vec3d.ofBottomCenter(regroup);
            wizard.teleport(far.x, far.y, far.z);
        });
        context.waitAndRun(80, () -> {
            context.assertTrue(pip.squaredDistanceTo(wizard) < 16, "Pip failed to regroup with the wizard");
            context.complete();
        });
    }

    @GameTest(templateName = EMPTY_STRUCTURE, batchId = "lantern_company_combat", tickLimit = 90)
    public void enemiesTargetCompany(TestContext context) {
        BlockPos origin = context.getAbsolutePos(new BlockPos(1, 3, 1));
        layFloor(context, origin, -4, 10);
        RoadMob wizard = context.spawnEntity(Company.TYPES.get(Company.Role.WIZARD), new BlockPos(1, 3, 1));
        RoadMob scout = context.spawnEntity(Company.TYPES.get(Company.Role.ORC_SCOUT), new BlockPos(7, 3, 1));
        RoadMob clover = context.spawnEntity(Company.TYPES.get(Company.Role.CLOVER), new BlockPos(-2, 3, 1));

        context.waitAndRun(30, () -> {
            context.assertTrue(wizard.getTarget() == scout || scout.getHealth() < scout.getMaxHealth(),
                    "Wizard failed to engage an orc approaching the company");
            context.assertTrue(scout.getTarget() == wizard || wizard.getHealth() < wizard.getMaxHealth(),
                    "Orc failed to engage a nearby traveller");
            context.assertTrue(clover.getTarget() == null, "Halflings should avoid combat");
            context.complete();
        });
    }

    private static void layFloor(TestContext context, BlockPos origin, int west, int east) {
        for (BlockPos pos : BlockPos.iterate(origin.add(west, -1, -5), origin.add(east, -1, 5))) {
            context.getWorld().setBlockState(pos, Blocks.STONE.getDefaultState());
        }
    }
}
