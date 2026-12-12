package forge.lanternroad;

import forge.kit.KitPlatform;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.UUID;
import net.minecraft.entity.EntityDimensions;
import net.minecraft.entity.EntityPose;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.ai.goal.ActiveTargetGoal;
import net.minecraft.entity.ai.goal.FleeEntityGoal;
import net.minecraft.entity.ai.goal.Goal;
import net.minecraft.entity.ai.goal.LookAroundGoal;
import net.minecraft.entity.ai.goal.LookAtEntityGoal;
import net.minecraft.entity.ai.goal.MeleeAttackGoal;
import net.minecraft.entity.ai.goal.SwimGoal;
import net.minecraft.entity.ai.goal.WanderAroundFarGoal;
import net.minecraft.entity.attribute.DefaultAttributeContainer;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.data.DataTracker;
import net.minecraft.entity.data.TrackedData;
import net.minecraft.entity.data.TrackedDataHandlerRegistry;
import net.minecraft.entity.mob.HostileEntity;
import net.minecraft.entity.mob.Monster;
import net.minecraft.entity.mob.PathAwareEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.Hand;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

class RoadMob extends PathAwareEntity implements GeoEntity {
    private static final TrackedData<Long> ATTACK_UNTIL = DataTracker.registerData(RoadMob.class, TrackedDataHandlerRegistry.LONG);
    static final double FOLLOW_DISTANCE = 4.5;
    private static final double REGROUP_DISTANCE = 24;

    final Company.Role role;
    private final AnimatableInstanceCache cache = GeckoLibUtil.createInstanceCache(this);
    private final Map<Company.Role, UUID> company = new EnumMap<>(Company.Role.class);
    private UUID guideId;

    RoadMob(EntityType<? extends RoadMob> type, World world, Company.Role role) {
        super(type, world);
        this.role = role;
        calculateDimensions();
        if (!role.hostile()) setPersistent();
        if (!world.isClient()) configureGoals();
    }

    static DefaultAttributeContainer.Builder attributes(Company.Role role) {
        return HostileEntity.createHostileAttributes()
                .add(EntityAttributes.GENERIC_MAX_HEALTH, role.health)
                .add(EntityAttributes.GENERIC_MOVEMENT_SPEED, role.speed)
                .add(EntityAttributes.GENERIC_ATTACK_DAMAGE, role.damage)
                .add(EntityAttributes.GENERIC_FOLLOW_RANGE, role.hostile() ? 24 : 14)
                .add(EntityAttributes.GENERIC_KNOCKBACK_RESISTANCE, role == Company.Role.CINDERHART ? .65 : 0);
    }

    private void configureGoals() {
        goalSelector.add(0, new SwimGoal(this));
        if (role.halfling()) {
            goalSelector.add(1, new FleeEntityGoal<>(this, RoadMob.class, 5, 1.1, 1.33,
                    threat -> threat instanceof Enemy));
            goalSelector.add(2, new FollowGuideGoal());
        } else {
            goalSelector.add(1, new RoadAttackGoal());
            if (role.hostile()) {
                targetSelector.add(1, new ActiveTargetGoal<>(this, PlayerEntity.class, true));
                targetSelector.add(2, new ActiveTargetGoal<>(this, RoadMob.class, 5, true, false,
                        target -> target instanceof RoadMob mob && !mob.role.hostile()));
            } else {
                targetSelector.add(1, new ActiveTargetGoal<>(this, RoadMob.class, 5, true, false,
                        target -> target instanceof Enemy));
            }
        }
        goalSelector.add(4, new WanderAroundFarGoal(this, .85) {
            @Override
            public boolean canStart() {
                return mayWander() && super.canStart();
            }

            @Override
            public boolean shouldContinue() {
                return mayWander() && super.shouldContinue();
            }
        });
        goalSelector.add(5, new LookAtEntityGoal(this, PlayerEntity.class, 7));
        goalSelector.add(6, new LookAroundGoal(this));
    }

    private boolean mayWander() {
        if (guideId != null) return false;
        if (!(getWorld() instanceof ServerWorld world)) return true;
        for (UUID memberId : company.values()) {
            if (world.getEntity(memberId) instanceof RoadMob member && member.isAlive()
                    && squaredDistanceTo(member) > 100) return false;
        }
        return true;
    }

    boolean hasCompany() {
        return !company.isEmpty();
    }

    boolean admit(RoadMob member) {
        if (role != Company.Role.WIZARD || !member.role.halfling() || member.guideId != null
                || company.putIfAbsent(member.role, member.getUuid()) != null) return false;
        member.guideId = getUuid();
        return true;
    }

