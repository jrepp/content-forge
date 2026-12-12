package forge.sevenkettles;

import java.util.Set;
import java.util.UUID;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.minecraft.command.argument.BlockPosArgumentType;
import net.minecraft.server.command.CommandManager;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.structure.StructurePlacementData;
import net.minecraft.text.Text;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.world.Difficulty;

final class WitchHall {
    static final String TAG = "kettle_portrait";

    static void register() {
        CommandRegistrationCallback.EVENT.register((dispatcher, access, env) ->
            dispatcher.register(CommandManager.literal("kettlehall").requires(source -> source.hasPermissionLevel(2))
                .then(CommandManager.argument("origin", BlockPosArgumentType.blockPos())
                    .then(CommandManager.literal("build").executes(ctx -> {
                        var source = ctx.getSource();
                        var player = source.getPlayerOrThrow();
                        var pos = BlockPosArgumentType.getLoadedBlockPos(ctx, "origin");
                        var world = source.getWorld();
                        var template = world.getStructureTemplateManager().getTemplate(SevenKettles.id("witch_hall")).orElseThrow();
                        var end = pos.add(template.getSize()).add(-1,-1,-1);
                        if (world.isOutOfHeightLimit(end) || !world.getWorldBorder().contains(end)
                                || !world.getWorldBorder().contains(pos)) {
                            source.sendError(Text.literal("The hall would cross the world boundary."));
                            return 0;
                        }
                        if (!world.getOtherEntities(null, Box.enclosing(pos, end),
                                e -> e.getCommandTags().contains("kettle_gallery")).isEmpty()) {
                            source.sendError(Text.literal("Existing gallery here. Use /kettlehall <origin> cast to restore portraits."));
                            return 0;
                        }
                        if (!template.place(world, pos, pos, new StructurePlacementData(), world.random, 2)) return 0;
                        int count = cast(world, pos, player.getUuid());
                        source.sendFeedback(() -> Text.literal("Witch hall built. Portraits: " + count
                                + ". North entrance " + pos.add(11,5,2).toShortString()), false);
                        return 1;
                    }))
                    .then(CommandManager.literal("cast").executes(ctx -> {
                        var source = ctx.getSource();
                        var pos = BlockPosArgumentType.getLoadedBlockPos(ctx, "origin");
                        int count = cast(source.getWorld(), pos, source.getPlayerOrThrow().getUuid());
                        source.sendFeedback(() -> Text.literal("Added " + count + " portraits. Requires the hall and non-Peaceful difficulty."), false);
                        return count;
                    })))));
    }

    static int cast(ServerWorld world, BlockPos origin, UUID viewer) {
        if (world.getDifficulty() == Difficulty.PEACEFUL) return 0;
        int count = 0;
        for (var tier : Tier.values()) {
            int i = tier.ordinal();
            var foot = origin.add(i==6 ? 11 : i<3 ? 5 : 17,6,i==6 ? 21 : 8+5*(i%3));
            if (!net.minecraft.registry.Registries.BLOCK.getId(world.getBlockState(foot.down()).getBlock())
                    .equals(SevenKettles.id("moon_ridge"))) continue;
            if (!world.getEntitiesByClass(CourtWitch.class, new Box(foot).expand(.5),
                    e -> e.getCommandTags().contains(TAG)).isEmpty()) continue;
            var witch = SevenKettles.TYPES.get(tier).create(world);
            float yaw = i==6 ? 180 : i<3 ? -90 : 90;
            witch.refreshPositionAndAngles(foot.getX()+.5, foot.getY(), foot.getZ()+.5, yaw, 0);
            witch.setHeadYaw(yaw);
            witch.setBodyYaw(yaw);
            witch.start(Set.of(viewer), true, true);
            witch.setAiDisabled(true);
            witch.setNoGravity(true);
            witch.setInvulnerable(true);
            witch.setSilent(true);
            witch.setPersistent();
            witch.addCommandTag(TAG);
            witch.pose("idle", 0);
            if (world.spawnEntity(witch)) count++;
        }
        return count;
    }
}
