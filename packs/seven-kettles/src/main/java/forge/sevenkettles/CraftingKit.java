package forge.sevenkettles;

import java.util.List;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

final class CraftingKit {
    static void give(ServerPlayer player, Tier tier) {
        player.addItem(new ItemStack(SevenKettles.ITEMS.get(Tier.values()[tier.ordinal() - 1].harvest)));
        List<Item> materials = switch (tier) {
            case TALLOW -> List.of(Items.IRON_INGOT, Items.STICK);
            case BRIAR -> List.of(Items.IRON_INGOT, Items.STRING);
            case GLASS -> List.of(Items.GLASS, Items.GOLD_INGOT);
            case BELL -> List.of(Items.WHITE_WOOL, Items.STRING);
            case HOUSE -> List.of(Items.CHAIN, Items.LEATHER);
            case MIDNIGHT -> List.of(Items.GOLD_INGOT, Items.REDSTONE, Items.AMETHYST_SHARD);
            default -> List.of();
        };
        materials.forEach(item -> player.addItem(new ItemStack(item)));
    }
}
