// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.utilities;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import forge.utilities.cyclic.CyclicItems;
import forge.utilities.cyclic.CyclicMachines;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.FabricItemGroup;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.SlabBlock;
import net.minecraft.world.level.block.StairBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;

public final class ForgeUtilitiesMod implements ModInitializer {
    private static final class MachineFacingBlock extends HorizontalDirectionalBlock {
        static final MapCodec<MachineFacingBlock> CODEC = Codec.BOOL.fieldOf("luminous")
            .xmap(l -> new MachineFacingBlock(l, false), b -> b.defaultBlockState().getLightEmission() > 0);

        MachineFacingBlock(boolean luminous, boolean wood) {
            super(BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.IRON_BLOCK)
                .lightLevel(state -> luminous ? 12 : 0));
            registerDefaultState(defaultBlockState().setValue(FACING, Direction.NORTH));
        }

        @Override
        protected MapCodec<? extends HorizontalDirectionalBlock> codec() {
            return CODEC;
        }

        @Override
        protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }

        @Override
        public BlockState getStateForPlacement(BlockPlaceContext ctx) {
            return defaultBlockState().setValue(FACING, ctx.getHorizontalDirection().getOpposite());
        }
    }

    private static final class RegistrySpec {
        static final class BlockSpec {
            String id;
            String kind;
            String baseBlock;
            boolean luminous;
            String material;
        }
        List<BlockSpec> blocks;
        List<String> items;
    }

    @Override
    public void onInitialize() {
        final Map<String, Block> registeredBlocks = new LinkedHashMap<>();
        final List<Item> creativeEntries = new ArrayList<>();
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/forge_utilities-registry.json"))) {
            RegistrySpec spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), RegistrySpec.class);
            if (spec.blocks != null) {
                for (RegistrySpec.BlockSpec b : spec.blocks) {
                    boolean wood = "wood".equals(b.material);
                    BlockBehaviour.Properties settings = BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                        .lightLevel(state -> b.luminous ? 12 : 0);
                    Block block = CyclicMachines.create(b.id);
                    if (block != null) {
                        // A working machine, registered below like any other block.
                    } else if ("slab".equals(b.kind)) {
                        block = new SlabBlock(settings);
                    } else if ("stairs".equals(b.kind)) {
                        Block base = registeredBlocks.getOrDefault(b.baseBlock, Blocks.DEEPSLATE_BRICKS);
                        block = new StairBlock(base.defaultBlockState(), settings);
                    } else if ("facing".equals(b.kind)) {
                        block = new MachineFacingBlock(b.luminous, wood);
                    } else {
                        block = new Block(settings);
                    }
                    ResourceLocation id = new ResourceLocation("forge_utilities", b.id);
                    Registry.register(BuiltInRegistries.BLOCK, id, block);
                    registeredBlocks.put(b.id, block);
                    Item blockItem = Registry.register(BuiltInRegistries.ITEM, id, CyclicMachines.item(block, new Item.Properties()));
                    creativeEntries.add(blockItem);
                }
            }
            if (spec.items != null) {
                for (String itemName : spec.items) {
                    ResourceLocation id = new ResourceLocation("forge_utilities", itemName);
                    Item cyclic = CyclicItems.create(itemName);
                    Item item = Registry.register(BuiltInRegistries.ITEM, id, cyclic != null ? cyclic : switch (itemName) {
                        case "jetpack" -> new Jetpack();
                        case "teleportation_wand" -> new TeleportationWand();
                        default -> new Item(new Item.Properties());
                    });
                    creativeEntries.add(item);
                }
            }
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize forge_utilities registry", e);
        }

        CyclicMachines.register();
        CyclicItems.register();
        net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) ->
            dispatcher.register(net.minecraft.commands.Commands.literal("hover")
                .executes(context -> Jetpack.toggleHover(context.getSource().getPlayerOrException()))));
        net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents.DISCONNECT.register(
            (handler, server) -> Jetpack.clearGauge(handler.player));
        net.fabricmc.fabric.api.entity.event.v1.ServerPlayerEvents.AFTER_RESPAWN.register(
            (oldPlayer, newPlayer, alive) -> Jetpack.clearGauge(oldPlayer));
        net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking.registerGlobalReceiver(Jetpack.HOVER_CHANNEL,
            (server, player, handler, buf, responseSender) -> {
                if (buf.isReadable()) return;
                server.execute(() -> {
                    if (!handler.player.hasDisconnected()) Jetpack.requestHover(handler.player, server.getTickCount());
                });
            });
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server -> {
            for (var player : server.getPlayerList().getPlayers()) Jetpack.tick(player);
        });
        Item icon = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_utilities", "angel_block")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        CreativeModeTab group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .title(Component.translatable("itemGroup.forge_utilities.main"))
            .displayItems((ctx, entries) -> creativeEntries.forEach(entries::accept))
            .build();
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_utilities", "main"), group);
    }
}
