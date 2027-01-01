// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonObject;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.Block;
import net.minecraft.block.BlockEntityProvider;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.IntProperty;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;

final class RecoveredOpenBlocks {
    static final class Elevator extends Block {
        final int dye, turn;

        Elevator(Settings settings, JsonObject spec) {
            super(settings);
            dye = spec.get("dye").getAsInt();
            turn = spec.has("turn") ? spec.get("turn").getAsInt() : -1;
            if (dye < 0 || dye > 15 || turn < -1 || turn > 3) throw new IllegalArgumentException("Invalid elevator");
        }
    }

    private record Footing(BlockPos pos, boolean grounded, boolean sneaking) {}

    // Use the vanilla motion stream. No legacy OpenMods packets are sent to Minosoft.
    static void registerElevators() {
        var feet = new WeakHashMap<ServerPlayerEntity, Footing>();
        ServerTickEvents.END_WORLD_TICK.register(world -> {
            for (var player : world.getPlayers()) {
                if (player.isSpectator() || player.hasVehicle() || player.getAbilities().flying || !player.isAlive()) {
                    feet.remove(player);
                    continue;
                }
                var pos = player.getBlockPos().down();
                var prior = feet.put(player, new Footing(pos, player.isOnGround(), player.isSneaking()));
                if (prior == null || !prior.pos.equals(pos) || !prior.grounded) continue;
                if (!(world.getBlockState(pos).getBlock() instanceof Elevator source)) continue;
                double rise = player.getY() - pos.getY() - 1;
                if (player.isOnGround() && player.isSneaking() && !prior.sneaking) {
                    move(world, player, pos, source, -1);
                } else if (!player.isOnGround() && rise > 0.2 && !player.isSneaking()) {
                    move(world, player, pos, source, 1);
                }
            }
        });
    }

    private static void move(ServerWorld world, ServerPlayerEntity player, BlockPos at, Elevator source, int direction) {
        int floor = OpenBlocksRules.destination(at.getY(), direction, y -> {
            var candidate = at.withY(y);
            return world.getBlockState(candidate).getBlock() instanceof Elevator other && source.dye == other.dye
                && world.isSpaceEmpty(player, player.getDimensions(net.minecraft.entity.EntityPose.STANDING)
                    .getBoxAt(player.getX(), y + 1, player.getZ()));
        });
        if (floor == at.getY()) return;
        var target = (Elevator) world.getBlockState(at.withY(floor)).getBlock();
        float yaw = target.turn == -1 ? player.getYaw() : target.turn * 90f - 180f;
        player.networkHandler.requestTeleport(player.getX(), floor + 1, player.getZ(), yaw, player.getPitch());
        player.fallDistance = 0;
        player.setVelocity(0, 0, 0);
        player.velocityModified = true;
    }

    /** The source amount is exact. Only the client model is quantized to bucket heights. */
    static final class Tank extends Block implements BlockEntityProvider {
        static final IntProperty LEVEL = IntProperty.of("level", 0, 16);

        Tank(Settings settings) { super(settings.nonOpaque()); }

        void register() {
            Contents.type = Registry.register(Registries.BLOCK_ENTITY_TYPE, new Identifier("forge_unification:open_tank"),
                FabricBlockEntityTypeBuilder.create(Contents::new, this).build());
        }

        @Override protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(LEVEL);
        }

        @Override public BlockEntity createBlockEntity(BlockPos pos, BlockState state) { return new Contents(pos, state); }

        @Override public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player,
                                            Hand hand, BlockHitResult hit) {
            if (!world.isClient && world.getBlockEntity(pos) instanceof Contents contents) {
                player.sendMessage(Text.literal("Liquid XP " + contents.amount + " / 16,000 mB"), true);
            }
            return ActionResult.success(world.isClient);
        }
    }

    static final class Contents extends BlockEntity {
        private static BlockEntityType<Contents> type;
        private int amount;
        private boolean initialized;

        Contents(BlockPos pos, BlockState state) { super(type, pos, state); }

        void restore(int volume) {
            if (initialized || world == null) return;
            int level = OpenBlocksRules.level(volume);
            amount = volume;
            initialized = true;
            world.setBlockState(pos, getCachedState().with(Tank.LEVEL, level), Block.NOTIFY_LISTENERS | Block.FORCE_STATE);
            markDirty();
        }

        @Override public void writeNbt(NbtCompound tag) {
            super.writeNbt(tag);
            if (initialized) {
                tag.putString("Medium", amount > 0 ? "xpjuice" : "");
                tag.putInt("Volume", amount);
            }
        }

        @Override public void readNbt(NbtCompound tag) {
            super.readNbt(tag);
            if (!tag.contains("Volume")) return;
            amount = tag.getInt("Volume");
            OpenBlocksRules.level(amount);
            initialized = true;
        }
    }
}
