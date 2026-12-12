package forge.sevenkettles;

import java.util.List;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.server.network.ServerPlayerEntity;

final class CraftingKit {
    static void give(ServerPlayerEntity player, Tier tier) {
        player.giveItemStack(new ItemStack(SevenKettles.ITEMS.get(Tier.values()[tier.ordinal() - 1].harvest)));
        List<Item> materials = switch (tier) {
            case TALLOW -> List.of(Items.IRON_INGOT, Items.STICK);
            case BRIAR -> List.of(Items.IRON_INGOT, Items.STRING);
            case GLASS -> List.of(Items.GLASS, Items.GOLD_INGOT);
            case BELL -> List.of(Items.WHITE_WOOL, Items.STRING);
            case HOUSE -> List.of(Items.CHAIN, Items.LEATHER);
            case MIDNIGHT -> List.of(Items.GOLD_INGOT, Items.REDSTONE, Items.AMETHYST_SHARD);
            default -> List.of();
        };
        materials.forEach(item -> player.giveItemStack(new ItemStack(item)));
    }
}
