package forge.sevenkettles;

import net.minecraft.entity.Entity;
import net.minecraft.entity.EquipmentSlot;
import net.minecraft.entity.effect.StatusEffectCategory;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.projectile.thrown.PotionEntity;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.text.Text;

public final class CrownProtection {
    private CrownProtection() { }

    public static boolean absorb(ServerPlayerEntity player, StatusEffectInstance effect, Entity source) {
        if (!(source instanceof PotionEntity || source instanceof CourtWitch)
                || effect.getEffectType().getCategory() != StatusEffectCategory.HARMFUL
                || !player.getEquippedStack(EquipmentSlot.HEAD).isOf(SevenKettles.ITEMS.get("midnight_crown"))) return false;
        long tick = player.getWorld().getTime();
        Progress ledger = Progress.get(player.getServer());
        if (!ledger.ready(player.getUuid(), "crown_ready_tick", tick)) return false;
        ledger.cooldown(player.getUuid(), "crown_ready_tick", tick + 1200);
        player.heal(4);
        player.sendMessage(Text.literal("The Midnight Crown absorbed a harmful brew."), true);
        return true;
    }
}
