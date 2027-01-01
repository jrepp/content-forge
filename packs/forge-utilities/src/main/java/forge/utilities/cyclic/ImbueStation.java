// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.Map;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerEntityEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.effect.MobEffect;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.AbstractArrow;
import net.minecraft.world.item.BowItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

/** With a redstone signal, gives a bow twenty arrows with an effect. The ingredient picks the effect. */
public final class ImbueStation extends Machine {
    private static final int BOW = 0, INGREDIENT = 1, ARROWS = 20, TICKS = 100;
    private static final String KIND = "ImbueKind", CHARGE = "ImbueCharge", TAG = "forge_imbue_";
    private static final Map<Item, String> EFFECTS = Map.of(
        Items.BLAZE_POWDER, "fire", Items.SPIDER_EYE, "poison", Items.FEATHER, "levitation", Items.TNT, "explosion",
        Items.GLASS, "invisibility", Items.SOUL_SAND, "slowness", Items.TORCH, "glowing");

    ImbueStation(BlockPos pos, BlockState state) { super(pos, state, 2); }

    @Override void tick(ServerLevel world) {
        ItemStack bow = stacks.get(BOW);
        String effect = EFFECTS.get(stacks.get(INGREDIENT).getItem());
        if (effect == null || !(bow.getItem() instanceof BowItem) || !world.hasNeighborSignal(worldPosition)) return;
        var tag = bow.getOrCreateTag();
        if (tag.getInt(CHARGE) > 0 && effect.equals(tag.getString(KIND))) return;
        tag.putString(KIND, effect);
        tag.putInt(CHARGE, ARROWS);
        stacks.get(INGREDIENT).shrink(1);
        net.minecraft.world.level.block.Block.popResource(world, worldPosition.above(), removeItemNoUpdate(BOW));
    }

    @Override InteractionResult use(Player player, InteractionHand hand, BlockHitResult hit) {
        if (hand != InteractionHand.MAIN_HAND) return InteractionResult.PASS;
        if (player.level().isClientSide) return InteractionResult.SUCCESS;
        ItemStack held = player.getItemInHand(hand);
        if (held.isEmpty()) {
            for (int slot : new int[] {BOW, INGREDIENT}) {
                if (stacks.get(slot).isEmpty()) continue;
                player.setItemInHand(hand, removeItemNoUpdate(slot));
                return InteractionResult.CONSUME;
            }
            player.displayClientMessage(Component.literal("Add a bow and blaze powder, a spider eye, feather, TNT, glass, soul sand or a torch"), true);
            return InteractionResult.CONSUME;
        }
        int slot = held.getItem() instanceof BowItem ? BOW : INGREDIENT;
        if (accepts(slot, held) && stacks.get(slot).isEmpty()) {
            setItem(slot, held);
            player.setItemInHand(hand, ItemStack.EMPTY);
        }
        return InteractionResult.CONSUME;
    }

    @Override boolean accepts(int slot, ItemStack stack) {
        return slot == BOW ? stack.getItem() instanceof BowItem : EFFECTS.containsKey(stack.getItem());
    }

    // The effect travels as a command tag, which an arrow keeps when its chunk is saved.
    static void watchArrows() {
        ServerEntityEvents.ENTITY_LOAD.register((entity, world) -> {
            if (!(entity instanceof AbstractArrow arrow) || arrow.tickCount > 0
                || !(arrow.getOwner() instanceof Player player)) return;
            ItemStack bow = player.getMainHandItem();
            var tag = bow.getTag();
            if (!(bow.getItem() instanceof BowItem) || tag == null || tag.getInt(CHARGE) <= 0) return;
            arrow.addTag(TAG + tag.getString(KIND));
            int left = tag.getInt(CHARGE) - 1;
            tag.putInt(CHARGE, left);
            if (left == 0) {
                tag.remove(KIND);
                tag.remove(CHARGE);
            }
        });
    }

    /** Called by the arrow mixin when an arrow hits an entity on the server. */
    public static void strike(AbstractArrow arrow, Entity victim) {
        if (!(victim instanceof LivingEntity target) || !(target.level() instanceof ServerLevel world)) return;
        for (String tag : arrow.getTags()) {
            if (!tag.startsWith(TAG)) continue;
            switch (tag.substring(TAG.length())) {
                case "fire" -> target.setSecondsOnFire(world.random.nextIntBetweenInclusive(2, 6));
                // Hurts, but leaves blocks alone.
                case "explosion" -> world.explode(arrow.getOwner(), target.getX(), target.getY(), target.getZ(),
                    world.random.nextIntBetweenInclusive(1, 4), Level.ExplosionInteraction.NONE);
                case "poison" -> effect(target, MobEffects.POISON, 1);
                case "levitation" -> effect(target, MobEffects.LEVITATION, 1);
                case "invisibility" -> effect(target, MobEffects.INVISIBILITY, 1);
                case "slowness" -> effect(target, MobEffects.MOVEMENT_SLOWDOWN, 2);
                // Cyclic offered this one but its arrow did nothing.
                case "glowing" -> effect(target, MobEffects.GLOWING, 0);
                default -> { }
            }
            return;
        }
    }

    private static void effect(LivingEntity target, MobEffect effect, int strength) {
        target.addEffect(new MobEffectInstance(effect, TICKS, strength));
    }
}
