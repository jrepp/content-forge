// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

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
import net.fabricmc.api.ModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraftforge.event.RegistryEvent;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import static net.minecraftforge.common.MinecraftForge.EVENT_BUS;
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
import net.minecraft.registry.RegistryKeys;
import net.neoforged.neoforge.registries.RegisterEvent;
import net.neoforged.bus.api.IEventBus;
import net.minecraft.state.StateManager;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.Direction;

public final class ForgeUnificationMod implements ModInitializer {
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

    private final Map<String, Block> registeredBlocks = new LinkedHashMap<>();
    private final List<Item> creativeEntries = new ArrayList<>();
    private RegistrySpec spec;

    @SubscribeEvent
    public void registerBlocks(RegistryEvent.Register<Block> event) {
        if (spec.blocks == null) return;
        for (RegistrySpec.BlockSpec b : spec.blocks) {
            boolean wood = "wood".equals(b.material);
            AbstractBlock.Settings settings = AbstractBlock.Settings.copy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                .luminance(state -> b.luminous ? 12 : 0);
            Block block;
            if ("slab".equals(b.kind)) {
                block = new SlabBlock(settings);
            } else if ("stairs".equals(b.kind)) {
                Block base = registeredBlocks.getOrDefault(b.baseBlock, Blocks.DEEPSLATE_BRICKS);
                block = new StairsBlock(base.getDefaultState(), settings);
            } else if ("facing".equals(b.kind)) {
                block = new MachineFacingBlock(b.luminous, wood);
            } else {
                block = new Block(settings);
            }
            Identifier id = new Identifier("forge_unification", b.id);
            Registry.register(event.getRegistry(), id, block);
            registeredBlocks.put(b.id, block);
        }
    }

    private void registerItems(RegisterEvent event) {
        event.register(RegistryKeys.ITEM, helper -> {
            for (var entry : registeredBlocks.entrySet()) {
                var id = new Identifier("forge_unification", entry.getKey());
                var item = new BlockItem(entry.getValue(), new Item.Settings());
                helper.register(id, item);
                creativeEntries.add(item);
            }
            if (spec.items == null) return;
            for (String name : spec.items) {
                var item = new Item(new Item.Settings());
                helper.register(new Identifier("forge_unification", name), item);
                creativeEntries.add(item);
            }
        });
    }

    @Override
    public void onInitialize() {
        // Fabric stops BEFORE dispatch at the first veto. Check claims before either port bus.
        RecoveryBlocks.configure();
        FabricPortEvents.configure();
        PortLabProbe.configure();
        RuntimeRegistryExport.configure();
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/forge_unification-registry.json"))) {
            spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), RegistrySpec.class);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize forge_unification registry", e);
        }
        EVENT_BUS.register(this);
        try {
            for (var port : FabricLoader.getInstance().getEntrypoints("content-forge:ports", PortInitializer.class))
                port.subscribe(EVENT_BUS);
            var modBuses = new ArrayList<IEventBus>();
            NeoPortInitializer own = bus -> bus.addListener(RegisterEvent.class, this::registerItems);
            modBuses.add(own.initializeBus());
            for (var port : FabricLoader.getInstance().getEntrypoints("content-forge:neoports", NeoPortInitializer.class))
                modBuses.add(port.initializeBus());
            EVENT_BUS.post(new RegistryEvent.Register<>(Block.class, Registries.BLOCK));
            for (var bus : modBuses) bus.post(new RegisterEvent(Registries.BLOCK));
            EVENT_BUS.post(new RegistryEvent.Register<>(Item.class, Registries.ITEM));
            for (var bus : modBuses) bus.post(new RegisterEvent(Registries.ITEM));
        } finally {
            EVENT_BUS.unregister(this);
        }

        Item icon = Registries.ITEM.getOrEmpty(new Identifier("forge_unification", "guild_stone_bricks")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        ItemGroup group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .displayName(Text.translatable("itemGroup.forge_unification.main"))
            .entries((ctx, entries) -> creativeEntries.forEach(entries::add))
            .build();
        Registry.register(Registries.ITEM_GROUP, new Identifier("forge_unification", "main"), group);
    }
}
