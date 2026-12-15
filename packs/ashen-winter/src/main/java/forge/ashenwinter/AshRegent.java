package forge.ashenwinter;

import java.util.EnumSet;
import net.minecraft.entity.Entity;
import net.minecraft.entity.EntityDimensions;
import net.minecraft.entity.EntityPose;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.ai.goal.ActiveTargetGoal;
import net.minecraft.entity.ai.goal.Goal;
import net.minecraft.entity.ai.goal.LookAroundGoal;
import net.minecraft.entity.ai.goal.LookAtEntityGoal;
import net.minecraft.entity.ai.goal.SwimGoal;
import net.minecraft.entity.ai.goal.WanderAroundFarGoal;
import net.minecraft.entity.attribute.DefaultAttributeContainer;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.boss.BossBar;
import net.minecraft.entity.boss.ServerBossBar;
import net.minecraft.entity.damage.DamageSource;
import net.minecraft.entity.data.DataTracker;
import net.minecraft.entity.data.TrackedData;
import net.minecraft.entity.data.TrackedDataHandlerRegistry;
import net.minecraft.entity.mob.HostileEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.registry.tag.DamageTypeTags;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

public final class AshRegent extends HostileEntity implements GeoEntity {
    private static final TrackedData<Integer> COMBAT_ACTION =
            DataTracker.registerData(AshRegent.class, TrackedDataHandlerRegistry.INTEGER);
    private static final RawAnimation IDLE = RawAnimation.begin().thenLoop("animation.ash_regent.idle");
    private static final RawAnimation WALK = RawAnimation.begin().thenLoop("animation.ash_regent.walk");
    private static final double SLASH_RANGE = 4.2;
    private static final double CAST_RANGE = 24;
    private static final CastPose[] CAST_POSES = {
        new CastPose(11, new Vec3d(1.44, 2.53, 0.86)),
        new CastPose(16, new Vec3d(1.11, 2.87, 0.99)),
        new CastPose(21, new Vec3d(0.94, 2.90, 1.09)),
        new CastPose(23, new Vec3d(0.45, 2.85, 1.38)),
        new CastPose(24, new Vec3d(0.02, 2.74, 1.52))
    };

    private final AnimatableInstanceCache animations = GeckoLibUtil.createInstanceCache(this);
    private final ServerBossBar bossBar = new ServerBossBar(
            getDisplayName(), BossBar.Color.PURPLE, BossBar.Style.NOTCHED_10);
    private int actionTicks;
    private int recoveryTicks;
    private int castCooldown;
    private int guardCooldown;

    AshRegent(EntityType<? extends AshRegent> type, World world) {
        super(type, world);
        setPersistent();
        setStepHeight(1.0f);
    }

    static DefaultAttributeContainer.Builder createAttributes() {
        return createHostileAttributes()
                .add(EntityAttributes.GENERIC_MAX_HEALTH, 240)
                .add(EntityAttributes.GENERIC_MOVEMENT_SPEED, 0.22)
                .add(EntityAttributes.GENERIC_ATTACK_DAMAGE, 15)
                .add(EntityAttributes.GENERIC_ARMOR, 8)
                .add(EntityAttributes.GENERIC_KNOCKBACK_RESISTANCE, 0.8)
                .add(EntityAttributes.GENERIC_FOLLOW_RANGE, 32);
    }

    @Override
    protected void initDataTracker() {
        super.initDataTracker();
        dataTracker.startTracking(COMBAT_ACTION, Action.NONE.ordinal());
    }

    @Override
    protected void initGoals() {
        goalSelector.add(0, new SwimGoal(this));
        goalSelector.add(1, new FightGoal());
        goalSelector.add(3, new WanderAroundFarGoal(this, 0.65));
        goalSelector.add(4, new LookAtEntityGoal(this, PlayerEntity.class, 10));
        goalSelector.add(5, new LookAroundGoal(this));
        targetSelector.add(1, new ActiveTargetGoal<>(this, PlayerEntity.class, true));
    }

