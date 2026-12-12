package forge.sevenkettles;

import java.util.List;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.potion.Potion;
import net.minecraft.potion.PotionUtil;
import net.minecraft.potion.Potions;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.text.Text;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.world.World;

final class EverfullKettle extends Item {
    private static final List<Potion> BREWS = List.of(Potions.STRONG_HEALING, Potions.FIRE_RESISTANCE, Potions.SWIFTNESS);
    private static final List<String> LABELS = List.of("Healing II", "Fire Resistance", "Swiftness");
    private static final String CHOICE = "brew";

    EverfullKettle() {
        super(new Item.Settings().maxCount(1));
    }

    @Override
    public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        ItemStack kettle = user.getStackInHand(hand);
        if (!(user instanceof ServerPlayerEntity player)) return TypedActionResult.success(kettle);
        int choice = Math.floorMod(kettle.getOrCreateNbt().getInt(CHOICE), BREWS.size());
        if (player.isSneaking()) {
            choice = (choice + 1) % BREWS.size();
            kettle.getOrCreateNbt().putInt(CHOICE, choice);
            player.sendMessage(Text.literal("Everfull Kettle · " + LABELS.get(choice)), true);
            return TypedActionResult.success(kettle);
        }
        long day = world.getTimeOfDay() / 24000;
        Progress ledger = Progress.get(player.getServer());
        if (!ledger.ready(player.getUuid(), "kettle_ready_day", day)) {
            player.sendMessage(Text.literal("The kettle refills at dawn."), true);
            return TypedActionResult.fail(kettle);
        }
        int slot = player.getInventory().getSlotWithStack(new ItemStack(Items.GLASS_BOTTLE));
        if (slot < 0) {
            player.sendMessage(Text.literal("Carry an empty glass bottle to fill."), true);
            return TypedActionResult.fail(kettle);
        }
        player.getInventory().getStack(slot).decrement(1);
        player.giveItemStack(PotionUtil.setPotion(new ItemStack(Items.POTION), BREWS.get(choice)));
        ledger.cooldown(player.getUuid(), "kettle_ready_day", day + 1);
        return TypedActionResult.success(kettle);
    }
}
