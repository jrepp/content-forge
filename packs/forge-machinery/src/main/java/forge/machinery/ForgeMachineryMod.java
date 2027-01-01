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
import net.minecraft.world.World;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

public final class ForgeMachineryMod implements ModInitializer {
    private static final class MachineFacingBlock extends HorizontalFacingBlock {
        static final MapCodec<MachineFacingBlock> CODEC = Codec.BOOL.fieldOf("luminous")
            .xmap(l -> new MachineFacingBlock(l, false), b -> b.getDefaultState().getLuminance() > 0);

        MachineFacingBlock(boolean luminous, boolean wood) {
            super(AbstractBlock.Settings.copy(wood ? Blocks.OAK_PLANKS : Blocks.IRON_BLOCK)
                .luminance(state -> luminous ? 12 : 0));
            setDefaultState(getDefaultState().with(FACING, Direction.NORTH));
        }

        @Override
        public net.minecraft.util.ActionResult onUse(BlockState state, net.minecraft.world.World world,
                net.minecraft.util.math.BlockPos pos, net.minecraft.entity.player.PlayerEntity player,
                net.minecraft.util.Hand hand, net.minecraft.util.hit.BlockHitResult hit) {
            if (!state.isOf(TankEntity.smelter)) return net.minecraft.util.ActionResult.PASS;
            if (!world.isClient) TankEntity.melt(world, pos, state.get(FACING), player, hand);
            return net.minecraft.util.ActionResult.success(world.isClient);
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
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/forge_machinery-registry.json"))) {
            RegistrySpec spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), RegistrySpec.class);
            if (spec.blocks != null) {
                for (RegistrySpec.BlockSpec b : spec.blocks) {
                    boolean wood = "wood".equals(b.material);
                    AbstractBlock.Settings settings = AbstractBlock.Settings.copy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                        .luminance(state -> b.luminous ? 12 : 0);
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
                        block = new StairsBlock(base.getDefaultState(), settings);
                    } else if ("facing".equals(b.kind)) {
                        block = new MachineFacingBlock(b.luminous, wood);
                    } else {
                        block = new Block(settings);
                    }
                    Identifier id = new Identifier("forge_machinery", b.id);
                    Registry.register(Registries.BLOCK, id, block);
                    registeredBlocks.put(b.id, block);
                    Item blockItem = Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                    creativeEntries.add(blockItem);
                }
            }
            if (spec.items != null) {
                for (String itemName : spec.items) {
                    Identifier id = new Identifier("forge_machinery", itemName);
                    Item item = Registry.register(Registries.ITEM, id, new Item(new Item.Settings()));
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
        BiPredicate<World, BlockPos> grid = ProcessingEntity::drawPower;
        FabricLoader.getInstance().getObjectShare().put("forge_machinery:draw_power", grid);

        Item icon = Registries.ITEM.getOrEmpty(new Identifier("forge_machinery", "alloy_smelter")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        ItemGroup group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .displayName(Text.translatable("itemGroup.forge_machinery.main"))
            .entries((ctx, entries) -> creativeEntries.forEach(entries::add))
            .build();
        Registry.register(Registries.ITEM_GROUP, new Identifier("forge_machinery", "main"), group);
    }
}
