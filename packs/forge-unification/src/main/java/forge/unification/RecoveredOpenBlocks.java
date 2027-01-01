// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.JsonObject;
import java.util.WeakHashMap;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.phys.BlockHitResult;

final class RecoveredOpenBlocks {
    static final class Elevator extends Block {
        final int dye, turn;

        Elevator(Properties settings, JsonObject spec) {
            super(settings);
            dye = spec.get("dye").getAsInt();
            turn = spec.has("turn") ? spec.get("turn").getAsInt() : -1;
            if (dye < 0 || dye > 15 || turn < -1 || turn > 3) throw new IllegalArgumentException("Invalid elevator");
        }
    }

    private record Footing(BlockPos pos, boolean grounded, boolean sneaking) {}

    // Use the vanilla motion stream. No legacy OpenMods packets are sent to Minosoft.
    static void registerElevators() {
        var feet = new WeakHashMap<ServerPlayer, Footing>();
        ServerTickEvents.END_WORLD_TICK.register(world -> {
            for (var player : world.players()) {
                if (player.isSpectator() || player.isPassenger() || player.getAbilities().flying || !player.isAlive()) {
                    feet.remove(player);
                    continue;
                }
                var pos = player.blockPosition().below();
                var prior = feet.put(player, new Footing(pos, player.onGround(), player.isShiftKeyDown()));
                if (prior == null || !prior.pos.equals(pos) || !prior.grounded) continue;
                if (!(world.getBlockState(pos).getBlock() instanceof Elevator source)) continue;
                double rise = player.getY() - pos.getY() - 1;
                if (player.onGround() && player.isShiftKeyDown() && !prior.sneaking) {
                    move(world, player, pos, source, -1);
                } else if (!player.onGround() && rise > 0.2 && !player.isShiftKeyDown()) {
                    move(world, player, pos, source, 1);
                }
            }
        });
    }

    private static void move(ServerLevel world, ServerPlayer player, BlockPos at, Elevator source, int direction) {
        int floor = OpenBlocksRules.destination(at.getY(), direction, y -> {
            var candidate = at.atY(y);
            return world.getBlockState(candidate).getBlock() instanceof Elevator other && source.dye == other.dye
                && world.noCollision(player, player.getDimensions(net.minecraft.world.entity.Pose.STANDING)
                    .makeBoundingBox(player.getX(), y + 1, player.getZ()));
        });
        if (floor == at.getY()) return;
        var target = (Elevator) world.getBlockState(at.atY(floor)).getBlock();
        float yaw = target.turn == -1 ? player.getYRot() : target.turn * 90f - 180f;
        player.connection.teleport(player.getX(), floor + 1, player.getZ(), yaw, player.getXRot());
        player.fallDistance = 0;
        player.setDeltaMovement(0, 0, 0);
        player.hurtMarked = true;
    }

    /** The source amount is exact. Only the client model is quantized to bucket heights. */
    static final class Tank extends Block implements EntityBlock {
        static final IntegerProperty LEVEL = IntegerProperty.create("level", 0, 16);

        Tank(Properties settings) { super(settings.noOcclusion()); }

        void register() {
            Contents.type = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, new ResourceLocation("forge_unification:open_tank"),
                FabricBlockEntityTypeBuilder.create(Contents::new, this).build());
        }

        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(LEVEL);
        }

        @Override public BlockEntity newBlockEntity(BlockPos pos, BlockState state) { return new Contents(pos, state); }

        @Override public InteractionResult use(BlockState state, Level world, BlockPos pos, Player player,
                                            InteractionHand hand, BlockHitResult hit) {
            if (!world.isClientSide && world.getBlockEntity(pos) instanceof Contents contents) {
                player.displayClientMessage(Component.literal("Liquid XP " + contents.amount + " / 16,000 mB"), true);
            }
            return InteractionResult.sidedSuccess(world.isClientSide);
        }
    }

    static final class Contents extends BlockEntity {
        private static BlockEntityType<Contents> type;
        private int amount;
        private boolean initialized;

        Contents(BlockPos pos, BlockState state) { super(type, pos, state); }

        void restore(int volume) {
            if (initialized || level == null) return;
            int filled = OpenBlocksRules.level(volume);
            amount = volume;
            initialized = true;
            level.setBlock(worldPosition, getBlockState().setValue(Tank.LEVEL, filled), Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE);
            setChanged();
        }

        @Override public void saveAdditional(CompoundTag tag) {
            super.saveAdditional(tag);
            if (initialized) {
                tag.putString("Medium", amount > 0 ? "xpjuice" : "");
                tag.putInt("Volume", amount);
            }
        }

        @Override public void load(CompoundTag tag) {
            super.load(tag);
            if (!tag.contains("Volume")) return;
            amount = tag.getInt("Volume");
            OpenBlocksRules.level(amount);
            initialized = true;
        }
    }
}
