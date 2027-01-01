// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerEntityEvents;
import net.minecraft.block.BlockState;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.effect.StatusEffect;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.entity.projectile.PersistentProjectileEntity;
import net.minecraft.item.BowItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

/** With a redstone signal, gives a bow twenty arrows with an effect. The ingredient picks the effect. */
public final class ImbueStation extends Machine {
    private static final int BOW = 0, INGREDIENT = 1, ARROWS = 20, TICKS = 100;
    private static final String KIND = "ImbueKind", CHARGE = "ImbueCharge", TAG = "forge_imbue_";
    private static final Map<Item, String> EFFECTS = Map.of(
        Items.BLAZE_POWDER, "fire", Items.SPIDER_EYE, "poison", Items.FEATHER, "levitation", Items.TNT, "explosion",
        Items.GLASS, "invisibility", Items.SOUL_SAND, "slowness", Items.TORCH, "glowing");

    ImbueStation(BlockPos pos, BlockState state) { super(pos, state, 2); }

    @Override void tick(ServerWorld world) {
        ItemStack bow = stacks.get(BOW);
        String effect = EFFECTS.get(stacks.get(INGREDIENT).getItem());
        if (effect == null || !(bow.getItem() instanceof BowItem) || !world.isReceivingRedstonePower(pos)) return;
        var tag = bow.getOrCreateNbt();
        if (tag.getInt(CHARGE) > 0 && effect.equals(tag.getString(KIND))) return;
        tag.putString(KIND, effect);
        tag.putInt(CHARGE, ARROWS);
        stacks.get(INGREDIENT).decrement(1);
        net.minecraft.block.Block.dropStack(world, pos.up(), removeStack(BOW));
    }

    @Override ActionResult use(PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (hand != Hand.MAIN_HAND) return ActionResult.PASS;
        if (player.getWorld().isClient) return ActionResult.SUCCESS;
        ItemStack held = player.getStackInHand(hand);
        if (held.isEmpty()) {
            for (int slot : new int[] {BOW, INGREDIENT}) {
                if (stacks.get(slot).isEmpty()) continue;
                player.setStackInHand(hand, removeStack(slot));
                return ActionResult.CONSUME;
            }
            player.sendMessage(Text.literal("Add a bow and blaze powder, a spider eye, feather, TNT, glass, soul sand or a torch"), true);
            return ActionResult.CONSUME;
        }
        int slot = held.getItem() instanceof BowItem ? BOW : INGREDIENT;
        if (accepts(slot, held) && stacks.get(slot).isEmpty()) {
            setStack(slot, held);
            player.setStackInHand(hand, ItemStack.EMPTY);
        }
        return ActionResult.CONSUME;
    }

    @Override boolean accepts(int slot, ItemStack stack) {
        return slot == BOW ? stack.getItem() instanceof BowItem : EFFECTS.containsKey(stack.getItem());
    }

    // The effect travels as a command tag, which an arrow keeps when its chunk is saved.
    static void watchArrows() {
        ServerEntityEvents.ENTITY_LOAD.register((entity, world) -> {
            if (!(entity instanceof PersistentProjectileEntity arrow) || arrow.age > 0
                || !(arrow.getOwner() instanceof PlayerEntity player)) return;
            ItemStack bow = player.getMainHandStack();
            var tag = bow.getNbt();
            if (!(bow.getItem() instanceof BowItem) || tag == null || tag.getInt(CHARGE) <= 0) return;
            arrow.addCommandTag(TAG + tag.getString(KIND));
            int left = tag.getInt(CHARGE) - 1;
            tag.putInt(CHARGE, left);
            if (left == 0) {
                tag.remove(KIND);
                tag.remove(CHARGE);
            }
        });
    }

    /** Called by the arrow mixin when an arrow hits an entity on the server. */
    public static void strike(PersistentProjectileEntity arrow, Entity victim) {
        if (!(victim instanceof LivingEntity target) || !(target.getWorld() instanceof ServerWorld world)) return;
        for (String tag : arrow.getCommandTags()) {
            if (!tag.startsWith(TAG)) continue;
            switch (tag.substring(TAG.length())) {
                case "fire" -> target.setOnFireFor(world.random.nextBetween(2, 6));
                // Hurts, but leaves blocks alone.
                case "explosion" -> world.createExplosion(arrow.getOwner(), target.getX(), target.getY(), target.getZ(),
                    world.random.nextBetween(1, 4), World.ExplosionSourceType.NONE);
                case "poison" -> effect(target, StatusEffects.POISON, 1);
                case "levitation" -> effect(target, StatusEffects.LEVITATION, 1);
                case "invisibility" -> effect(target, StatusEffects.INVISIBILITY, 1);
                case "slowness" -> effect(target, StatusEffects.SLOWNESS, 2);
                // Cyclic offered this one but its arrow did nothing.
                case "glowing" -> effect(target, StatusEffects.GLOWING, 0);
                default -> { }
            }
            return;
        }
    }

    private static void effect(LivingEntity target, StatusEffect effect, int strength) {
        target.addStatusEffect(new StatusEffectInstance(effect, TICKS, strength));
    }
}
