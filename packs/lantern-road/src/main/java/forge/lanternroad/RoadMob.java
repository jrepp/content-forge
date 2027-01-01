package forge.lanternroad;

import forge.kit.KitPlatform;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.UUID;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.syncher.EntityDataAccessor;
import net.minecraft.network.syncher.EntityDataSerializers;
import net.minecraft.network.syncher.SynchedEntityData;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.EntityDimensions;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.PathfinderMob;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.entity.ai.attributes.AttributeSupplier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.ai.goal.AvoidEntityGoal;
import net.minecraft.world.entity.ai.goal.FloatGoal;
import net.minecraft.world.entity.ai.goal.Goal;
import net.minecraft.world.entity.ai.goal.LookAtPlayerGoal;
import net.minecraft.world.entity.ai.goal.MeleeAttackGoal;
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

class RoadMob extends PathfinderMob implements GeoEntity {
    private static final EntityDataAccessor<Long> ATTACK_UNTIL = SynchedEntityData.defineId(RoadMob.class, EntityDataSerializers.LONG);
    static final double FOLLOW_DISTANCE = 4.5;
    private static final double REGROUP_DISTANCE = 24;

    final Company.Role role;
    private final AnimatableInstanceCache cache = GeckoLibUtil.createInstanceCache(this);
    private final Map<Company.Role, UUID> company = new EnumMap<>(Company.Role.class);
    private UUID guideId;

    RoadMob(EntityType<? extends RoadMob> type, Level world, Company.Role role) {
        super(type, world);
        this.role = role;
        refreshDimensions();
        if (!role.hostile()) setPersistenceRequired();
        if (!world.isClientSide()) configureGoals();
    }

    static AttributeSupplier.Builder attributes(Company.Role role) {
        return Monster.createMonsterAttributes()
                .add(Attributes.MAX_HEALTH, role.health)
                .add(Attributes.MOVEMENT_SPEED, role.speed)
                .add(Attributes.ATTACK_DAMAGE, role.damage)
                .add(Attributes.FOLLOW_RANGE, role.hostile() ? 24 : 14)
                .add(Attributes.KNOCKBACK_RESISTANCE, role == Company.Role.CINDERHART ? .65 : 0);
    }

    private void configureGoals() {
        goalSelector.addGoal(0, new FloatGoal(this));
        if (role.halfling()) {
            goalSelector.addGoal(1, new AvoidEntityGoal<>(this, RoadMob.class, 5, 1.1, 1.33,
                    threat -> threat instanceof Enemy));
            goalSelector.addGoal(2, new FollowGuideGoal());
        } else {
            goalSelector.addGoal(1, new RoadAttackGoal());
            if (role.hostile()) {
                targetSelector.addGoal(1, new NearestAttackableTargetGoal<>(this, Player.class, true));
                targetSelector.addGoal(2, new NearestAttackableTargetGoal<>(this, RoadMob.class, 5, true, false,
                        target -> target instanceof RoadMob mob && !mob.role.hostile()));
            } else {
                targetSelector.addGoal(1, new NearestAttackableTargetGoal<>(this, RoadMob.class, 5, true, false,
                        target -> target instanceof Enemy));
            }
        }
        goalSelector.addGoal(4, new WaterAvoidingRandomStrollGoal(this, .85) {
            @Override
            public boolean canUse() {
                return mayWander() && super.canUse();
            }

            @Override
            public boolean canContinueToUse() {
                return mayWander() && super.canContinueToUse();
            }
        });
        goalSelector.addGoal(5, new LookAtPlayerGoal(this, Player.class, 7));
        goalSelector.addGoal(6, new RandomLookAroundGoal(this));
    }

    private boolean mayWander() {
        if (guideId != null) return false;
        if (!(level() instanceof ServerLevel world)) return true;
        for (UUID memberId : company.values()) {
            if (world.getEntity(memberId) instanceof RoadMob member && member.isAlive()
                    && distanceToSqr(member) > 100) return false;
        }
        return true;
    }

    boolean hasCompany() {
        return !company.isEmpty();
    }

    boolean admit(RoadMob member) {
        if (role != Company.Role.WIZARD || !member.role.halfling() || member.guideId != null
                || company.putIfAbsent(member.role, member.getUUID()) != null) return false;
        member.guideId = getUUID();
        return true;
    }

    RoadMob guide() {
        if (!(level() instanceof ServerLevel world) || guideId == null) return null;
        if (world.getEntity(guideId) instanceof RoadMob wizard && wizard.role == Company.Role.WIZARD
                && wizard.isAlive() && getUUID().equals(wizard.company.get(role))) return wizard;
        return null;
    }

    @Override
    public void tick() {
        super.tick();
        KitPlatform.tick(this);
    }

