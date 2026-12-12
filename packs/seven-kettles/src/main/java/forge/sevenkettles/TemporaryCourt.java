package forge.sevenkettles;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.block.Blocks;
import net.minecraft.entity.mob.HostileEntity;
import net.minecraft.item.Items;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.world.Difficulty;
import net.minecraft.world.World;

final class TemporaryCourt {
    private static final int RADIUS = 5;
    private record Request(BlockPos cauldron, Tier tier, long expires) { }

    static void register() {
        Map<ServerWorld, Map<UUID, Request>> requests = new WeakHashMap<>();
        UseBlockCallback.EVENT.register((player, world, hand, hit) -> {
            if (!(player instanceof ServerPlayerEntity operator) || !(world instanceof ServerWorld authority)
                    || !player.isSneaking() || player.isSpectator() || world.getRegistryKey() != World.OVERWORLD
                    || !player.getStackInHand(hand).isOf(Items.GLASS_BOTTLE)) return ActionResult.PASS;
            BlockPos cauldron = hit.getBlockPos();
            if (!hasRing(authority, cauldron)) return ActionResult.PASS;
            BlockPos start = cauldron.north(4);
            var progress = Progress.get(operator.getServer());
            Tier tier = progress.nextTier(operator);
            Map<UUID, Request> pending = requests.computeIfAbsent(authority, ignored -> new HashMap<>());
            long tick = authority.getTime();
            pending.values().removeIf(request -> request.expires() <= tick);
            Request accepted = pending.get(operator.getUuid());
            String error = validate(authority, cauldron, start);
            if (error != null) {
                pending.remove(operator.getUuid());
                operator.sendMessage(Text.literal(error), false);
                return ActionResult.SUCCESS;
            }
            if (accepted == null || !accepted.cauldron().equals(cauldron) || accepted.tier() != tier) {
                preview(authority, start);
                operator.sendMessage(Text.literal(tier.id + " · " + tier.school + " · " + tier.cue
                        + (tier.counter.isEmpty() ? "" : " · bring " + tier.counter) + ". Use the bottle again to enter."), false);
                operator.sendMessage(Text.literal("Unclaimed rewards can be recovered from this ring."), false);
                progress.claim(operator);
                if (pending.size() >= 64) {
                    operator.sendMessage(Text.literal("The court is busy. Try again shortly."), false);
                    return ActionResult.SUCCESS;
                }
                pending.put(operator.getUuid(), new Request(cauldron.toImmutable(), tier, tick + 200));
                return ActionResult.SUCCESS;
            }
            pending.remove(operator.getUuid());
            if (!progress.qualifies(operator, tier)) {
                operator.sendMessage(Text.literal("Craft and carry " + tier.counter + " to enter this court."), false);
                return ActionResult.SUCCESS;
            }
            CourtWitch witch = SevenKettles.TYPES.get(tier).create(authority);
            if (witch == null) return ActionResult.FAIL;
            witch.refreshPositionAndAngles(start.getX() + .5, start.getY(), start.getZ() + .5, 0, 0);
            witch.start(Set.of(operator.getUuid()), false, false);
            if (!authority.spawnEntity(witch)) return ActionResult.FAIL;
            operator.sendMessage(Text.literal("The ring invited " + tier.id + "."), true);
            return ActionResult.SUCCESS;
        });
    }

    private static boolean hasRing(ServerWorld world, BlockPos center) {
        if (!world.getBlockState(center).isOf(Blocks.WATER_CAULDRON)) return false;
        for (var block : BlockPos.iterate(center.add(-1, 0, -1), center.add(1, 0, 1))) {
            if (!block.equals(center) && !world.getBlockState(block).isIn(BlockTags.PLANKS)) return false;
        }
        return true;
    }

    private static String validate(ServerWorld world, BlockPos cauldron, BlockPos center) {
        if (world.getDifficulty() == Difficulty.PEACEFUL) return "A court cannot open on Peaceful.";
        if (!world.isSkyVisible(cauldron.up())) return "Build the ring outdoors beneath an open sky.";
        for (var floor : BlockPos.iterate(center.add(-RADIUS, -1, -RADIUS), center.add(RADIUS, -1, RADIUS))) {
            BlockPos ground = floor.toImmutable();
            if (!world.getBlockState(ground).isSideSolidFullSquare(world, ground, Direction.UP)) {
                return "The court needs level ground at " + ground.toShortString() + ".";
            }
            boolean ring = Math.abs(ground.getX() - cauldron.getX()) <= 1 && Math.abs(ground.getZ() - cauldron.getZ()) <= 1;
            int clearance = Math.abs(ground.getX() - center.getX()) <= 2 && Math.abs(ground.getZ() - center.getZ()) <= 2 ? 8 : 3;
            for (int offset = ring ? 2 : 1; offset <= clearance; offset++) {
                if (!world.isAir(ground.up(offset))) return "The court is obstructed at " + ground.up(offset).toShortString() + ".";
            }
        }
        if (!world.getEntitiesByClass(HostileEntity.class, new Box(center).expand(12), HostileEntity::isAlive).isEmpty()) {
            return "Clear nearby hostiles before opening the court.";
        }
        if (!world.getEntitiesByClass(CourtWitch.class, new Box(center).expand(96), CourtWitch::isAlive).isEmpty()) {
            return "A second court cannot open within ninety-six blocks.";
        }
        return null;
    }

    private static void preview(ServerWorld world, BlockPos center) {
        for (int offset = -RADIUS; offset <= RADIUS; offset++) {
            for (int side : new int[]{-RADIUS, RADIUS}) {
                world.spawnParticles(ParticleTypes.END_ROD, center.getX() + offset + .5, center.getY() + .1,
                        center.getZ() + side + .5, 1, 0, .05, 0, 0);
                world.spawnParticles(ParticleTypes.END_ROD, center.getX() + side + .5, center.getY() + .1,
                        center.getZ() + offset + .5, 1, 0, .05, 0, 0);
            }
        }
    }
}