    @Override
    public void tick() {
        super.tick();
        if (!getWorld().isClient()) {
            bossBar.setPercent(getHealth() / getMaxHealth());
            if (recoveryTicks > 0) recoveryTicks--;
            if (castCooldown > 0) castCooldown--;
            if (guardCooldown > 0) guardCooldown--;
        }
    }

    @Override
    public void onStartedTrackingBy(ServerPlayerEntity player) {
        super.onStartedTrackingBy(player);
        bossBar.addPlayer(player);
    }

    @Override
    public void onStoppedTrackingBy(ServerPlayerEntity player) {
        super.onStoppedTrackingBy(player);
        bossBar.removePlayer(player);
    }

    @Override
    public void setCustomName(Text name) {
        super.setCustomName(name);
        bossBar.setName(getDisplayName());
    }

    @Override
    protected float getActiveEyeHeight(EntityPose pose, EntityDimensions dimensions) {
        return 3.13f;
    }

    @Override
    public boolean damage(DamageSource source, float amount) {
        Entity attacker = source.getAttacker();
        boolean frontal = attacker != null && isFacing(attacker, 0.15);
        if (action() == Action.GUARD && frontal && !source.isIn(DamageTypeTags.BYPASSES_ARMOR)) {
            amount *= 0.25f;
        }
        boolean damaged = super.damage(source, amount);
        if (damaged && !getWorld().isClient() && getTarget() == attacker && frontal
                && guardCooldown == 0 && action() == Action.NONE && isAlive()
                && squaredDistanceTo(attacker) <= 49) {
            startAction(Action.GUARD);
            guardCooldown = 130;
            playSound(SoundEvents.ITEM_SHIELD_BLOCK, 0.85f, 0.65f);
        }
        return damaged;
    }

    private Vec3d facing() {
        return Vec3d.fromPolar(0, getYaw());
    }

    private boolean isFacing(Entity entity, double arc) {
        Vec3d displacement = entity.getPos().subtract(getPos());
        return displacement.multiply(1, 0, 1).normalize().dotProduct(facing()) >= arc;
    }

    private boolean inSlashReach(LivingEntity target) {
        return squaredDistanceTo(target) <= SLASH_RANGE * SLASH_RANGE;
    }

    private void face(LivingEntity target) {
        Vec3d displacement = target.getPos().subtract(getPos());
        float yaw = (float) (MathHelper.atan2(displacement.z, displacement.x) * MathHelper.DEGREES_PER_RADIAN) - 90;
        setYaw(yaw);
        setBodyYaw(yaw);
        setHeadYaw(yaw);
    }

    private Action action() {
        return Action.values()[dataTracker.get(COMBAT_ACTION)];
    }

    private void startAction(Action action) {
        dataTracker.set(COMBAT_ACTION, action.ordinal());
        actionTicks = 0;
        getNavigation().stop();
    }

    private void finishAction() {
        startAction(Action.NONE);
        recoveryTicks = 9;
    }

    private void slash() {
        playSound(SoundEvents.ENTITY_PLAYER_ATTACK_SWEEP, 1.5f, 0.63f);
        for (PlayerEntity player : getWorld().getEntitiesByClass(PlayerEntity.class,
                getBoundingBox().expand(SLASH_RANGE),
                target -> canTarget(target) && inSlashReach(target) && isFacing(target, 0.35)
                        && getVisibilityCache().canSee(target))) {
            if (tryAttack(player)) {
                player.takeKnockback(0.55, getX() - player.getX(), getZ() - player.getZ());
            }
        }
    }

