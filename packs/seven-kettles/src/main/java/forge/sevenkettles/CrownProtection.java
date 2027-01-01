package forge.sevenkettles;

import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.effect.MobEffectCategory;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.projectile.ThrownPotion;

public final class CrownProtection {
    private CrownProtection() { }

    public static boolean absorb(ServerPlayer player, MobEffectInstance effect, Entity source) {
        if (!(source instanceof ThrownPotion || source instanceof CourtWitch)
                || effect.getEffect().getCategory() != MobEffectCategory.HARMFUL
                || !player.getItemBySlot(EquipmentSlot.HEAD).is(SevenKettles.ITEMS.get("midnight_crown"))) return false;
        long tick = player.level().getGameTime();
        Progress ledger = Progress.get(player.getServer());
        if (!ledger.ready(player.getUUID(), "crown_ready_tick", tick)) return false;
        ledger.cooldown(player.getUUID(), "crown_ready_tick", tick + 1200);
        player.heal(4);
        player.displayClientMessage(Component.literal("The Midnight Crown absorbed a harmful brew."), true);
        return true;
    }
}
