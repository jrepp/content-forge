package forge.ashenwinter;

import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.projectile.Projectile;
import net.minecraft.world.entity.projectile.ProjectileUtil;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import org.joml.Vector3f;

public final class ShadowFireball extends Projectile {
    private static final DustParticleOptions SHADOW =
            new DustParticleOptions(new Vector3f(0.15f, 0.08f, 0.20f), 2.5f);
    private static final DustParticleOptions VIOLET =
            new DustParticleOptions(new Vector3f(0.58f, 0.15f, 0.79f), 1.5f);

    private int flightTicks;

    ShadowFireball(EntityType<? extends ShadowFireball> type, Level world) {
        super(type, world);
    }

    @Override
    protected void defineSynchedData() {
    }

    @Override
    public void tick() {
        super.tick();
        if (!(level() instanceof ServerLevel world)) return;
        if (++flightTicks > 70) {
            discard();
            return;
        }

        Vec3 velocity = getDeltaMovement();
        Vec3 start = position();
        Vec3 end = start.add(velocity);
        HitResult wall = raycast(world, start, end);
        EntityHitResult entity = ProjectileUtil.getEntityHitResult(world, this, start, wall.getLocation(),
                getBoundingBox().expandTowards(velocity).inflate(1), this::canHitEntity, 0.55f);
        HitResult collision = entity != null ? entity : wall;
        if (collision.getType() != HitResult.Type.MISS) {
            impact(world, collision.getLocation());
            discard();
            return;
        }

        setPos(end);
        Vec3 center = position();
        world.sendParticles(SHADOW, center.x, center.y, center.z, 12, 0.42, 0.42, 0.42, 0);
        world.sendParticles(VIOLET, center.x, center.y, center.z, 5, 0.17, 0.17, 0.17, 0);
        world.sendParticles(ParticleTypes.LARGE_SMOKE, center.x, center.y, center.z, 4,
                0.32, 0.32, 0.32, 0.02);
    }

    @Override
    protected boolean canHitEntity(Entity entity) {
        return entity instanceof LivingEntity && !(entity instanceof AshRegent) && super.canHitEntity(entity);
    }

    private HitResult raycast(ServerLevel world, Vec3 from, Vec3 to) {
        return world.clip(new ClipContext(
                from, to, ClipContext.Block.COLLIDER, ClipContext.Fluid.NONE, this));
    }

    private void impact(ServerLevel world, Vec3 center) {
        world.sendParticles(SHADOW, center.x, center.y, center.z, 50, 0.95, 0.95, 0.95, 0);
        world.sendParticles(VIOLET, center.x, center.y, center.z, 25, 0.6, 0.6, 0.6, 0);
        world.sendParticles(ParticleTypes.LARGE_SMOKE, center.x, center.y, center.z, 28,
                0.7, 0.7, 0.7, 0.08);
        world.playSound(null, center.x, center.y, center.z, SoundEvents.GENERIC_EXPLODE,
                SoundSource.HOSTILE, 1.35f, 0.75f);

        double radius = 2.5;
        Vec3 impactSide = center.subtract(getDeltaMovement().normalize().scale(0.05));
        for (LivingEntity entity : world.getEntitiesOfClass(LivingEntity.class,
                getBoundingBox().move(center.subtract(position())).inflate(radius), this::canHitEntity)) {
            Vec3 displacement = entity.getBoundingBox().getCenter().subtract(center);
            double distance = displacement.length();
            if (distance <= radius
                    && raycast(world, impactSide, entity.getBoundingBox().getCenter()).getType() == HitResult.Type.MISS
                    && entity.hurt(damageSources().indirectMagic(this, getOwner()),
                    (float) (8 + 8 * (1 - distance / radius)))) {
                entity.knockback(0.75, -displacement.x, -displacement.z);
            }
        }
    }

    static void chargeParticles(ServerLevel world, Vec3 center, double progress) {
        double spread = 0.13 + 0.28 * progress;
        world.sendParticles(SHADOW, center.x, center.y, center.z, 5, spread, spread, spread, 0);
        world.sendParticles(VIOLET, center.x, center.y, center.z, 3, spread, spread, spread, 0);
    }

    @Override
    protected void addAdditionalSaveData(CompoundTag nbt) {
        super.addAdditionalSaveData(nbt);
        nbt.putInt("FlightTicks", flightTicks);
    }

    @Override
    protected void readAdditionalSaveData(CompoundTag nbt) {
        super.readAdditionalSaveData(nbt);
        flightTicks = nbt.getInt("FlightTicks");
    }
}
