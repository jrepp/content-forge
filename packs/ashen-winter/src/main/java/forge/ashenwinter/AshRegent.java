package forge.ashenwinter;

import java.util.EnumSet;
import net.minecraft.network.chat.Component;
import net.minecraft.network.syncher.EntityDataAccessor;
import net.minecraft.network.syncher.EntityDataSerializers;
import net.minecraft.network.syncher.SynchedEntityData;
import net.minecraft.server.level.ServerBossEvent;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.tags.DamageTypeTags;
import net.minecraft.util.Mth;
import net.minecraft.world.BossEvent;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityDimensions;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.entity.ai.attributes.AttributeSupplier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.ai.goal.FloatGoal;
import net.minecraft.world.entity.ai.goal.Goal;
import net.minecraft.world.entity.ai.goal.LookAtPlayerGoal;
import net.minecraft.world.entity.ai.goal.RandomLookAroundGoal;
import net.minecraft.world.entity.ai.goal.WaterAvoidingRandomStrollGoal;
import net.minecraft.world.entity.ai.goal.target.NearestAttackableTargetGoal;
import net.minecraft.world.entity.monster.Monster;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.Vec3;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

public final class AshRegent extends Monster implements GeoEntity {
    private static final EntityDataAccessor<Integer> COMBAT_ACTION =
            SynchedEntityData.defineId(AshRegent.class, EntityDataSerializers.INT);
    private static final RawAnimation IDLE = RawAnimation.begin().thenLoop("animation.ash_regent.idle");
    private static final RawAnimation WALK = RawAnimation.begin().thenLoop("animation.ash_regent.walk");
    private static final double SLASH_RANGE = 4.2;
    private static final double CAST_RANGE = 24;
    private static final CastPose[] CAST_POSES = {
        new CastPose(11, new Vec3(1.44, 2.53, 0.86)),
        new CastPose(16, new Vec3(1.11, 2.87, 0.99)),
        new CastPose(21, new Vec3(0.94, 2.90, 1.09)),
        new CastPose(23, new Vec3(0.45, 2.85, 1.38)),
        new CastPose(24, new Vec3(0.02, 2.74, 1.52))
    };

    private final AnimatableInstanceCache animations = GeckoLibUtil.createInstanceCache(this);
    private final ServerBossEvent bossBar = new ServerBossEvent(
            getDisplayName(), BossEvent.BossBarColor.PURPLE, BossEvent.BossBarOverlay.NOTCHED_10);
    private int actionTicks;
    private int recoveryTicks;
    private int castCooldown;
    private int guardCooldown;

    AshRegent(EntityType<? extends AshRegent> type, Level world) {
        super(type, world);
        setPersistenceRequired();
        setMaxUpStep(1.0f);
    }

    static AttributeSupplier.Builder createAttributes() {
        return createMonsterAttributes()
                .add(Attributes.MAX_HEALTH, 240)
                .add(Attributes.MOVEMENT_SPEED, 0.22)
                .add(Attributes.ATTACK_DAMAGE, 15)
                .add(Attributes.ARMOR, 8)
                .add(Attributes.KNOCKBACK_RESISTANCE, 0.8)
                .add(Attributes.FOLLOW_RANGE, 32);
    }

    @Override
    protected void defineSynchedData() {
        super.defineSynchedData();
        entityData.define(COMBAT_ACTION, Action.NONE.ordinal());
    }

    @Override
    protected void registerGoals() {
        goalSelector.addGoal(0, new FloatGoal(this));
        goalSelector.addGoal(1, new FightGoal());
        goalSelector.addGoal(3, new WaterAvoidingRandomStrollGoal(this, 0.65));
        goalSelector.addGoal(4, new LookAtPlayerGoal(this, Player.class, 10));
        goalSelector.addGoal(5, new RandomLookAroundGoal(this));
        targetSelector.addGoal(1, new NearestAttackableTargetGoal<>(this, Player.class, true));
    }

    @Override
    public void tick() {
        super.tick();
        if (!level().isClientSide()) {
            bossBar.setProgress(getHealth() / getMaxHealth());
            if (recoveryTicks > 0) recoveryTicks--;
            if (castCooldown > 0) castCooldown--;
            if (guardCooldown > 0) guardCooldown--;
        }
    }

    @Override
    public void startSeenByPlayer(ServerPlayer player) {
        super.startSeenByPlayer(player);
        bossBar.addPlayer(player);
    }

    @Override
    public void stopSeenByPlayer(ServerPlayer player) {
        super.stopSeenByPlayer(player);
        bossBar.removePlayer(player);
    }

    @Override
    public void setCustomName(Component name) {
        super.setCustomName(name);
        bossBar.setName(getDisplayName());
    }

    @Override
    protected float getStandingEyeHeight(Pose pose, EntityDimensions dimensions) {
        return 3.13f;
    }

