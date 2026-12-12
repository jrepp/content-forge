package forge.sevenkettles;

import java.util.Set;
import java.util.UUID;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.text.Text;
import net.minecraft.world.PersistentState;

/** World-owned progression and pending entitlements. Mutation happens on the server thread. */
final class Progress extends PersistentState {
    private static final Type<Progress> TYPE = new Type<>(Progress::new, Progress::new, null);
    private final NbtCompound players;

    private Progress() {
        this(new NbtCompound());
    }

    private Progress(NbtCompound nbt) {
        players = nbt.getCompound("players");
    }

    static Progress get(MinecraftServer server) {
        return server.getOverworld().getPersistentStateManager().getOrCreate(TYPE, "seven_kettles_progress");
    }

    @Override
    public NbtCompound writeNbt(NbtCompound nbt) {
        nbt.put("players", players.copy());
        return nbt;
    }

    private NbtCompound player(UUID id) {
        String key = id.toString();
        if (!players.contains(key, NbtElement.COMPOUND_TYPE)) players.put(key, new NbtCompound());
        return players.getCompound(key);
    }

    Tier nextTier(ServerPlayerEntity player) {
        return Tier.values()[Math.min(player(player.getUuid()).getInt("cleared"), Tier.values().length - 1)];
    }

    boolean qualifies(ServerPlayerEntity player, Tier tier) {
        if (tier == Tier.REEDWIFE) return true;
        return player(player.getUuid()).getInt("cleared") >= tier.ordinal()
                && player.getInventory().contains(new ItemStack(SevenKettles.ITEMS.get(tier.counter)));
    }

    void clear(Set<UUID> party, Tier tier, UUID encounter, long day) {
        for (UUID id : party) {
            var player = player(id);
            var encounters = player.getCompound("encounters");
            if (encounters.contains(encounter.toString())) continue;
            encounters.putBoolean(encounter.toString(), true);
            player.put("encounters", encounters);
            int level = player.getInt("cleared");
            if (level == tier.ordinal()) player.putInt("cleared", level + 1);
            var pending = player.getCompound("pending");
            if (tier != Tier.MIDNIGHT) {
                add(pending, tier.harvest, 1);
            } else if (level == tier.ordinal()) {
                add(pending, "midnight_crown", 1);
                add(pending, "everfull_kettle", 1);
                add(pending, "minecraft:diamond", 8);
                add(pending, "minecraft:enchanted_golden_apple", 1);
                player.putLong("finale_day", day);
            } else if (!player.contains("finale_day") || player.getLong("finale_day") != day) {
                add(pending, "minecraft:diamond", 1);
                add(pending, "minecraft:glowstone_dust", 4);
                player.putLong("finale_day", day);
            }
            player.put("pending", pending);
            markDirty();
        }
    }

    boolean reissue(ServerPlayerEntity receiver, Tier tier, long day) {
        var record = player(receiver.getUuid());
        if (tier.harvest.isEmpty() || record.getInt("cleared") <= tier.ordinal()) return false;
        String key = "reissued_" + tier.id;
        if (record.contains(key) && record.getLong(key) == day) return false;
        var pending = record.getCompound("pending");
        if (pending.getInt(tier.harvest) > 0
                || receiver.getInventory().contains(new ItemStack(SevenKettles.ITEMS.get(tier.harvest)))) return false;
        record.putLong(key, day);
        add(pending, tier.harvest, 1);
        record.put("pending", pending);
        markDirty();
        return true;
    }

    int claim(ServerPlayerEntity receiver) {
        var pending = player(receiver.getUuid()).getCompound("pending");
        int delivered = 0;
        for (String id : Set.copyOf(pending.getKeys())) {
            Item item = switch (id) {
                case "minecraft:diamond" -> Items.DIAMOND;
                case "minecraft:enchanted_golden_apple" -> Items.ENCHANTED_GOLDEN_APPLE;
                case "minecraft:glowstone_dust" -> Items.GLOWSTONE_DUST;
                default -> SevenKettles.ITEMS.get(id);
            };
            if (item == null) continue;
            int remaining = pending.getInt(id);
            while (remaining > 0) {
                var stack = new ItemStack(item, Math.min(remaining, item.getMaxCount()));
                int count = stack.getCount();
                receiver.getInventory().insertStack(stack);
                int inserted = count - stack.getCount();
                if (inserted == 0) break;
                remaining -= inserted;
                delivered += inserted;
            }
            if (remaining == 0) pending.remove(id);
            else pending.putInt(id, remaining);
        }
        if (delivered > 0) markDirty();
        receiver.sendMessage(Text.literal("Claimed " + delivered + " items. Pending kinds: " + pending.getSize()), false);
        return delivered;
    }

    boolean ready(UUID owner, String key, long tick) {
        var info = player(owner);
        return !info.contains(key) || info.getLong(key) <= tick;
    }

    void cooldown(UUID owner, String key, long tick) {
        player(owner).putLong(key, tick);
        markDirty();
    }

    private static void add(NbtCompound pending, String id, int amount) {
        pending.putInt(id, pending.getInt(id) + amount);
    }
}
