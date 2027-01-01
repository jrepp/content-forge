// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import com.google.gson.Gson;
import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import forge.unification.quests.Quests;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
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
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraftforge.event.RegistryEvent;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import static net.minecraftforge.common.MinecraftForge.EVENT_BUS;
import net.fabricmc.fabric.api.itemgroup.v1.FabricItemGroup;
import net.neoforged.neoforge.registries.RegisterEvent;
import net.neoforged.bus.api.IEventBus;

public final class ForgeUnificationMod implements ModInitializer {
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

    private final Map<String, Block> registeredBlocks = new LinkedHashMap<>();
    private final List<Item> creativeEntries = new ArrayList<>();
    private RegistrySpec spec;

    @SubscribeEvent
    public void registerBlocks(RegistryEvent.Register<Block> event) {
        if (spec.blocks == null) return;
        for (RegistrySpec.BlockSpec b : spec.blocks) {
            boolean wood = "wood".equals(b.material);
            BlockBehaviour.Properties settings = BlockBehaviour.Properties.ofFullCopy(wood ? Blocks.OAK_PLANKS : Blocks.DEEPSLATE_BRICKS)
                .lightLevel(state -> b.luminous ? 12 : 0);
            Block block;
            if ("slab".equals(b.kind)) {
                block = new SlabBlock(settings);
            } else if ("stairs".equals(b.kind)) {
                Block base = registeredBlocks.getOrDefault(b.baseBlock, Blocks.DEEPSLATE_BRICKS);
                block = new StairBlock(base.defaultBlockState(), settings);
            } else if ("facing".equals(b.kind)) {
                block = new MachineFacingBlock(b.luminous, wood);
            } else {
                block = new Block(settings);
            }
            ResourceLocation id = new ResourceLocation("forge_unification", b.id);
            Registry.register(event.getRegistry(), id, block);
            registeredBlocks.put(b.id, block);
        }
    }

    private void registerItems(RegisterEvent event) {
        event.register(Registries.ITEM, helper -> {
            for (var entry : registeredBlocks.entrySet()) {
                var id = new ResourceLocation("forge_unification", entry.getKey());
                var item = new BlockItem(entry.getValue(), new Item.Properties());
                helper.register(id, item);
                creativeEntries.add(item);
            }
            if (spec.items == null) return;
            for (String name : spec.items) {
                var item = new Item(new Item.Properties());
                helper.register(new ResourceLocation("forge_unification", name), item);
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
        Quests.configure();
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
            EVENT_BUS.post(new RegistryEvent.Register<>(Block.class, BuiltInRegistries.BLOCK));
            for (var bus : modBuses) bus.post(new RegisterEvent(BuiltInRegistries.BLOCK));
            EVENT_BUS.post(new RegistryEvent.Register<>(Item.class, BuiltInRegistries.ITEM));
            for (var bus : modBuses) bus.post(new RegisterEvent(BuiltInRegistries.ITEM));
        } finally {
            EVENT_BUS.unregister(this);
        }

        Item icon = BuiltInRegistries.ITEM.getOptional(new ResourceLocation("forge_unification", "guild_stone_bricks")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        CreativeModeTab group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .title(Component.translatable("itemGroup.forge_unification.main"))
            .displayItems((ctx, entries) -> creativeEntries.forEach(entries::accept))
            .build();
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, new ResourceLocation("forge_unification", "main"), group);
    }
}
