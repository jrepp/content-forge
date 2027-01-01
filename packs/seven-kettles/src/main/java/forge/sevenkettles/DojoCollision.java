package forge.sevenkettles;

import com.google.gson.Gson;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.projectile.ProjectileUtil;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

final class DojoCollision {
    private static final Gson JSON = new Gson();

    private DojoCollision() { }

    /** Uses the game's normal movement clipper on probe boxes without moving an actor. */
    static String sample(ServerLevel world, ServerPlayer player, CourtWitch witch, BlockPos center) {
        AABB body = witch.getBoundingBox();
        Vec3 focalPoint = body.getCenter();
        Vec3 rayStart = focalPoint.add(0, 0, 2.7);
        var ray = ProjectileUtil.getEntityHitResult(player, rayStart, focalPoint, new AABB(focalPoint, rayStart).inflate(.25),
                entity -> entity == witch && entity.isAttackable(), rayStart.distanceToSqr(focalPoint));

        AABB floor = at(player, center.getX() + .5, center.getY() + .02, center.getZ() + 6.5);
        AABB wall = at(player, center.getX() + 7.5, center.getY() + .02, center.getZ() + 4.5);
        AABB clear = at(player, center.getX() - 4.5, center.getY() + .02, center.getZ() + 6.5);
        double down = clip(world, player, floor, new Vec3(0, -1, 0)).y;
        double intoWall = clip(world, player, wall, new Vec3(3, 0, 0)).x;
        double acrossClearFloor = clip(world, player, clear, new Vec3(1, 0, 0)).x;

        double overlapY = Math.max(body.minY, center.getY() + .02);
        AABB crossing = at(player, focalPoint.x, overlapY, body.maxZ + .5);
        var advance = new Vec3(0, 0, -(body.getZsize() + 1));
        int solidShapes = world.getEntityCollisions(player, crossing.expandTowards(advance)).size();
        var actual = clip(world, player, crossing, advance);

        return JSON.toJson(new Sample(witch.tier.id, witch.getId(), body.getXsize(), body.getYsize(),
                body.getZsize(), witch.isPushable(), solidShapes, advance.z, actual.z, down, intoWall,
                acrossClearFloor, ray == null ? -1 : ray.getEntity().getId(),
                ray == null ? -1 : rayStart.distanceTo(ray.getLocation())));
    }

    private static AABB at(ServerPlayer player, double x, double y, double z) {
        return player.getBoundingBox().move(x - player.getX(), y - player.getY(), z - player.getZ());
    }

    private static Vec3 clip(ServerLevel world, ServerPlayer player, AABB box, Vec3 motion) {
        return Entity.collideBoundingBox(player, motion, box, world,
                world.getEntityCollisions(player, box.expandTowards(motion)));
    }

    private record Sample(String variant, int entity, double width, double height, double depth,
                          boolean pushable, int solidBodyShapes, double requestedBodyMovement, double actualBodyMovement,
                          double floorMovement, double wallMovement, double freeMovement,
                          int rayEntity, double rayDistance) { }
}
