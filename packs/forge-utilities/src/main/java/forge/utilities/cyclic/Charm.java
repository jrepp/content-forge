// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;

/** Works while it is carried and switched on. A worn out charm stays where it is, so that it can be repaired. */
abstract class Charm extends Gadget {
    private final Item repair;

    Charm(int durability, Item repair) {
        super(durability, "onoff", true);
        this.repair = repair;
    }

    final boolean works(ItemStack stack) { return isOn(stack) && stack.getDamageValue() < stack.getMaxDamage(); }
    abstract void carried(ServerPlayer player, ItemStack stack);

    @Override public boolean isFoil(ItemStack stack) { return works(stack) || super.isFoil(stack); }
    @Override public boolean isValidRepairItem(ItemStack stack, ItemStack ingredient) { return repair != null && ingredient.is(repair); }

    static void tick(ServerPlayer player) {
        int speed = 0;
        if (player.isAlive() && !player.isSpectator()) {
            var inventory = player.getInventory();
            for (int i = 0; i < inventory.getContainerSize(); i++) {
                ItemStack stack = inventory.getItem(i);
                if (!(stack.getItem() instanceof Charm charm) || !charm.works(stack)) continue;
                if (charm instanceof Speed) speed++;
                charm.carried(player, stack);
            }
        }
        Speed.apply(player, speed);
    }

    static final class Speed extends Charm {
        static final UUID BOOST = UUID.fromString("6f0b6a53-5f0e-4f43-9f3c-6c1f0f1f7a11");
        static final double STEP = 0.08;
        private static final Map<ServerPlayer, LivingEntity> BOOSTED = new WeakHashMap<>();

        Speed(int durability, Item repair) { super(durability, repair); }

        @Override void carried(ServerPlayer player, ItemStack stack) {
            if (player.getRandom().nextDouble() < 0.005) wear(player, stack);
        }

        /**
         * Cyclic pushed the player on the client. An attribute has the same effect on the ground
         * and reaches a client that does not have this module. Several charms add up, as before.
         */
        static void apply(ServerPlayer player, int charms) {
            LivingEntity target = player.getVehicle() instanceof LivingEntity mount
                && mount.getControllingPassenger() == player ? mount : player;
            LivingEntity before = BOOSTED.get(player);
            if (before != null && (before != target || charms == 0)) {
                var speed = before.getAttribute(Attributes.MOVEMENT_SPEED);
                if (speed != null) speed.removeModifier(BOOST);
                BOOSTED.remove(player);
            }
            var speed = target.getAttribute(Attributes.MOVEMENT_SPEED);
            if (charms == 0 || speed == null) return;
            var present = speed.getModifier(BOOST);
            if (present == null || present.getAmount() != charms * STEP) {
                speed.removeModifier(BOOST);
                speed.addTransientModifier(new AttributeModifier(BOOST, "Speed Charm", charms * STEP,
                    AttributeModifier.Operation.ADDITION));
            }
            BOOSTED.put(player, target);
        }
    }

    static final class Fire extends Charm {
        Fire(int durability, Item repair) { super(durability, repair); }

        @Override void carried(ServerPlayer player, ItemStack stack) {
            if (!player.isOnFire() || player.hasEffect(MobEffects.FIRE_RESISTANCE)) return;
            player.addEffect(new MobEffectInstance(MobEffects.FIRE_RESISTANCE, 200));
            wear(player, stack);
            var world = player.serverLevel();
            world.playSound(null, player.blockPosition(), SoundEvents.FIRE_EXTINGUISH, SoundSource.PLAYERS, 1, 1);
            world.sendParticles(ParticleTypes.FISHING, player.getX(), player.getY(0.5), player.getZ(), 12, 0.3, 0.5, 0.3, 0);
        }
    }

    /** Lights dark ground from its own durability, and refills itself with carried torches. */
    static final class Torch extends Charm {
        private static final int DARK = 7;

        Torch(int durability) { super(durability, null); }

        @Override void carried(ServerPlayer player, ItemStack stack) {
            var world = player.serverLevel();
            BlockPos pos = player.blockPosition();
            if (world.getMaxLocalRawBrightness(pos) < DARK && world.isEmptyBlock(pos)
                    && world.getBlockState(pos.below()).isFaceSturdy(world, pos.below(), Direction.UP)) {
                if (!player.mayBuild() || !world.mayInteract(player, pos)
                        || !world.setBlockAndUpdate(pos, Blocks.TORCH.defaultBlockState())) return;
                world.playSound(null, pos, SoundEvents.WOOD_PLACE, SoundSource.BLOCKS, 1, 0.8f);
                wear(player, stack);
            } else if (stack.isDamaged()) {
                var inventory = player.getInventory();
                for (int i = 0; i < inventory.getContainerSize(); i++) {
                    if (!inventory.getItem(i).is(Items.TORCH)) continue;
                    inventory.removeItem(i, 1);
                    stack.setDamageValue(stack.getDamageValue() - 1);
                    return;
                }
            }
        }
    }
}
