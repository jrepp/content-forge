// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.common.collect.ImmutableMultimap;
import com.google.common.collect.Multimap;
import java.util.List;
import java.util.UUID;
import net.fabricmc.fabric.api.item.v1.FabricItem;
import net.fabricmc.fabric.api.item.v1.FabricItemSettings;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.TagKey;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.item.ArmorItem;
import net.minecraft.world.item.ArmorMaterial;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;

/** Read final tool stats without running old modifiers. Only the separate rehearsal wear counter changes. */
final class RecoveredTinkers {
    private static final String WEAR = "ContentForgeWear";

    // Per-class damagePotential, attackSpeed and miningSpeedModifier from the pinned 1.12 tools.
    enum Kind {
        PICKAXE("tconstruct:pickaxe", 1, 1.2, 1, BlockTags.MINEABLE_WITH_PICKAXE),
        HAMMER("tconstruct:hammer", 1.2, 0.8, 0.4f, BlockTags.MINEABLE_WITH_PICKAXE),
        LUMBER_AXE("tconstruct:lumberaxe", 1.2, 0.8, 0.35f, BlockTags.MINEABLE_WITH_AXE),
        EXCAVATOR("tconstruct:excavator", 1.25, 0.7, 0.28f, BlockTags.MINEABLE_WITH_SHOVEL),
        BROADSWORD("tconstruct:broadsword", 1, 1.6, 0, null),
        CLEAVER("tconstruct:cleaver", 1.2, 0.7, 0, null),
        KATANA("plustic:katana", 0.77, 2.55, 0, null),
        LEGGINGS("conarm:leggings", 0, 0, 0, null);

        final String source;
        final double attack, speed;
        final float mining;
        final TagKey<Block> effective;

        Kind(String source, double attack, double speed, float mining, TagKey<Block> effective) {
            this.source = source;
            this.attack = attack;
            this.speed = speed;
            this.mining = mining;
            this.effective = effective;
        }

        EquipmentSlot equipment() { return this == LEGGINGS ? EquipmentSlot.LEGS : null; }

        static Kind resolve(String item, String source) {
            for (Kind kind : values())
                if (kind.source.equals(source) && item.equals("stored_" + source.replace(':', '_'))) return kind;
            throw new IllegalArgumentException("Unknown Tinker source");
        }
    }

    record Stats(int limit, int wear, double attack, double speed, float mining, int tier, double armor, double toughness) {
        boolean active() { return wear < limit; }
        int width() { return Math.round(13f * (limit - wear) / limit); }

        static Stats read(CompoundTag root, Kind kind) {
            if (root == null || !root.contains(WEAR, Tag.TAG_INT)) return null;
            var original = root.getCompound("ContentForgeArchive");
            var tag = original.getCompound("tag");
            var stats = tag.getCompound("Stats");
            int limit = stats.getInt("Durability"), wear = root.getInt(WEAR);
            if (!kind.source.equals(original.getString("id")) || original.getByte("Count") != 1
                    || !original.contains("Damage", Tag.TAG_SHORT) || !tag.contains("TinkerData", Tag.TAG_COMPOUND)
                    || !stats.contains("Durability", Tag.TAG_INT) || limit <= 0 || limit > Short.MAX_VALUE
                    || original.getShort("Damage") < 0 || wear < original.getShort("Damage") || wear > limit) return null;
            if (stats.getBoolean("Broken")) wear = limit;
            if (kind == Kind.LEGGINGS) {
                if (!valid(stats, "Defense", 40) || !valid(stats, "Toughness", 12)) return null;
                // Construct's Armory ArmorHelper weights leggings at 30% and rounds to hundredths.
                double armor = Math.round(stats.getFloat("Defense") * 0.30f * 100) / 100.0;
                return new Stats(limit, wear, 0, 0, 0, 0, armor, stats.getFloat("Toughness"));
            }
            int tier = stats.getInt("HarvestLevel");
            if (!valid(stats, "Attack", 64) || !valid(stats, "MiningSpeed", 128)
                    || !valid(stats, "AttackSpeedMultiplier", 4) || stats.getFloat("AttackSpeedMultiplier") <= 0
                    || !stats.contains("HarvestLevel", Tag.TAG_INT) || tier < 0 || tier > 5) return null;
            return new Stats(limit, wear, stats.getFloat("Attack") * kind.attack,
                stats.getFloat("AttackSpeedMultiplier") * kind.speed, stats.getFloat("MiningSpeed") * kind.mining,
                tier, 0, 0);
        }

        private static boolean valid(CompoundTag stats, String name, int max) {
            return stats.contains(name, Tag.TAG_FLOAT) && stats.getFloat(name) >= 0 && stats.getFloat(name) <= max;
        }
    }

    static boolean consume(CompoundTag tag, Kind kind, int amount) {
        var stats = Stats.read(tag, kind);
        if (amount <= 0 || stats == null || !stats.active()) return false;
        tag.putInt(WEAR, stats.wear + Math.min(stats.limit - stats.wear, amount));
        return true;
    }

    private static void describe(Stats stats, List<Component> text) {
        if (stats == null) text.add(Component.literal("Missing or invalid saved stats"));
        else if (!stats.active()) text.add(Component.literal("Broken"));
        else text.add(Component.literal("Durability " + (stats.limit - stats.wear) + " / " + stats.limit));
    }

