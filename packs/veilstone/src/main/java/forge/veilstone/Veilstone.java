package forge.veilstone;

import com.google.gson.Gson;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.block.*;
import net.minecraft.item.*;
import net.minecraft.registry.*;
import net.minecraft.state.StateManager;
import net.minecraft.util.*;
import net.minecraft.util.math.Direction;

public final class Veilstone implements ModInitializer {
    private static final class Relief extends FacingBlock {
        Relief(boolean luminous) {
            super(AbstractBlock.Settings.copy(Blocks.STONE_BRICKS)
                .nonOpaque().luminance(state -> luminous ? 11 : 0));
            setDefaultState(getDefaultState().with(FACING, Direction.NORTH));
        }

        @Override
        protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
            builder.add(FACING);
        }

        @Override
        public BlockState getPlacementState(ItemPlacementContext context) {
            return getDefaultState().with(FACING, context.getPlayerLookDirection().getOpposite());
        }

        @Override
        public BlockState rotate(BlockState state, BlockRotation rotation) {
            return state.with(FACING, rotation.rotate(state.get(FACING)));
        }

        @Override
        public BlockState mirror(BlockState state, BlockMirror mirror) {
            return rotate(state, mirror.getRotation(state.get(FACING)));
        }

        @Override
        protected com.mojang.serialization.MapCodec<Relief> getCodec() {
            return CODEC;
        }
        static final com.mojang.serialization.MapCodec<Relief> CODEC =
            com.mojang.serialization.Codec.BOOL.fieldOf("luminous")
                .xmap(Relief::new, block -> block.getDefaultState().getLuminance() > 0);
    }

    @Override
    public void onInitialize() {
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/veilstone.json"))) {
            for (String name : new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), String[].class)) {
                var id = new Identifier("veilstone", name);
                var block = Registry.register(Registries.BLOCK, id, new Relief(name.equals("beacon")));
                var item = Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                ItemGroupEvents.modifyEntriesEvent(ItemGroups.BUILDING_BLOCKS).register(entries -> entries.add(item));
            }
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
