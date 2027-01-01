package forge.ashenwinter;

import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.ai.attributes.AttributeSupplier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.ai.control.FlyingMoveControl;
import net.minecraft.world.entity.ai.goal.FloatGoal;
import net.minecraft.world.entity.ai.goal.RandomLookAroundGoal;
import net.minecraft.world.entity.ai.goal.WaterAvoidingRandomFlyingGoal;
import net.minecraft.world.entity.ai.goal.WaterAvoidingRandomStrollGoal;
import net.minecraft.world.entity.ai.navigation.FlyingPathNavigation;
import net.minecraft.world.entity.ai.navigation.PathNavigation;
import net.minecraft.world.level.Level;
import software.bernie.geckolib.core.animation.RawAnimation;

final class Raven extends WinterWildlife {
    private static final RawAnimation FLY = RawAnimation.begin().thenLoop("animation.raven.fly");

    Raven(EntityType<? extends Raven> type, Level world) {
        super(type, world, "raven");
        // Release flight control when the route ends so the raven can settle onto a perch.
        moveControl = new FlyingMoveControl(this, 20, false);
    }

    static AttributeSupplier.Builder createAttributes() {
        return createMobAttributes()
                .add(Attributes.MAX_HEALTH, 8)
                .add(Attributes.MOVEMENT_SPEED, 0.19)
                .add(Attributes.FLYING_SPEED, 0.48)
                .add(Attributes.FOLLOW_RANGE, 16);
    }

    @Override
    protected PathNavigation createNavigation(Level world) {
        FlyingPathNavigation navigation = new FlyingPathNavigation(this, world);
        navigation.setCanOpenDoors(false);
        navigation.setCanPassDoors(false);
        return navigation;
    }

    @Override
    protected void registerGoals() {
        goalSelector.addGoal(0, new FloatGoal(this));
        goalSelector.addGoal(2, new WaterAvoidingRandomFlyingGoal(this, 0.9));
        goalSelector.addGoal(3, new WaterAvoidingRandomStrollGoal(this, 0.65) {
            @Override
            public boolean canUse() {
                return onGround() && super.canUse();
            }
        });
        goalSelector.addGoal(4, new RandomLookAroundGoal(this));
    }

    @Override
    public boolean causeFallDamage(float fallDistance, float damageMultiplier, DamageSource damageSource) {
        return false;
    }

    @Override
    protected RawAnimation selectAnimation(boolean moving) {
        return onGround() || isInWater() ? super.selectAnimation(moving) : FLY;
    }
}
