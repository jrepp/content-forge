package forge.sevenkettles;

import net.minecraft.core.particles.SimpleParticleType;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

/** Small, bounded server-owned projectile. The particle trail only presents its position. */
final class BrewShot {
    private Vec3 position;
    private Vec3 velocity;
    private final SimpleParticleType trail;
    private int ticks = 30;

    BrewShot(Vec3 start, Vec3 target, double speed, double lift, SimpleParticleType trail) {
        position = start;
        velocity = target.subtract(start).normalize().scale(speed).add(0, lift, 0);
        this.trail = trail;
    }

    Vec3 position() {
        return position;
    }

    boolean advance(ServerLevel world, CourtWitch caster) {
        var next = position.add(velocity);
        var hit = world.clip(new ClipContext(position, next, ClipContext.Block.COLLIDER,
                ClipContext.Fluid.NONE, caster));
        position = hit.getType() == HitResult.Type.MISS ? next : hit.getLocation();
        velocity = velocity.add(0, -.04, 0);
        world.sendParticles(trail, position.x, position.y, position.z, 3, .06, .06, .06, .005);
        double horizontal = position.subtract(caster.courtOrigin()).horizontalDistanceSqr();
        return --ticks > 0 && horizontal <= 121 && hit.getType() == HitResult.Type.MISS;
    }

    void impact(ServerLevel world) {
        world.sendParticles(trail, position.x, position.y, position.z, 13, .34, .16, .34, .025);
    }
}
