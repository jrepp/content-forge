// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.machinery;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.BiPredicate;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.FabricItemGroup;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.SlabBlock;
import net.minecraft.world.level.block.StairBlock;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;

public final class ForgeMachineryMod implements ModInitializer {
    private static final class MachineFacingBlock extends HorizontalDirectionalBlock {
        static final MapCodec<MachineFacingBlock> CODEC = Codec.BOOL.fieldOf("luminous")
            .xmap(l -> new MachineFacingBlock(l, false), b -> b.defaultBlockState().getLightEmission() > 0);

        MachineFacingBlock(boolean luminous, boolean wood) {
            super(BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.IRON_BLOCK)
                .lightLevel(state -> luminous ? 12 : 0));
            registerDefaultState(defaultBlockState().setValue(FACING, Direction.NORTH));
        }

        @Override
        public net.minecraft.world.InteractionResult use(BlockState state, net.minecraft.world.level.Level world,
                net.minecraft.core.BlockPos pos, net.minecraft.world.entity.player.Player player,
                net.minecraft.world.InteractionHand hand, net.minecraft.world.phys.BlockHitResult hit) {
            if (!state.is(TankEntity.smelter)) return net.minecraft.world.InteractionResult.PASS;
            if (!world.isClientSide) TankEntity.melt(world, pos, state.getValue(FACING), player, hand);
            return net.minecraft.world.InteractionResult.sidedSuccess(world.isClientSide);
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
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/forge_machinery-registry.json"))) {
            RegistrySpec spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), RegistrySpec.class);
            if (spec.blocks != null) {
                for (RegistrySpec.BlockSpec b : spec.blocks) {
                    boolean wood = "wood".equals(b.material);
                    BlockBehaviour.Properties settings = BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                        .lightLevel(state -> b.luminous ? 12 : 0);
                    Block block;
                    if ("crusher".equals(b.id) || "flux_cell".equals(b.id)) {
                        block = new ProcessingBlock("flux_cell".equals(b.id));
                    } else if ("liquid_tank".equals(b.id) || "gas_tank".equals(b.id)) {
                        block = new TankBlock("gas_tank".equals(b.id));
                    } else if ("copper_flux_cable".equals(b.id)) {
                        block = new ConduitBlock(settings, ConduitBlock.Medium.POWER);
                    } else if ("mechanical_pipe".equals(b.id)) {
                        block = new ConduitBlock(settings, ConduitBlock.Medium.LIQUID);
                    } else if ("pressurized_tube".equals(b.id)) {
                        block = new ConduitBlock(settings, ConduitBlock.Medium.GAS);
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
                    ResourceLocation id = new ResourceLocation("forge_machinery", b.id);
                    Registry.register(BuiltInRegistries.BLOCK, id, block);
                    registeredBlocks.put(b.id, block);
                    Item blockItem = Registry.register(BuiltInRegistries.ITEM, id, new BlockItem(block, new Item.Properties()));
                    creativeEntries.add(blockItem);
                }
            }
            if (spec.items != null) {
                for (String itemName : spec.items) {
                    ResourceLocation id = new ResourceLocation("forge_machinery", itemName);
                    Item item = Registry.register(BuiltInRegistries.ITEM, id, new Item(new Item.Properties()));
                    creativeEntries.add(item);
                }
            }
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize forge_machinery registry", e);
        }

        TankEntity.register(registeredBlocks);
        ProcessingEntity.register(registeredBlocks.get("crusher"), registeredBlocks.get("flux_cell"),
            registeredBlocks.get("copper_flux_cable"));
        // Other modules may draw a charge from the grid without depending on this one.
        BiPredicate<Level, BlockPos> grid = ProcessingEntity::drawPower;
        FabricLoader.getInstance().getObjectShare().put("forge_machinery:draw_power", grid);

        Item icon = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_machinery", "alloy_smelter")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        CreativeModeTab group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .title(Component.translatable("itemGroup.forge_machinery.main"))
            .displayItems((ctx, entries) -> creativeEntries.forEach(entries::accept))
            .build();
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_machinery", "main"), group);
    }
}