    private static AttributeModifier bonus(UUID id, String name, double value) {
        return new AttributeModifier(id, name, value, AttributeModifier.Operation.ADDITION);
    }

    private static final class Tool extends Item implements FabricItem {
        private final Kind kind;

        Tool(Kind kind) {
            super(new Properties().stacksTo(1));
            this.kind = kind;
        }

        @Override public Multimap<Attribute, AttributeModifier> getAttributeModifiers(ItemStack stack, EquipmentSlot slot) {
            var stats = Stats.read(stack.getTag(), kind);
            if (slot != EquipmentSlot.MAINHAND || stats == null || !stats.active()) return ImmutableMultimap.of();
            return ImmutableMultimap.of(
                Attributes.ATTACK_DAMAGE, bonus(BASE_ATTACK_DAMAGE_UUID, "Tool damage", stats.attack),
                Attributes.ATTACK_SPEED, bonus(BASE_ATTACK_SPEED_UUID, "Tool speed", stats.speed - 4));
        }

        @Override public boolean isSuitableFor(ItemStack stack, BlockState state) {
            var stats = Stats.read(stack.getTag(), kind);
            return stats != null && stats.active() && kind.effective != null && state.is(kind.effective)
                && (stats.tier >= 3 || !state.is(BlockTags.NEEDS_DIAMOND_TOOL))
                && (stats.tier >= 2 || !state.is(BlockTags.NEEDS_IRON_TOOL))
                && (stats.tier >= 1 || !state.is(BlockTags.NEEDS_STONE_TOOL));
        }

        @Override public float getDestroySpeed(ItemStack stack, BlockState state) {
            var stats = Stats.read(stack.getTag(), kind);
            return stats != null && stats.active() && kind.effective != null && state.is(kind.effective)
                ? stats.mining : 1;
        }

        @Override public boolean mineBlock(ItemStack stack, Level level, BlockState state, BlockPos pos, LivingEntity user) {
            return !level.isClientSide && state.getDestroySpeed(level, pos) > 0
                && consume(stack.getTag(), kind, kind.effective == null ? 2 : 1);
        }

        @Override public boolean hurtEnemy(ItemStack stack, LivingEntity target, LivingEntity user) {
            return !user.level().isClientSide && consume(stack.getTag(), kind, kind.effective == null ? 1 : 2);
        }

        @Override public boolean isBarVisible(ItemStack stack) { return true; }
        @Override public int getBarWidth(ItemStack stack) {
            var stats = Stats.read(stack.getTag(), kind);
            return stats == null ? 0 : stats.width();
        }
        @Override public int getBarColor(ItemStack stack) { return 0x67BD96; }
        @Override public void appendHoverText(ItemStack stack, Level level, List<Component> text, TooltipFlag flag) {
            describe(Stats.read(stack.getTag(), kind), text);
        }
    }

    // The material itself grants no armor. Stack-aware attributes apply the saved defense only while usable.
    private enum Material implements ArmorMaterial {
        INSTANCE;
        public int getDurabilityForType(ArmorItem.Type type) { return Short.MAX_VALUE; }
        public int getDefenseForType(ArmorItem.Type type) { return 0; }
        public int getEnchantmentValue() { return 0; }
        public SoundEvent getEquipSound() { return SoundEvents.ARMOR_EQUIP_GENERIC; }
        public Ingredient getRepairIngredient() { return Ingredient.EMPTY; }
        public String getName() { return "forge_unification_conarm"; }
        public float getToughness() { return 0; }
        public float getKnockbackResistance() { return 0; }
    }

    private static final class Leggings extends ArmorItem implements FabricItem {
        private static final UUID BONUS = UUID.fromString("44765f69-a677-441f-b0ba-a4c21b297b04");

        Leggings() {
            super(Material.INSTANCE, Type.LEGGINGS, new FabricItemSettings().customDamage((stack, amount, user, callback) -> {
                consume(stack.getTag(), Kind.LEGGINGS, amount);
                return 0; // Durability is stored per stack. A broken item retains its original archive.
            }));
        }

        @Override public Multimap<Attribute, AttributeModifier> getAttributeModifiers(ItemStack stack, EquipmentSlot slot) {
            var stats = Stats.read(stack.getTag(), Kind.LEGGINGS);
            if (slot != EquipmentSlot.LEGS || stats == null || !stats.active()) return ImmutableMultimap.of();
            return ImmutableMultimap.of(
                Attributes.ARMOR, bonus(BONUS, "Leggings defense", stats.armor),
                Attributes.ARMOR_TOUGHNESS, bonus(BONUS, "Leggings toughness", stats.toughness));
        }

        @Override public boolean isEnchantable(ItemStack stack) { return false; }
        @Override public boolean isBarVisible(ItemStack stack) { return true; }
        @Override public int getBarWidth(ItemStack stack) {
            var stats = Stats.read(stack.getTag(), Kind.LEGGINGS);
            return stats == null ? 0 : stats.width();
        }
        @Override public int getBarColor(ItemStack stack) { return 0x67BD96; }
        @Override public void appendHoverText(ItemStack stack, Level level, List<Component> text, TooltipFlag flag) {
            describe(Stats.read(stack.getTag(), Kind.LEGGINGS), text);
        }
    }

    static Item create(Kind kind) { return kind == Kind.LEGGINGS ? new Leggings() : new Tool(kind); }

    private RecoveredTinkers() {}
}
