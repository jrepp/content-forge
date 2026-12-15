package forge.ashenwinter;

import net.minecraft.entity.EntityType;
import net.minecraft.entity.ai.control.FlightMoveControl;
import net.minecraft.entity.ai.goal.FlyGoal;
import net.minecraft.entity.ai.goal.LookAroundGoal;
import net.minecraft.entity.ai.goal.SwimGoal;
import net.minecraft.entity.ai.goal.WanderAroundFarGoal;
import net.minecraft.entity.ai.pathing.BirdNavigation;
import net.minecraft.entity.ai.pathing.EntityNavigation;
import net.minecraft.entity.attribute.DefaultAttributeContainer;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.damage.DamageSource;
import net.minecraft.world.World;
import software.bernie.geckolib.core.animation.RawAnimation;

final class Raven extends WinterWildlife {
    private static final RawAnimation FLY = RawAnimation.begin().thenLoop("animation.raven.fly");

    Raven(EntityType<? extends Raven> type, World world) {
        super(type, world, "raven");
        // Release flight control when the route ends so the raven can settle onto a perch.
        moveControl = new FlightMoveControl(this, 20, false);
    }

    static DefaultAttributeContainer.Builder createAttributes() {
        return createMobAttributes()
                .add(EntityAttributes.GENERIC_MAX_HEALTH, 8)
                .add(EntityAttributes.GENERIC_MOVEMENT_SPEED, 0.19)
                .add(EntityAttributes.GENERIC_FLYING_SPEED, 0.48)
                .add(EntityAttributes.GENERIC_FOLLOW_RANGE, 16);
    }

    @Override
    protected EntityNavigation createNavigation(World world) {
        BirdNavigation navigation = new BirdNavigation(this, world);
        navigation.setCanPathThroughDoors(false);
        navigation.setCanEnterOpenDoors(false);
        return navigation;
    }

    @Override
    protected void initGoals() {
        goalSelector.add(0, new SwimGoal(this));
        goalSelector.add(2, new FlyGoal(this, 0.9));
        goalSelector.add(3, new WanderAroundFarGoal(this, 0.65) {
            @Override
            public boolean canStart() {
                return isOnGround() && super.canStart();
            }
        });
        goalSelector.add(4, new LookAroundGoal(this));
    }

    @Override
    public boolean handleFallDamage(float fallDistance, float damageMultiplier, DamageSource damageSource) {
        return false;
    }

    @Override
    protected RawAnimation selectAnimation(boolean moving) {
        return isOnGround() || isTouchingWater() ? super.selectAnimation(moving) : FLY;
    }
}
