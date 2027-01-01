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
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.HorizontalFacingBlock;
import net.minecraft.block.SlabBlock;
import net.minecraft.block.StairsBlock;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemGroup;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.state.StateManager;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.Direction;

public final class ForgeUtilitiesMod implements ModInitializer {
    private static final class MachineFacingBlock extends HorizontalFacingBlock {
        static final MapCodec<MachineFacingBlock> CODEC = Codec.BOOL.fieldOf("luminous")
            .xmap(l -> new MachineFacingBlock(l, false), b -> b.getDefaultState().getLuminance() > 0);

        MachineFacingBlock(boolean luminous, boolean wood) {
            super(AbstractBlock.Settings.copy(wood ? Blocks.OAK_PLANKS : Blocks.IRON_BLOCK)
                .luminance(state -> luminous ? 12 : 0));
            setDefaultState(getDefaultState().with(FACING, Direction.NORTH));
        }

        @Override
        protected MapCodec<? extends HorizontalFacingBlock> getCodec() {
            return CODEC;
        }

        @Override
        protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }

        @Override
        public BlockState getPlacementState(ItemPlacementContext ctx) {
            return getDefaultState().with(FACING, ctx.getHorizontalPlayerFacing().getOpposite());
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
                    AbstractBlock.Settings settings = AbstractBlock.Settings.copy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                        .luminance(state -> b.luminous ? 12 : 0);
                    Block block = CyclicMachines.create(b.id);
                    if (block != null) {
                        // A working machine, registered below like any other block.
                    } else if ("slab".equals(b.kind)) {
                        block = new SlabBlock(settings);
                    } else if ("stairs".equals(b.kind)) {
                        Block base = registeredBlocks.getOrDefault(b.baseBlock, Blocks.DEEPSLATE_BRICKS);
                        block = new StairsBlock(base.getDefaultState(), settings);
                    } else if ("facing".equals(b.kind)) {
                        block = new MachineFacingBlock(b.luminous, wood);
                    } else {
                        block = new Block(settings);
                    }
                    Identifier id = new Identifier("forge_utilities", b.id);
                    Registry.register(Registries.BLOCK, id, block);
                    registeredBlocks.put(b.id, block);
                    Item blockItem = Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                    creativeEntries.add(blockItem);
                }
            }
            if (spec.items != null) {
                for (String itemName : spec.items) {
                    Identifier id = new Identifier("forge_utilities", itemName);
                    Item cyclic = CyclicItems.create(itemName);
                    Item item = Registry.register(Registries.ITEM, id, cyclic != null ? cyclic : switch (itemName) {
                        case "jetpack" -> new Jetpack();
                        case "teleportation_wand" -> new TeleportationWand();
                        default -> new Item(new Item.Settings());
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
            dispatcher.register(net.minecraft.server.command.CommandManager.literal("hover")
                .executes(context -> Jetpack.toggleHover(context.getSource().getPlayerOrThrow()))));
        net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents.DISCONNECT.register(
            (handler, server) -> Jetpack.clearGauge(handler.player));
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server -> {
            for (var player : server.getPlayerManager().getPlayerList()) Jetpack.tick(player);
        });
        Item icon = Registries.ITEM.getOrEmpty(new Identifier("forge_utilities", "angel_block")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        ItemGroup group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .displayName(Text.translatable("itemGroup.forge_utilities.main"))
            .entries((ctx, entries) -> creativeEntries.forEach(entries::add))
            .build();
        Registry.register(Registries.ITEM_GROUP, new Identifier("forge_utilities", "main"), group);
    }
}