    void tickJourney(ServerLevel world) {
        if (!isAlive() || !role.halfling() || isPassenger() || (world.getGameTime() + getId()) % 20 != 0) return;
        if (guideId == null) {
            world.getEntitiesOfClass(RoadMob.class, getBoundingBox().inflate(12),
                            mob -> mob.role == Company.Role.WIZARD && mob.isAlive() && !mob.company.containsKey(role))
                    .stream().min(Comparator.comparingDouble(this::distanceToSqr))
                    .ifPresent(wizard -> wizard.admit(this));
            return;
        }

        RoadMob wizard = guide();
        if (wizard == null || distanceToSqr(wizard) < REGROUP_DISTANCE * REGROUP_DISTANCE) return;
        Vec3 footing = Company.findFooting(world, this, role.formationPosition(wizard.blockPosition()));
        if (footing != null) {
            getNavigation().stop();
            setDeltaMovement(Vec3.ZERO);
            fallDistance = 0;
            teleportToWithTicket(footing.x, footing.y, footing.z);
        }
    }

    @Override
    public void addAdditionalSaveData(CompoundTag nbt) {
        super.addAdditionalSaveData(nbt);
        if (guideId != null) nbt.putUUID("Guide", guideId);
        if (hasCompany()) {
            CompoundTag roster = new CompoundTag();
            company.forEach((memberRole, id) -> roster.putUUID(memberRole.id, id));
            nbt.put("Company", roster);
        }
    }

    @Override
    public void readAdditionalSaveData(CompoundTag nbt) {
        super.readAdditionalSaveData(nbt);
        guideId = role.halfling() && nbt.hasUUID("Guide") ? nbt.getUUID("Guide") : null;
        company.clear();
        if (role == Company.Role.WIZARD) {
            CompoundTag roster = nbt.getCompound("Company");
            for (Company.Role memberRole : Company.Role.values()) {
                if (memberRole.halfling() && roster.hasUUID(memberRole.id)) {
                    company.put(memberRole, roster.getUUID(memberRole.id));
                }
            }
        }
    }

    @Override
    protected float getStandingEyeHeight(Pose pose, EntityDimensions dimensions) {
        return role == null ? super.getStandingEyeHeight(pose, dimensions) : role.eyeHeight;
    }

    @Override
    protected boolean shouldDespawnInPeaceful() {
        return role.hostile();
    }

    @Override
    protected void defineSynchedData() {
        super.defineSynchedData();
        entityData.define(ATTACK_UNTIL, 0L);
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<>(this, "motion", 3, state -> {
            String clip;
            if (isDeadOrDying()) clip = "death";
            else if (hurtTime > 0) clip = "hurt";
            else if (level().getGameTime() < entityData.get(ATTACK_UNTIL)) clip = "attack";
            else if (state.isMoving()) clip = "walk";
            else clip = "idle";
            state.getController().setAnimationSpeed(clip.equals("death") ? 1.55 : 1);
            String name = "animation." + role.id + "." + clip;
            return state.setAndContinue(clip.equals("walk") || clip.equals("idle")
                    ? RawAnimation.begin().thenLoop(name) : RawAnimation.begin().thenPlayAndHold(name));
        }));
    }

    @Override
    public AnimatableInstanceCache getAnimatableInstanceCache() {
        return cache;
    }

    static final class Enemy extends RoadMob implements net.minecraft.world.entity.monster.Enemy {
        Enemy(EntityType<? extends RoadMob> type, Level world, Company.Role role) {
            super(type, world, role);
        }
    }

    private final class RoadAttackGoal extends MeleeAttackGoal {
        private long strikeAt;
        private LivingEntity markedTarget;

        RoadAttackGoal() {
            super(RoadMob.this, 1.14, true);
        }

        @Override
        protected void checkAndPerformAttack(LivingEntity target) {
            long now = level().getGameTime();
            long recovery = entityData.get(ATTACK_UNTIL);
            if (markedTarget != null) {
                getNavigation().stop();
                if (now < strikeAt) return;
                if (target == markedTarget && target.isAlive()
                        && isWithinMeleeAttackRange(target) && getSensing().hasLineOfSight(target)) {
                    swing(InteractionHand.MAIN_HAND);
                    doHurtTarget(target);
                }
                markedTarget = null;
            }
            if (now < recovery + 5 || !canPerformAttack(target)) return;
            int length = switch (role) {
                case WIZARD -> 25;
                case CINDERHART -> 42;
                case ORC_CHIEF -> 29;
                case ORC_GUARD -> 22;
                default -> 16;
            };
            markedTarget = target;
            strikeAt = now + length * 3 / 5;
            entityData.set(ATTACK_UNTIL, now + length);
            getNavigation().stop();
            resetAttackCooldown();
        }

        @Override
        public void stop() {
            super.stop();
            markedTarget = null;
        }
    }

    private final class FollowGuideGoal extends Goal {
        private RoadMob wizard;
        private int repathDelay;

        FollowGuideGoal() {
            setFlags(EnumSet.of(Flag.MOVE));
        }

        @Override
        public boolean canUse() {
            wizard = guide();
            return wizard != null && distanceToSqr(wizard) > FOLLOW_DISTANCE * FOLLOW_DISTANCE;
        }

        @Override
        public boolean canContinueToUse() {
            return wizard != null && wizard == guide() && distanceToSqr(wizard) > 9;
        }

        @Override
        public void start() {
            repathDelay = 0;
        }

        @Override
        public void stop() {
            getNavigation().stop();
            wizard = null;
        }

        @Override
        public void tick() {
            if (--repathDelay > 0) return;
            repathDelay = adjustedTickDelay(10);
            getNavigation().moveTo(wizard, 1.18);
        }
    }
}
