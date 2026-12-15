package forge.ashenwinter;

import net.minecraft.entity.EntityType;
import net.minecraft.entity.ai.goal.LookAroundGoal;
import net.minecraft.entity.ai.goal.SwimGoal;
import net.minecraft.entity.ai.goal.WanderAroundFarGoal;
import net.minecraft.entity.attribute.DefaultAttributeContainer;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.world.World;

final class FrostScorpion extends WinterWildlife {
    FrostScorpion(EntityType<? extends FrostScorpion> type, World world) {
        super(type, world, "frost_scorpion");
    }

    static DefaultAttributeContainer.Builder createAttributes() {
        return createMobAttributes()
                .add(EntityAttributes.GENERIC_MAX_HEALTH, 10)
                .add(EntityAttributes.GENERIC_MOVEMENT_SPEED, 0.17)
                .add(EntityAttributes.GENERIC_FOLLOW_RANGE, 12);
    }

    @Override
    protected void initGoals() {
        goalSelector.add(0, new SwimGoal(this));
        goalSelector.add(2, new WanderAroundFarGoal(this, 0.85));
        goalSelector.add(3, new LookAroundGoal(this));
    }
}
