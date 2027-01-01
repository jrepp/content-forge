package forge.sevenkettles;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.tags.BlockTags;
import net.minecraft.world.Difficulty;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.monster.Monster;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.AABB;

final class TemporaryCourt {
    private static final int RADIUS = 5;
    private record Request(BlockPos cauldron, Tier tier, long expires) { }

    static void register() {
        Map<ServerLevel, Map<UUID, Request>> requests = new WeakHashMap<>();
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(player instanceof ServerPlayer operator) || !(world instanceof ServerLevel authority)
                    || !player.isShiftKeyDown() || player.isSpectator() || world.dimension() != Level.OVERWORLD
                    || !player.getItemInHand(hand).is(Items.GLASS_BOTTLE)) return InteractionResult.PASS;
            BlockPos cauldron = hit.getBlockPos();
            if (!hasRing(authority, cauldron)) return InteractionResult.PASS;
            BlockPos start = cauldron.north(4);
            var progress = Progress.get(operator.getServer());
            Tier tier = progress.nextTier(operator);
            Map<UUID, Request> pending = requests.computeIfAbsent(authority, ignored -> new HashMap<>());
            long tick = authority.getGameTime();
            pending.values().removeIf(request -> request.expires() <= tick);
            Request accepted = pending.get(operator.getUUID());
            String error = validate(authority, cauldron, start);
            if (error != null) {
                pending.remove(operator.getUUID());
                operator.displayClientMessage(Component.literal(error), false);
                return InteractionResult.SUCCESS;
            }
            if (accepted == null || !accepted.cauldron().equals(cauldron) || accepted.tier() != tier) {
                preview(authority, start);
                operator.displayClientMessage(Component.literal(tier.id + " · " + tier.school + " · " + tier.cue
                        + (tier.counter.isEmpty() ? "" : " · bring " + tier.counter) + ". Use the bottle again to enter."), false);
                operator.displayClientMessage(Component.literal("Unclaimed rewards can be recovered from this ring."), false);
                progress.claim(operator);
                if (pending.size() >= 64) {
                    operator.displayClientMessage(Component.literal("The court is busy. Try again shortly."), false);
                    return InteractionResult.SUCCESS;
                }
                pending.put(operator.getUUID(), new Request(cauldron.immutable(), tier, tick + 200));
                return InteractionResult.SUCCESS;
            }
            pending.remove(operator.getUUID());
            if (!progress.qualifies(operator, tier)) {
                operator.displayClientMessage(Component.literal("Craft and carry " + tier.counter + " to enter this court."), false);
                return InteractionResult.SUCCESS;
            }
            CourtWitch witch = SevenKettles.TYPES.get(tier).create(authority);
            if (witch == null) return InteractionResult.FAIL;
            witch.moveTo(start.getX() + .5, start.getY(), start.getZ() + .5, 0, 0);
            witch.start(Set.of(operator.getUUID()), false, false);
            if (!authority.addFreshEntity(witch)) return InteractionResult.FAIL;
            operator.displayClientMessage(Component.literal("The ring invited " + tier.id + "."), true);
            return InteractionResult.SUCCESS;
        });
    }

    private static boolean hasRing(ServerLevel world, BlockPos center) {
        if (!world.getBlockState(center).is(Blocks.WATER_CAULDRON)) return false;
        for (var block : BlockPos.betweenClosed(center.offset(-1, 0, -1), center.offset(1, 0, 1))) {
            if (!block.equals(center) && !world.getBlockState(block).is(BlockTags.PLANKS)) return false;
        }
        return true;
    }

    private static String validate(ServerLevel world, BlockPos cauldron, BlockPos center) {
        if (world.getDifficulty() == Difficulty.PEACEFUL) return "A court cannot open on Peaceful.";
        if (!world.canSeeSky(cauldron.above())) return "Build the ring outdoors beneath an open sky.";
        for (var floor : BlockPos.betweenClosed(center.offset(-RADIUS, -1, -RADIUS), center.offset(RADIUS, -1, RADIUS))) {
            BlockPos ground = floor.immutable();
            if (!world.getBlockState(ground).isFaceSturdy(world, ground, Direction.UP)) {
                return "The court needs level ground at " + ground.toShortString() + ".";
            }
            boolean ring = Math.abs(ground.getX() - cauldron.getX()) <= 1 && Math.abs(ground.getZ() - cauldron.getZ()) <= 1;
            int clearance = Math.abs(ground.getX() - center.getX()) <= 2 && Math.abs(ground.getZ() - center.getZ()) <= 2 ? 8 : 3;
            for (int offset = ring ? 2 : 1; offset <= clearance; offset++) {
                if (!world.isEmptyBlock(ground.above(offset))) return "The court is obstructed at " + ground.above(offset).toShortString() + ".";
            }
        }
        if (!world.getEntitiesOfClass(Monster.class, new AABB(center).inflate(12), Monster::isAlive).isEmpty()) {
            return "Clear nearby hostiles before opening the court.";
        }
        if (!world.getEntitiesOfClass(CourtWitch.class, new AABB(center).inflate(96), CourtWitch::isAlive).isEmpty()) {
            return "A second court cannot open within ninety-six blocks.";
        }
        return null;
    }

    private static void preview(ServerLevel world, BlockPos center) {
        for (int offset = -RADIUS; offset <= RADIUS; offset++) {
            for (int side : new int[]{-RADIUS, RADIUS}) {
                world.sendParticles(ParticleTypes.END_ROD, center.getX() + offset + .5, center.getY() + .1,
                        center.getZ() + side + .5, 1, 0, .05, 0, 0);
                world.sendParticles(ParticleTypes.END_ROD, center.getX() + side + .5, center.getY() + .1,
                        center.getZ() + offset + .5, 1, 0, .05, 0, 0);
            }
        }
    }
}
