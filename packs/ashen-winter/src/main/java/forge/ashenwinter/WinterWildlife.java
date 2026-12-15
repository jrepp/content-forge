package forge.ashenwinter;

import net.minecraft.entity.EntityType;
import net.minecraft.entity.mob.PathAwareEntity;
import net.minecraft.world.World;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

abstract class WinterWildlife extends PathAwareEntity implements GeoEntity {
    private final AnimatableInstanceCache animations = GeckoLibUtil.createInstanceCache(this);
    private final RawAnimation idle;
    private final RawAnimation walk;

    WinterWildlife(EntityType<? extends WinterWildlife> type, World world, String model) {
        super(type, world);
        idle = RawAnimation.begin().thenLoop("animation." + model + ".idle");
        walk = RawAnimation.begin().thenLoop("animation." + model + ".walk");
        setPersistent();
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<>(this, "motion", 3,
                state -> state.setAndContinue(selectAnimation(state.isMoving()))));
    }

    protected RawAnimation selectAnimation(boolean moving) {
        return moving ? walk : idle;
    }

    @Override
    public AnimatableInstanceCache getAnimatableInstanceCache() {
        return animations;
    }
}