    private Vec3d castOrigin(int tick) {
        CastPose previous = CAST_POSES[0];
        Vec3d local = previous.origin();
        for (int index = 1; index < CAST_POSES.length; index++) {
            CastPose next = CAST_POSES[index];
            if (tick <= next.tick()) {
                double fraction = (tick - previous.tick()) / (double) (next.tick() - previous.tick());
                local = previous.origin().lerp(next.origin(), fraction);
                break;
            }
            previous = next;
        }
        Vec3d forward = facing();
        Vec3d offhand = new Vec3d(forward.z, 0, -forward.x);
        return getPos().add(0, local.y, 0).add(forward.multiply(local.z)).add(offhand.multiply(local.x));
    }

    private void releaseFireball(LivingEntity target) {
        ShadowFireball fireball = new ShadowFireball(AshenWinter.SHADOW_FIREBALL, getWorld());
        fireball.setOwner(this);
        Vec3d origin = castOrigin(Action.CAST.beat);
        fireball.setPosition(origin);
        fireball.setVelocity(target.getPos().add(0, target.getHeight() * 0.55, 0)
                .subtract(origin).normalize().multiply(0.7));
        if (getWorld().spawnEntity(fireball)) {
            playSound(SoundEvents.ENTITY_BLAZE_SHOOT, 1.45f, 0.56f);
        }
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<>(this, "regent", 0, state -> {
            Action action = action();
            if (action != Action.NONE && !isDead()) return state.setAndContinue(action.animation);
            return state.setAndContinue(state.isMoving() && !isDead() ? WALK : IDLE);
        }));
    }

    @Override
    public AnimatableInstanceCache getAnimatableInstanceCache() {
        return animations;
    }

    // The attachment coordinates are sampled from the authored cast clip, in model-space blocks.
    private record CastPose(int tick, Vec3d origin) {}

    private enum Action {
        NONE(0, 0, null),
        SLASH(36, 16, RawAnimation.begin().thenPlayAndHold("animation.ash_regent.slash")),
        GUARD(32, 0, RawAnimation.begin().thenLoop("animation.ash_regent.guard")),
        CAST(44, 24, RawAnimation.begin().thenPlayAndHold("animation.ash_regent.cast"));

        final int duration;
        final int beat;
        final RawAnimation animation;

        Action(int duration, int beat, RawAnimation animation) {
            this.duration = duration;
            this.beat = beat;
            this.animation = animation;
        }
    }

    private final class FightGoal extends Goal {
        private int pathRefresh;

        FightGoal() {
            setControls(EnumSet.of(Control.MOVE, Control.LOOK));
        }

        @Override
        public boolean canStart() {
            LivingEntity target = getTarget();
            return target != null && target.isAlive() && canTarget(target);
        }

        @Override
        public boolean shouldRunEveryTick() {
            return true;
        }

        @Override
        public void stop() {
            finishAction();
            pathRefresh = 0;
        }

        @Override
        public void tick() {
            LivingEntity target = getTarget();
            if (target == null) return;
            Action action = action();
            if (action != Action.NONE) {
                if (++actionTicks == action.beat) {
                    if (action == Action.SLASH) slash();
                    if (action == Action.CAST) releaseFireball(target);
                }
                if (action == Action.CAST && actionTicks >= CAST_POSES[0].tick() && actionTicks < action.beat
                        && getWorld() instanceof ServerWorld world) {
                    ShadowFireball.chargeParticles(world, castOrigin(actionTicks), actionTicks / (double) action.beat);
                }
                if (actionTicks >= action.duration) finishAction();
                return;
            }

            double distanceSquared = squaredDistanceTo(target);
            boolean visible = getVisibilityCache().canSee(target);
            if (recoveryTicks == 0 && visible) {
                if (inSlashReach(target)) {
                    face(target);
                    startAction(Action.SLASH);
                    return;
                }
                if (castCooldown == 0 && distanceSquared <= CAST_RANGE * CAST_RANGE) {
                    face(target);
                    startAction(Action.CAST);
                    castCooldown = 100;
                    return;
                }
            }
            if (--pathRefresh <= 0) {
                pathRefresh = 8;
                getNavigation().startMovingTo(target, 1);
            }
            getLookControl().lookAt(target);
        }
    }
}
