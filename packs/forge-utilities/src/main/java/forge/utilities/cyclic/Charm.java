// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Item rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.block.Blocks;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.attribute.EntityAttributeModifier;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

/** Works while it is carried and switched on. A worn out charm stays where it is, so that it can be repaired. */
abstract class Charm extends Gadget {
    private final Item repair;

    Charm(int durability, Item repair) {
        super(durability, "onoff", true);
        this.repair = repair;
    }

    final boolean works(ItemStack stack) { return isOn(stack) && stack.getDamage() < stack.getMaxDamage(); }
    abstract void carried(ServerPlayerEntity player, ItemStack stack);

    @Override public boolean hasGlint(ItemStack stack) { return works(stack) || super.hasGlint(stack); }
    @Override public boolean canRepair(ItemStack stack, ItemStack ingredient) { return repair != null && ingredient.isOf(repair); }

    static void tick(ServerPlayerEntity player) {
        int speed = 0;
        if (player.isAlive() && !player.isSpectator()) {
            var inventory = player.getInventory();
            for (int i = 0; i < inventory.size(); i++) {
                ItemStack stack = inventory.getStack(i);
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
        private static final Map<ServerPlayerEntity, LivingEntity> BOOSTED = new WeakHashMap<>();

        Speed(int durability, Item repair) { super(durability, repair); }

        @Override void carried(ServerPlayerEntity player, ItemStack stack) {
            if (player.getRandom().nextDouble() < 0.005) wear(player, stack);
        }

        /**
         * Cyclic pushed the player on the client. An attribute has the same effect on the ground
         * and reaches a client that does not have this module. Several charms add up, as before.
         */
        static void apply(ServerPlayerEntity player, int charms) {
            LivingEntity target = player.getVehicle() instanceof LivingEntity mount
                && mount.getControllingPassenger() == player ? mount : player;
            LivingEntity before = BOOSTED.get(player);
            if (before != null && (before != target || charms == 0)) {
                var speed = before.getAttributeInstance(EntityAttributes.GENERIC_MOVEMENT_SPEED);
                if (speed != null) speed.removeModifier(BOOST);
                BOOSTED.remove(player);
            }
            var speed = target.getAttributeInstance(EntityAttributes.GENERIC_MOVEMENT_SPEED);
            if (charms == 0 || speed == null) return;
            var present = speed.getModifier(BOOST);
            if (present == null || present.getValue() != charms * STEP) {
                speed.removeModifier(BOOST);
                speed.addTemporaryModifier(new EntityAttributeModifier(BOOST, "Speed Charm", charms * STEP,
                    EntityAttributeModifier.Operation.ADDITION));
            }
            BOOSTED.put(player, target);
        }
    }

    static final class Fire extends Charm {
        Fire(int durability, Item repair) { super(durability, repair); }

        @Override void carried(ServerPlayerEntity player, ItemStack stack) {
            if (!player.isOnFire() || player.hasStatusEffect(StatusEffects.FIRE_RESISTANCE)) return;
            player.addStatusEffect(new StatusEffectInstance(StatusEffects.FIRE_RESISTANCE, 200));
            wear(player, stack);
            var world = player.getServerWorld();
            world.playSound(null, player.getBlockPos(), SoundEvents.BLOCK_FIRE_EXTINGUISH, SoundCategory.PLAYERS, 1, 1);
            world.spawnParticles(ParticleTypes.FISHING, player.getX(), player.getBodyY(0.5), player.getZ(), 12, 0.3, 0.5, 0.3, 0);
        }
    }

    /** Lights dark ground from its own durability, and refills itself with carried torches. */
    static final class Torch extends Charm {
        private static final int DARK = 7;

        Torch(int durability) { super(durability, null); }

        @Override void carried(ServerPlayerEntity player, ItemStack stack) {
            var world = player.getServerWorld();
            BlockPos pos = player.getBlockPos();
            if (world.getLightLevel(pos) < DARK && world.isAir(pos)
                    && world.getBlockState(pos.down()).isSideSolidFullSquare(world, pos.down(), Direction.UP)) {
                if (!player.canModifyBlocks() || !world.canPlayerModifyAt(player, pos)
                        || !world.setBlockState(pos, Blocks.TORCH.getDefaultState())) return;
                world.playSound(null, pos, SoundEvents.BLOCK_WOOD_PLACE, SoundCategory.BLOCKS, 1, 0.8f);
                wear(player, stack);
            } else if (stack.isDamaged()) {
                var inventory = player.getInventory();
                for (int i = 0; i < inventory.size(); i++) {
                    if (!inventory.getStack(i).isOf(Items.TORCH)) continue;
                    inventory.removeStack(i, 1);
                    stack.setDamage(stack.getDamage() - 1);
                    return;
                }
            }
        }
    }
}
