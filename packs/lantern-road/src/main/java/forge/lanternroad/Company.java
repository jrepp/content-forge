package forge.lanternroad;

import static net.minecraft.commands.Commands.literal;

import forge.kit.KitPlatform;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.fabricmc.fabric.api.object.builder.v1.entity.FabricDefaultAttributeRegistry;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.SpawnEggItem;
import net.minecraft.world.level.pathfinder.BlockPathTypes;
import net.minecraft.world.level.pathfinder.WalkNodeEvaluator;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

public final class Company {
    static final Map<Role, EntityType<RoadMob>> TYPES = new EnumMap<>(Role.class);

    enum Role {
        WIZARD("wizard", .82f, 2.8f, 2.1f, 34, .25, 5, 0x243138, 0xDBA954, 0, 0),
        PIP("pip", .58f, 1.08f, .87f, 12, .30, 1, 0xAD533E, 0xE0BD7D, 0, -2),
        CLOVER("clover", .62f, 1.25f, .99f, 14, .30, 1, 0x405F46, 0xB8D290, 2, -2),
        BRAMBLE("bramble", .68f, 1.19f, .94f, 16, .29, 1, 0x553447, 0xB28093, 2, 0),
        FEN("fen", .60f, 1.44f, 1.11f, 14, .31, 1, 0x38636B, 0xAAC5B9, 2, 2),
        RUE("rue", .60f, 1.13f, .89f, 14, .30, 1, 0x524B72, 0xE0C977, 0, 2),
        MOSS("moss", .62f, 1.02f, .82f, 16, .29, 1, 0x546443, 0xCADE80, -2, 2),
        LARK("lark", .62f, 1.31f, 1.05f, 14, .31, 1, 0xA96939, 0xD4C2A5, -2, 0),
        CINDERHART("cinderhart", 2.08f, 3.95f, 2.89f, 110, .23, 11, 0x2D2425, 0xFA741F, 0, 0),
        ORC_SCOUT("orc_scout", .80f, 1.75f, 1.48f, 20, .33, 4, 0x585946, 0xA69E70, 0, 0),
        ORC_GUARD("orc_guard", .91f, 2.00f, 1.68f, 30, .26, 6, 0x4C5140, 0x77817B, 0, 0),
        ORC_CHIEF("orc_chief", 1.08f, 2.25f, 1.90f, 46, .25, 8, 0x3D4338, 0xBD8662, 0, 0);

        final String id;
        final float width;
        final float height;
        final float eyeHeight;
        final double health;
        final double speed;
        final double damage;
        final int primaryColor;
        final int secondaryColor;
        final int column;
        final int row;

        Role(String id, float width, float height, float eyeHeight, double health, double speed,
             double damage, int primaryColor, int secondaryColor, int column, int row) {
            this.id = id;
            this.width = width;
            this.height = height;
            this.eyeHeight = eyeHeight;
            this.health = health;
            this.speed = speed;
            this.damage = damage;
            this.primaryColor = primaryColor;
            this.secondaryColor = secondaryColor;
            this.column = column;
            this.row = row;
        }

        boolean hostile() {
            return ordinal() >= CINDERHART.ordinal();
        }

        boolean halfling() {
            return this != WIZARD && !hostile();
        }

        BlockPos formationPosition(BlockPos center) {
            return center.offset(column, 0, row);
        }
    }

    static void register() {
        for (Role role : Role.values()) {
            var builder = EntityType.Builder.<RoadMob>of((entityType, world) -> role.hostile()
                                    ? new RoadMob.Enemy(entityType, world, role) : new RoadMob(entityType, world, role),
                                    role.hostile() ? MobCategory.MONSTER : MobCategory.CREATURE)
                    .sized(role.width, role.height).clientTrackingRange(10);
            if (role == Role.CINDERHART) builder.fireImmune();
            EntityType<RoadMob> type = Registry.register(BuiltInRegistries.ENTITY_TYPE, LanternRoad.id(role.id),
                    builder.build());
            TYPES.put(role, type);
            FabricDefaultAttributeRegistry.register(type, RoadMob.attributes(role));
            KitPlatform.behavior(type, RoadMob::tickJourney);
            Item egg = Registry.register(BuiltInRegistries.ITEM, LanternRoad.id(role.id + "_spawn_egg"),
                    new SpawnEggItem(type, role.primaryColor, role.secondaryColor, new Item.Properties()));
            ItemGroupEvents.modifyEntriesEvent(CreativeModeTabs.SPAWN_EGGS).register(entries -> entries.accept(egg));
        }

        CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) ->
                dispatcher.register(literal("lanternroad").requires(source -> source.hasPermission(2))
                        .then(literal("company").executes(context -> {
                            var source = context.getSource();
                            BlockPos origin = BlockPos.containing(source.getPosition());
                            var population = KitPlatform.populations().get(LanternRoad.id("company"));
                            List<BlockPos> sites = List.of(origin, origin.east(4), origin.west(4), origin.south(4), origin.north(4));
                            if (sites.stream().noneMatch(site -> population.spawn(source.getLevel(), site))) {
                                source.sendFailure(Component.translatable("command.lantern_road.company.failed"));
                                return 0;
                            }
                            source.sendSuccess(() -> Component.translatable("command.lantern_road.company.success"), true);
                            return 1;
                        }))));
    }

    /** Place the whole company together. The calling site owns any once-only worldgen stamp. */
    public static boolean spawnParty(ServerLevel world, BlockPos origin) {
        if (!world.getEntitiesOfClass(RoadMob.class, AABB.ofSize(Vec3.atCenterOf(origin), 48, 32, 48),
                mob -> mob.role == Role.WIZARD && mob.hasCompany() && mob.isAlive()).isEmpty()) {
            return false;
        }
        List<RoadMob> party = new ArrayList<>();
        for (Role role : Role.values()) {
            if (role.hostile()) continue;
            RoadMob member = TYPES.get(role).create(world);
            if (member == null) return false;
            Vec3 destination = findFooting(world, member, role.formationPosition(origin));
            if (destination == null) return false;
            member.moveTo(destination.x, destination.y, destination.z, world.random.nextFloat() * 360, 0);
            party.add(member);
        }
        RoadMob wizard = party.get(0);
        for (RoadMob member : party) {
            if (member != wizard) wizard.admit(member);
        }
        List<RoadMob> spawned = new ArrayList<>();
        for (RoadMob member : party) {
            if (!world.addFreshEntity(member)) {
                spawned.forEach(RoadMob::discard);
                return false;
            }
            spawned.add(member);
        }
        return true;
    }

    static Vec3 findFooting(ServerLevel world, RoadMob mob, BlockPos position) {
        for (int offset : new int[]{0, 1, -1, 2, -2, 3, -3}) {
            BlockPos feet = position.above(offset);
            if (!world.hasChunkAt(feet) || !world.getWorldBorder().isWithinBounds(feet)) continue;
            BlockPos floor = feet.below();
            if (!world.getBlockState(floor).isFaceSturdy(world, floor, Direction.UP)
                    || WalkNodeEvaluator.getBlockPathTypeStatic(world, feet.mutable()) != BlockPathTypes.WALKABLE) continue;
            Vec3 center = Vec3.atBottomCenterOf(feet);
            AABB bounds = mob.getBoundingBox().move(center.subtract(mob.position()));
            if (world.noCollision(mob, bounds) && !world.containsAnyLiquid(bounds)
                    && world.getEntities(mob, bounds, entity -> entity instanceof RoadMob
                            || entity instanceof Player).isEmpty()) {
                return center;
            }
        }
        return null;
    }
}
