package forge.sevenkettles;

import java.util.Set;
import java.util.UUID;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.minecraft.commands.Commands;
import net.minecraft.commands.arguments.coordinates.BlockPosArgument;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings;
import net.minecraft.world.phys.AABB;

final class WitchHall {
    static final String TAG = "kettle_portrait";

    static void register() {
        CommandRegistrationCallback.EVENT.register((dispatcher, access, env) ->
            dispatcher.register(Commands.literal("kettlehall").requires(source -> source.hasPermission(2))
                .then(Commands.argument("origin", BlockPosArgument.blockPos())
                    .then(Commands.literal("build").executes(ctx -> {
                        var source = ctx.getSource();
                        var player = source.getPlayerOrException();
                        var pos = BlockPosArgument.getLoadedBlockPos(ctx, "origin");
                        var world = source.getLevel();
                        var template = world.getStructureManager().get(SevenKettles.id("witch_hall")).orElseThrow();
                        var end = pos.offset(template.getSize()).offset(-1,-1,-1);
                        if (world.isOutsideBuildHeight(end) || !world.getWorldBorder().isWithinBounds(end)
                                || !world.getWorldBorder().isWithinBounds(pos)) {
                            source.sendFailure(Component.literal("The hall would cross the world boundary."));
                            return 0;
                        }
                        if (!world.getEntities((net.minecraft.world.entity.Entity) null, AABB.encapsulatingFullBlocks(pos, end),
                                e -> e.getTags().contains("kettle_gallery")).isEmpty()) {
                            source.sendFailure(Component.literal("Existing gallery here. Use /kettlehall <origin> cast to restore portraits."));
                            return 0;
                        }
                        if (!template.placeInWorld(world, pos, pos, new StructurePlaceSettings(), world.random, 2)) return 0;
                        int count = cast(world, pos, player.getUUID());
                        source.sendSuccess(() -> Component.literal("Witch hall built. Portraits: " + count
                                + ". North entrance " + pos.offset(11,5,2).toShortString()), false);
                        return 1;
                    }))
                    .then(Commands.literal("cast").executes(ctx -> {
                        var source = ctx.getSource();
                        var pos = BlockPosArgument.getLoadedBlockPos(ctx, "origin");
                        int count = cast(source.getLevel(), pos, source.getPlayerOrException().getUUID());
                        source.sendSuccess(() -> Component.literal("Added " + count + " portraits. Requires the hall and non-Peaceful difficulty."), false);
                        return count;
                    })))));
    }

    static int cast(ServerLevel world, BlockPos origin, UUID viewer) {
        if (world.getDifficulty() == Difficulty.PEACEFUL) return 0;
        int count = 0;
        for (var tier : Tier.values()) {
            int i = tier.ordinal();
            var foot = origin.offset(i==6 ? 11 : i<3 ? 5 : 17,6,i==6 ? 21 : 8+5*(i%3));
            if (!net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(world.getBlockState(foot.below()).getBlock())
                    .equals(SevenKettles.id("moon_ridge"))) continue;
            if (!world.getEntitiesOfClass(CourtWitch.class, new AABB(foot).inflate(.5),
                    e -> e.getTags().contains(TAG)).isEmpty()) continue;
            var witch = SevenKettles.TYPES.get(tier).create(world);
            float yaw = i==6 ? 180 : i<3 ? -90 : 90;
            witch.moveTo(foot.getX()+.5, foot.getY(), foot.getZ()+.5, yaw, 0);
            witch.setYHeadRot(yaw);
            witch.setYBodyRot(yaw);
            witch.start(Set.of(viewer), true, true);
            witch.setNoAi(true);
            witch.setNoGravity(true);
            witch.setInvulnerable(true);
            witch.setSilent(true);
            witch.setPersistenceRequired();
            witch.addTag(TAG);
            witch.pose("idle", 0);
            if (world.addFreshEntity(witch)) count++;
        }
        return count;
    }
}