    RoadMob guide() {
        if (!(getWorld() instanceof ServerWorld world) || guideId == null) return null;
        if (world.getEntity(guideId) instanceof RoadMob wizard && wizard.role == Company.Role.WIZARD
                && wizard.isAlive() && getUuid().equals(wizard.company.get(role))) return wizard;
        return null;
    }

    @Override
    public void tick() {
        super.tick();
        KitPlatform.tick(this);
    }

    void tickJourney(ServerWorld world) {
        if (!isAlive() || !role.halfling() || hasVehicle() || (world.getTime() + getId()) % 20 != 0) return;
        if (guideId == null) {
            world.getEntitiesByClass(RoadMob.class, getBoundingBox().expand(12),
                            mob -> mob.role == Company.Role.WIZARD && mob.isAlive() && !mob.company.containsKey(role))
                    .stream().min(Comparator.comparingDouble(this::squaredDistanceTo))
                    .ifPresent(wizard -> wizard.admit(this));
            return;
        }

        RoadMob wizard = guide();
        if (wizard == null || squaredDistanceTo(wizard) < REGROUP_DISTANCE * REGROUP_DISTANCE) return;
        Vec3d footing = Company.findFooting(world, this, role.formationPosition(wizard.getBlockPos()));
        if (footing != null) {
            getNavigation().stop();
            setVelocity(Vec3d.ZERO);
            fallDistance = 0;
            teleport(footing.x, footing.y, footing.z);
        }
    }

    @Override
    public void writeCustomDataToNbt(NbtCompound nbt) {
        super.writeCustomDataToNbt(nbt);
        if (guideId != null) nbt.putUuid("Guide", guideId);
        if (hasCompany()) {
            NbtCompound roster = new NbtCompound();
            company.forEach((memberRole, id) -> roster.putUuid(memberRole.id, id));
            nbt.put("Company", roster);
        }
    }

    @Override
    public void readCustomDataFromNbt(NbtCompound nbt) {
        super.readCustomDataFromNbt(nbt);
        guideId = role.halfling() && nbt.containsUuid("Guide") ? nbt.getUuid("Guide") : null;
        company.clear();
        if (role == Company.Role.WIZARD) {
            NbtCompound roster = nbt.getCompound("Company");
            for (Company.Role memberRole : Company.Role.values()) {
                if (memberRole.halfling() && roster.containsUuid(memberRole.id)) {
                    company.put(memberRole, roster.getUuid(memberRole.id));
                }
            }
        }
    }

    @Override
    protected float getActiveEyeHeight(EntityPose pose, EntityDimensions dimensions) {
        return role == null ? super.getActiveEyeHeight(pose, dimensions) : role.eyeHeight;
    }

    @Override
    protected boolean isDisallowedInPeaceful() {
        return role.hostile();
    }

    @Override
    protected void initDataTracker() {
        super.initDataTracker();
        dataTracker.startTracking(ATTACK_UNTIL, 0L);
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<>(this, "motion", 3, state -> {
            String clip;
            if (isDead()) clip = "death";
            else if (hurtTime > 0) clip = "hurt";
            else if (getWorld().getTime() < dataTracker.get(ATTACK_UNTIL)) clip = "attack";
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

    static final class Enemy extends RoadMob implements Monster {
        Enemy(EntityType<? extends RoadMob> type, World world, Company.Role role) {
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
        protected void attack(LivingEntity target) {
            long now = getWorld().getTime();
            long recovery = dataTracker.get(ATTACK_UNTIL);
            if (markedTarget != null) {
                getNavigation().stop();
                if (now < strikeAt) return;
                if (target == markedTarget && target.isAlive()
                        && isInAttackRange(target) && getVisibilityCache().canSee(target)) {
                    swingHand(Hand.MAIN_HAND);
                    tryAttack(target);
                }
                markedTarget = null;
            }
            if (now < recovery + 5 || !canAttack(target)) return;
            int length = switch (role) {
                case WIZARD -> 25;
                case CINDERHART -> 42;
                case ORC_CHIEF -> 29;
                case ORC_GUARD -> 22;
                default -> 16;
            };
            markedTarget = target;
            strikeAt = now + length * 3 / 5;
            dataTracker.set(ATTACK_UNTIL, now + length);
            getNavigation().stop();
            resetCooldown();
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
            setControls(EnumSet.of(Control.MOVE));
        }

        @Override
        public boolean canStart() {
            wizard = guide();
            return wizard != null && squaredDistanceTo(wizard) > FOLLOW_DISTANCE * FOLLOW_DISTANCE;
        }

        @Override
        public boolean shouldContinue() {
            return wizard != null && wizard == guide() && squaredDistanceTo(wizard) > 9;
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
            repathDelay = getTickCount(10);
            getNavigation().startMovingTo(wizard, 1.18);
        }
    }
}
