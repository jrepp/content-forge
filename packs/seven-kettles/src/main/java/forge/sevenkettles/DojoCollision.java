package forge.sevenkettles;

import com.google.gson.Gson;
import net.minecraft.entity.Entity;
import net.minecraft.entity.projectile.ProjectileUtil;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;

final class DojoCollision {
    private static final Gson JSON = new Gson();

    private DojoCollision() { }

    /** Uses the game's normal movement clipper on probe boxes without moving an actor. */
    static String sample(ServerWorld world, ServerPlayerEntity player, CourtWitch witch, BlockPos center) {
        Box body = witch.getBoundingBox();
        Vec3d focalPoint = body.getCenter();
        Vec3d rayStart = focalPoint.add(0, 0, 2.7);
        var ray = ProjectileUtil.raycast(player, rayStart, focalPoint, new Box(focalPoint, rayStart).expand(.25),
                entity -> entity == witch && entity.isAttackable(), rayStart.squaredDistanceTo(focalPoint));

        Box floor = at(player, center.getX() + .5, center.getY() + .02, center.getZ() + 6.5);
        Box wall = at(player, center.getX() + 7.5, center.getY() + .02, center.getZ() + 4.5);
        Box clear = at(player, center.getX() - 4.5, center.getY() + .02, center.getZ() + 6.5);
        double down = clip(world, player, floor, new Vec3d(0, -1, 0)).y;
        double intoWall = clip(world, player, wall, new Vec3d(3, 0, 0)).x;
        double acrossClearFloor = clip(world, player, clear, new Vec3d(1, 0, 0)).x;

        double overlapY = Math.max(body.minY, center.getY() + .02);
        Box crossing = at(player, focalPoint.x, overlapY, body.maxZ + .5);
        var advance = new Vec3d(0, 0, -(body.getLengthZ() + 1));
        int solidShapes = world.getEntityCollisions(player, crossing.stretch(advance)).size();
        var actual = clip(world, player, crossing, advance);

        return JSON.toJson(new Sample(witch.tier.id, witch.getId(), body.getLengthX(), body.getLengthY(),
                body.getLengthZ(), witch.isPushable(), solidShapes, advance.z, actual.z, down, intoWall,
                acrossClearFloor, ray == null ? -1 : ray.getEntity().getId(),
                ray == null ? -1 : rayStart.distanceTo(ray.getPos())));
    }

    private static Box at(ServerPlayerEntity player, double x, double y, double z) {
        return player.getBoundingBox().offset(x - player.getX(), y - player.getY(), z - player.getZ());
    }

    private static Vec3d clip(ServerWorld world, ServerPlayerEntity player, Box box, Vec3d motion) {
        return Entity.adjustMovementForCollisions(player, motion, box, world,
                world.getEntityCollisions(player, box.stretch(motion)));
    }

    private record Sample(String variant, int entity, double width, double height, double depth,
                          boolean pushable, int solidBodyShapes, double requestedBodyMovement, double actualBodyMovement,
                          double floorMovement, double wallMovement, double freeMovement,
                          int rayEntity, double rayDistance) { }
}
