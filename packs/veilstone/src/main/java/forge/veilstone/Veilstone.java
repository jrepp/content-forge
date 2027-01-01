package forge.veilstone;

import com.google.gson.Gson;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.core.Direction;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.DirectionalBlock;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;

public final class Veilstone implements ModInitializer {
    private static final class Relief extends DirectionalBlock {
        Relief(boolean luminous) {
            super(BlockBehaviour.Properties.ofFullCopy(Blocks.STONE_BRICKS)
                .noOcclusion().lightLevel(state -> luminous ? 11 : 0));
            registerDefaultState(defaultBlockState().setValue(FACING, Direction.NORTH));
        }

        @Override
        protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }

        @Override
        public BlockState getStateForPlacement(BlockPlaceContext context) {
            return defaultBlockState().setValue(FACING, context.getNearestLookingDirection().getOpposite());
        }

        @Override
        public BlockState rotate(BlockState state, Rotation rotation) {
            return state.setValue(FACING, rotation.rotate(state.getValue(FACING)));
        }

        @Override
        public BlockState mirror(BlockState state, Mirror mirror) {
            return rotate(state, mirror.getRotation(state.getValue(FACING)));
        }

        @Override
        protected com.mojang.serialization.MapCodec<Relief> codec() {
            return CODEC;
        }
        static final com.mojang.serialization.MapCodec<Relief> CODEC =
            com.mojang.serialization.Codec.BOOL.fieldOf("luminous")
                .xmap(Relief::new, block -> block.defaultBlockState().getLightEmission() > 0);
    }

    @Override
    public void onInitialize() {
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/veilstone.json"))) {
            for (String name : new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), String[].class)) {
                var id = new ResourceLocation("veilstone", name);
                var block = Registry.register(BuiltInRegistries.BLOCK, id, new Relief(name.equals("beacon")));
                var item = Registry.register(BuiltInRegistries.ITEM, id, new BlockItem(block, new Item.Properties()));
                ItemGroupEvents.modifyEntriesEvent(CreativeModeTabs.BUILDING_BLOCKS).register(entries -> entries.accept(item));
            }
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
