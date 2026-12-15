package forge.ashenwinter;

import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.projectile.ProjectileEntity;
import net.minecraft.entity.projectile.ProjectileUtil;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.particle.DustParticleEffect;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.hit.EntityHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;
import net.minecraft.world.World;
import org.joml.Vector3f;

public final class ShadowFireball extends ProjectileEntity {
    private static final DustParticleEffect SHADOW =
            new DustParticleEffect(new Vector3f(0.15f, 0.08f, 0.20f), 2.5f);
    private static final DustParticleEffect VIOLET =
            new DustParticleEffect(new Vector3f(0.58f, 0.15f, 0.79f), 1.5f);

    private int flightTicks;

    ShadowFireball(EntityType<? extends ShadowFireball> type, World world) {
        super(type, world);
    }

    @Override
    protected void initDataTracker() {
    }

    @Override
    public void tick() {
        super.tick();
        if (!(getWorld() instanceof ServerWorld world)) return;
        if (++flightTicks > 70) {
            discard();
            return;
        }

        Vec3d velocity = getVelocity();
        Vec3d start = getPos();
        Vec3d end = start.add(velocity);
        HitResult wall = raycast(world, start, end);
        EntityHitResult entity = ProjectileUtil.getEntityCollision(world, this, start, wall.getPos(),
                getBoundingBox().stretch(velocity).expand(1), this::canHit, 0.55f);
        HitResult collision = entity != null ? entity : wall;
        if (collision.getType() != HitResult.Type.MISS) {
            impact(world, collision.getPos());
            discard();
            return;
        }

        setPosition(end);
        Vec3d center = getPos();
        world.spawnParticles(SHADOW, center.x, center.y, center.z, 12, 0.42, 0.42, 0.42, 0);
        world.spawnParticles(VIOLET, center.x, center.y, center.z, 5, 0.17, 0.17, 0.17, 0);
        world.spawnParticles(ParticleTypes.LARGE_SMOKE, center.x, center.y, center.z, 4,
                0.32, 0.32, 0.32, 0.02);
    }

    @Override
    protected boolean canHit(Entity entity) {
        return entity instanceof LivingEntity && !(entity instanceof AshRegent) && super.canHit(entity);
    }

    private HitResult raycast(ServerWorld world, Vec3d from, Vec3d to) {
        return world.raycast(new RaycastContext(
                from, to, RaycastContext.ShapeType.COLLIDER, RaycastContext.FluidHandling.NONE, this));
    }

    private void impact(ServerWorld world, Vec3d center) {
        world.spawnParticles(SHADOW, center.x, center.y, center.z, 50, 0.95, 0.95, 0.95, 0);
        world.spawnParticles(VIOLET, center.x, center.y, center.z, 25, 0.6, 0.6, 0.6, 0);
        world.spawnParticles(ParticleTypes.LARGE_SMOKE, center.x, center.y, center.z, 28,
                0.7, 0.7, 0.7, 0.08);
        world.playSound(null, center.x, center.y, center.z, SoundEvents.ENTITY_GENERIC_EXPLODE,
                SoundCategory.HOSTILE, 1.35f, 0.75f);

        double radius = 2.5;
        Vec3d impactSide = center.subtract(getVelocity().normalize().multiply(0.05));
        for (LivingEntity entity : world.getEntitiesByClass(LivingEntity.class,
                getBoundingBox().offset(center.subtract(getPos())).expand(radius), this::canHit)) {
            Vec3d displacement = entity.getBoundingBox().getCenter().subtract(center);
            double distance = displacement.length();
            if (distance <= radius
                    && raycast(world, impactSide, entity.getBoundingBox().getCenter()).getType() == HitResult.Type.MISS
                    && entity.damage(getDamageSources().indirectMagic(this, getOwner()),
                    (float) (8 + 8 * (1 - distance / radius)))) {
                entity.takeKnockback(0.75, -displacement.x, -displacement.z);
            }
        }
    }

    static void chargeParticles(ServerWorld world, Vec3d center, double progress) {
        double spread = 0.13 + 0.28 * progress;
        world.spawnParticles(SHADOW, center.x, center.y, center.z, 5, spread, spread, spread, 0);
        world.spawnParticles(VIOLET, center.x, center.y, center.z, 3, spread, spread, spread, 0);
    }

    @Override
    protected void writeCustomDataToNbt(NbtCompound nbt) {
        super.writeCustomDataToNbt(nbt);
        nbt.putInt("FlightTicks", flightTicks);
    }

    @Override
    protected void readCustomDataFromNbt(NbtCompound nbt) {
        super.readCustomDataFromNbt(nbt);
        flightTicks = nbt.getInt("FlightTicks");
    }
}
