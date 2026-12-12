package forge.sevenkettles;

import net.minecraft.particle.DefaultParticleType;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

/** Small, bounded server-owned projectile. The particle trail only presents its position. */
final class BrewShot {
    private Vec3d position;
    private Vec3d velocity;
    private final DefaultParticleType trail;
    private int ticks = 30;

    BrewShot(Vec3d start, Vec3d target, double speed, double lift, DefaultParticleType trail) {
        position = start;
        velocity = target.subtract(start).normalize().multiply(speed).add(0, lift, 0);
        this.trail = trail;
    }

    Vec3d position() {
        return position;
    }

    boolean advance(ServerWorld world, CourtWitch caster) {
        var next = position.add(velocity);
        var hit = world.raycast(new RaycastContext(position, next, RaycastContext.ShapeType.COLLIDER,
                RaycastContext.FluidHandling.NONE, caster));
        position = hit.getType() == HitResult.Type.MISS ? next : hit.getPos();
        velocity = velocity.add(0, -.04, 0);
        world.spawnParticles(trail, position.x, position.y, position.z, 3, .06, .06, .06, .005);
        double horizontal = position.subtract(caster.courtOrigin()).horizontalLengthSquared();
        return --ticks > 0 && horizontal <= 121 && hit.getType() == HitResult.Type.MISS;
    }

    void impact(ServerWorld world) {
        world.spawnParticles(trail, position.x, position.y, position.z, 13, .34, .16, .34, .025);
    }
}