    @Override
    public boolean hurt(DamageSource source, float amount) {
        Entity attacker = source.getEntity();
        boolean frontal = attacker != null && isFacing(attacker, 0.15);
        if (action() == Action.GUARD && frontal && !source.is(DamageTypeTags.BYPASSES_ARMOR)) {
            amount *= 0.25f;
        }
        boolean damaged = super.hurt(source, amount);
        if (damaged && !level().isClientSide() && getTarget() == attacker && frontal
                && guardCooldown == 0 && action() == Action.NONE && isAlive()
                && distanceToSqr(attacker) <= 49) {
            startAction(Action.GUARD);
            guardCooldown = 130;
            playSound(SoundEvents.SHIELD_BLOCK, 0.85f, 0.65f);
        }
        return damaged;
    }

    private Vec3 facing() {
        return Vec3.directionFromRotation(0, getYRot());
    }

    private boolean isFacing(Entity entity, double arc) {
        Vec3 displacement = entity.position().subtract(position());
        return displacement.multiply(1, 0, 1).normalize().dot(facing()) >= arc;
    }

    private boolean inSlashReach(LivingEntity target) {
        return distanceToSqr(target) <= SLASH_RANGE * SLASH_RANGE;
    }

    private void face(LivingEntity target) {
        Vec3 displacement = target.position().subtract(position());
        float yaw = (float) (Mth.atan2(displacement.z, displacement.x) * Mth.RAD_TO_DEG) - 90;
        setYRot(yaw);
        setYBodyRot(yaw);
        setYHeadRot(yaw);
    }

    private Action action() {
        return Action.values()[entityData.get(COMBAT_ACTION)];
    }

    private void startAction(Action action) {
        entityData.set(COMBAT_ACTION, action.ordinal());
        actionTicks = 0;
        getNavigation().stop();
    }

    private void finishAction() {
        startAction(Action.NONE);
        recoveryTicks = 9;
    }

    private void slash() {
        playSound(SoundEvents.PLAYER_ATTACK_SWEEP, 1.5f, 0.63f);
        for (Player player : level().getEntitiesOfClass(Player.class,
                getBoundingBox().inflate(SLASH_RANGE),
                target -> canAttack(target) && inSlashReach(target) && isFacing(target, 0.35)
                        && getSensing().hasLineOfSight(target))) {
            if (doHurtTarget(player)) {
                player.knockback(0.55, getX() - player.getX(), getZ() - player.getZ());
            }
        }
    }

    private Vec3 castOrigin(int tick) {
        CastPose previous = CAST_POSES[0];
        Vec3 local = previous.origin();
        for (int index = 1; index < CAST_POSES.length; index++) {
            CastPose next = CAST_POSES[index];
            if (tick <= next.tick()) {
                double fraction = (tick - previous.tick()) / (double) (next.tick() - previous.tick());
                local = previous.origin().lerp(next.origin(), fraction);
                break;
            }
            previous = next;
        }
        Vec3 forward = facing();
        Vec3 offhand = new Vec3(forward.z, 0, -forward.x);
        return position().add(0, local.y, 0).add(forward.scale(local.z)).add(offhand.scale(local.x));
    }

    private void releaseFireball(LivingEntity target) {
        ShadowFireball fireball = new ShadowFireball(AshenWinter.SHADOW_FIREBALL, level());
        fireball.setOwner(this);
        Vec3 origin = castOrigin(Action.CAST.beat);
        fireball.setPos(origin);
        fireball.setDeltaMovement(target.position().add(0, target.getBbHeight() * 0.55, 0)
                .subtract(origin).normalize().scale(0.7));
        if (level().addFreshEntity(fireball)) {
            playSound(SoundEvents.BLAZE_SHOOT, 1.45f, 0.56f);
        }
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<>(this, "regent", 0, state -> {
            Action action = action();
            if (action != Action.NONE && !isDeadOrDying()) return state.setAndContinue(action.animation);
            return state.setAndContinue(state.isMoving() && !isDeadOrDying() ? WALK : IDLE);
        }));
    }

    @Override
    public AnimatableInstanceCache getAnimatableInstanceCache() {
        return animations;
    }

    // The attachment coordinates are sampled from the authored cast clip, in model-space blocks.
    private record CastPose(int tick, Vec3 origin) {}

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
            setFlags(EnumSet.of(Flag.MOVE, Flag.LOOK));
        }

        @Override
        public boolean canUse() {
            LivingEntity target = getTarget();
            return target != null && target.isAlive() && canAttack(target);
        }

        @Override
        public boolean requiresUpdateEveryTick() {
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
                        && level() instanceof ServerLevel world) {
                    ShadowFireball.chargeParticles(world, castOrigin(actionTicks), actionTicks / (double) action.beat);
                }
                if (actionTicks >= action.duration) finishAction();
                return;
            }

            double distanceSquared = distanceToSqr(target);
            boolean visible = getSensing().hasLineOfSight(target);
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
                getNavigation().moveTo(target, 1);
            }
            getLookControl().setLookAt(target);
        }
    }
}
