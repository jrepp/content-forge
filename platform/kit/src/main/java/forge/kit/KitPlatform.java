package forge.kit;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.LivingEntity;
import net.minecraft.registry.Registries;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;

/** Shared by nested Fabric dependencies. Registration is confined to mod initialization. */
public final class KitPlatform {
    private KitPlatform() {}
    private static final Map<EntityType<?>, BiConsumer<LivingEntity, ServerWorld>> DRIVERS = new LinkedHashMap<>();
    private static final Map<Identifier, Population> POPULATIONS = new LinkedHashMap<>();
    private static final Map<Identifier, Site> SITES = new LinkedHashMap<>();

    public static <T extends LivingEntity> void behavior(EntityType<T> type, BiConsumer<T, ServerWorld> driver) {
        if (Registries.ENTITY_TYPE.getKey(type).isEmpty()) throw new IllegalArgumentException("Register the type first");
        // The key is the exact EntityType<T> used to construct the instance.
        @SuppressWarnings("unchecked")
        BiConsumer<LivingEntity, ServerWorld> dispatch = (entity, world) -> driver.accept((T) entity, world);
        if (DRIVERS.putIfAbsent(type, dispatch) != null) throw new IllegalStateException("Duplicate driver for " + type);
    }

    /** Called immediately after the mob's vanilla tick. Holds no references to live worlds or entities. */
    public static void tick(LivingEntity actor) {
        if (!(actor.getWorld() instanceof ServerWorld world) || !actor.isAlive()) return;
        var driver = DRIVERS.get(actor.getType());
        if (driver == null) throw new IllegalStateException("Unregistered kit driver for " + actor.getType());
        driver.accept(actor, world);
    }

    @FunctionalInterface public interface Population {
        boolean spawn(ServerWorld world, BlockPos ground);
    }

    public static void population(Identifier id, Population hook) {
        if (POPULATIONS.putIfAbsent(id, hook) != null) throw new IllegalStateException("Duplicate population " + id);
    }
    public static Map<Identifier, Population> populations() { return Map.copyOf(POPULATIONS); }
    public static Set<EntityType<?>> actors() { return Set.copyOf(DRIVERS.keySet()); }

    /** Advertise only the kit's own sets. Minecraft and datapacks own the live resources. */
    public static void sites(String namespace, String... sets) {
        for (String name : sets) {
            var id = new Identifier(namespace, name);
            if (SITES.putIfAbsent(id, new Site(id)) != null) throw new IllegalStateException("Duplicate site " + id);
        }
    }
    public static Map<Identifier, Site> sites() { return Map.copyOf(SITES); }
}
