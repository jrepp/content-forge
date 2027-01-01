package forge.lanternroad;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.Map;
import net.fabricmc.fabric.api.gametest.v1.FabricGameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.gametest.framework.GameTest;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.TicketType;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

public final class CompanyTest implements FabricGameTest {
    private static final TicketType<Integer> REGROUP_TEST =
            TicketType.create("lantern_road_regroup_test", Comparator.<Integer>naturalOrder(), 120);

    @GameTest(template = EMPTY_STRUCTURE, batch = "lantern_company_journey", timeoutTicks = 120)
    public void companyFollows(GameTestHelper context) {
        var world = context.getLevel();
        BlockPos origin = context.absolutePos(new BlockPos(1, 3, 1));
        BlockPos regroup = origin.east(34);
        world.getChunkSource().addRegionTicket(REGROUP_TEST, new ChunkPos(regroup), 2, regroup.hashCode());
        layFloor(context, origin, -4, 39);
        context.assertTrue(Company.spawnParty(world, origin), "No company spawned on level ground");
        context.assertFalse(Company.spawnParty(world, origin), "Second spawn at the same site duplicated the company");

        Map<Company.Role, RoadMob> party = new EnumMap<>(Company.Role.class);
        for (RoadMob mob : world.getEntitiesOfClass(RoadMob.class, AABB.ofSize(Vec3.atCenterOf(origin), 9, 5, 9),
                candidate -> true)) {
            context.assertTrue(party.putIfAbsent(mob.role, mob) == null, "Duplicate character " + mob.role.id);
        }
        context.assertTrue(party.size() == 8, "Expected the wizard and seven different halflings");
        RoadMob wizard = party.get(Company.Role.WIZARD);
        RoadMob pip = party.get(Company.Role.PIP);
        wizard.setNoAi(true);
        for (var member : party.values()) {
            if (member != wizard) context.assertTrue(member.guide() == wizard, "Missing guide for " + member.role.id);
        }

        CompoundTag roster = wizard.saveWithoutId(new CompoundTag());
        CompoundTag pipData = pip.saveWithoutId(new CompoundTag());
        wizard.load(roster);
        pip.load(pipData);
        context.assertTrue(pip.guide() == wizard, "Company link was lost after an NBT round trip");

        Vec3 near = Vec3.atBottomCenterOf(origin.east(9));
        wizard.teleportToWithTicket(near.x, near.y, near.z);
        double before = pip.distanceToSqr(wizard);
        context.runAfterDelay(45, () -> {
            context.assertTrue(pip.distanceToSqr(wizard) < before - 20, "Pip did not navigate toward the wizard");
            Vec3 start = Vec3.atBottomCenterOf(origin.north(2));
            pip.teleportToWithTicket(start.x, start.y, start.z);
            Vec3 far = Vec3.atBottomCenterOf(regroup);
            wizard.teleportToWithTicket(far.x, far.y, far.z);
        });
        context.runAfterDelay(80, () -> {
            context.assertTrue(pip.distanceToSqr(wizard) < 16, "Pip failed to regroup with the wizard");
            context.succeed();
        });
    }

    @GameTest(template = EMPTY_STRUCTURE, batch = "lantern_company_combat", timeoutTicks = 90)
    public void enemiesTargetCompany(GameTestHelper context) {
        BlockPos origin = context.absolutePos(new BlockPos(1, 3, 1));
        layFloor(context, origin, -4, 10);
        RoadMob wizard = context.spawn(Company.TYPES.get(Company.Role.WIZARD), new BlockPos(1, 3, 1));
        RoadMob scout = context.spawn(Company.TYPES.get(Company.Role.ORC_SCOUT), new BlockPos(7, 3, 1));
        RoadMob clover = context.spawn(Company.TYPES.get(Company.Role.CLOVER), new BlockPos(-2, 3, 1));

        context.runAfterDelay(30, () -> {
            context.assertTrue(wizard.getTarget() == scout || scout.getHealth() < scout.getMaxHealth(),
                    "Wizard failed to engage an orc approaching the company");
            context.assertTrue(scout.getTarget() == wizard || wizard.getHealth() < wizard.getMaxHealth(),
                    "Orc failed to engage a nearby traveller");
            context.assertTrue(clover.getTarget() == null, "Halflings should avoid combat");
            context.succeed();
        });
    }

    private static void layFloor(GameTestHelper context, BlockPos origin, int west, int east) {
        for (BlockPos pos : BlockPos.betweenClosed(origin.offset(west, -1, -5), origin.offset(east, -1, 5))) {
            context.getLevel().setBlockAndUpdate(pos, Blocks.STONE.defaultBlockState());
        }
    }
}
