// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.smeltery;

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
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.BlockItem;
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
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.StateDefinition;

/** Loader-independent registration. Vanilla Minecraft APIs only. */
public final class SmelteryInit {
    static class MachineFacingBlock extends HorizontalDirectionalBlock {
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

    /** Subclass so the protected vanilla constructor is reachable on every loader. */
    public static final class Stairs extends StairBlock {
        public Stairs(BlockState base, BlockBehaviour.Properties settings) { super(base, settings); }
    }

    /** The parsed pack roster, shared by both loaders' registration paths. */
    public record Spec(List<BlockSpec> blocks, List<String> items) {}

    public record BlockSpec(String id, String kind, String baseBlock, boolean luminous, String material) {}

    public static Spec readSpec() {
        try (var stream = Objects.requireNonNull(SmelteryInit.class.getResourceAsStream("/forge_smeltery-registry.json"))) {
            Spec spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), Spec.class);
            return spec;
        } catch (Exception e) {
            throw new IllegalStateException("Failed to read forge_smeltery registry", e);
        }
    }

    /** Blocks referencing their base (stairs) resolve through {@code lookup}, which each loader supplies. */
    public static Block createBlock(BlockSpec b, java.util.function.Function<ResourceLocation, Block> lookup, java.util.function.BiConsumer<String, Block> noted) {
        boolean wood = "wood".equals(b.material);
        BlockBehaviour.Properties settings = BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
            .lightLevel(state -> b.luminous ? 12 : 0);
        if ("smeltery_controller".equals(b.id)) return new Foundry.Controller();
        if ("seared_fuel_tank".equals(b.id)) return new Foundry.FuelTank(settings);
        if ("seared_faucet".equals(b.id)) return new Foundry.Faucet();
        if ("slab".equals(b.kind)) return new SlabBlock(settings);
        if ("stairs".equals(b.kind)) {
            Block base = lookup.apply(new ResourceLocation("forge_smeltery", b.baseBlock));
            return new Stairs(base.defaultBlockState(), settings);
        }
        if ("facing".equals(b.kind)) return new MachineFacingBlock(b.luminous, wood);
        Block block = new Block(settings);
        noted.accept(b.id, block);
        return block;
    }

    public static Item createItem(String id) { return new Item(new Item.Properties()); }

    public static BlockItem createBlockItem(Block block) { return new BlockItem(block, new Item.Properties()); }

    public static CreativeModeTab createTab(java.util.function.Function<ResourceLocation, Item> lookup) {
        Item icon = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_smeltery", "casting_basin")).orElse(Items.IRON_INGOT);
        return CreativeModeTab.builder(CreativeModeTab.Row.TOP, 0)
            .icon(() -> new ItemStack(icon))
            .title(Component.translatable("itemGroup.forge_smeltery.main"))
            .displayItems((ctx, entries) -> {
                // Populated by each loader's registration glue in roster order.
                for (Item item : TAB_ITEMS) entries.accept(item);
            })
            .build();
    }

    /** Roster-order items for the creative tab; each loader fills this before the tab is built. */
    public static final List<Item> TAB_ITEMS = new ArrayList<>();

    private SmelteryInit() {}
}
