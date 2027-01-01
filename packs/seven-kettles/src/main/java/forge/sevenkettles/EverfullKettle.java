package forge.sevenkettles;

import java.util.List;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.alchemy.Potion;
import net.minecraft.world.item.alchemy.PotionUtils;
import net.minecraft.world.item.alchemy.Potions;
import net.minecraft.world.level.Level;

final class EverfullKettle extends Item {
    private static final List<Potion> BREWS = List.of(Potions.STRONG_HEALING, Potions.FIRE_RESISTANCE, Potions.SWIFTNESS);
    private static final List<String> LABELS = List.of("Healing II", "Fire Resistance", "Swiftness");
    private static final String CHOICE = "brew";

    EverfullKettle() {
        super(new Item.Properties().stacksTo(1));
    }

    @Override
    public InteractionResultHolder<ItemStack> use(Level world, Player user, InteractionHand hand) {
        ItemStack kettle = user.getItemInHand(hand);
        if (!(user instanceof ServerPlayer player)) return InteractionResultHolder.success(kettle);
        int choice = Math.floorMod(kettle.getOrCreateTag().getInt(CHOICE), BREWS.size());
        if (player.isShiftKeyDown()) {
            choice = (choice + 1) % BREWS.size();
            kettle.getOrCreateTag().putInt(CHOICE, choice);
            player.displayClientMessage(Component.literal("Everfull Kettle · " + LABELS.get(choice)), true);
            return InteractionResultHolder.success(kettle);
        }
        long day = world.getDayTime() / 24000;
        Progress ledger = Progress.get(player.getServer());
        if (!ledger.ready(player.getUUID(), "kettle_ready_day", day)) {
            player.displayClientMessage(Component.literal("The kettle refills at dawn."), true);
            return InteractionResultHolder.fail(kettle);
        }
        int slot = player.getInventory().findSlotMatchingItem(new ItemStack(Items.GLASS_BOTTLE));
        if (slot < 0) {
            player.displayClientMessage(Component.literal("Carry an empty glass bottle to fill."), true);
            return InteractionResultHolder.fail(kettle);
        }
        player.getInventory().getItem(slot).shrink(1);
        player.addItem(PotionUtils.setPotion(new ItemStack(Items.POTION), BREWS.get(choice)));
        ledger.cooldown(player.getUUID(), "kettle_ready_day", day + 1);
        return InteractionResultHolder.success(kettle);
    }
}
