// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Machine rules adapted from Cyclic by Samson Bassett (Lothrazar), MIT. See META-INF/LICENSE-cyclic.txt.
package forge.utilities.cyclic;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.BiFunction;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.fabricmc.fabric.api.transfer.v1.fluid.FluidStorage;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;

/** The working blocks ported from Cyclic. Its machines share one block entity type, chosen by block. */
public final class CyclicMachines {
    interface Factory extends BiFunction<BlockPos, BlockState, Machine> {}
    private static final Map<String, Block> BLOCKS = new LinkedHashMap<>();

    /** Returns null for every block of the module that is not one of these. */
    public static Block create(String id) {
        Block block = switch (id) {
            case "fan" -> new MachineBlock.Lit(Fan::new);
            case "harvester" -> new MachineBlock.Level(Harvester::new);
            case "auto_crafter" -> new MachineBlock(AutoCrafter::new);
            case "fluid_storage_tank" -> new MachineBlock.Glass(FluidTank::new);
            case "trash_void" -> new MachineBlock(TrashVoid::new);
            case "ender_bookshelf" -> new MachineBlock.Level(Bookshelf::new);
            case "ender_library" -> new MachineBlock(Library::new);
            case "powered_diamond_anvil" -> new MachineBlock.Level(RepairAnvil::new);
            case "melter" -> new MachineBlock(Melter::new);
            case "imbue_station" -> new MachineBlock(ImbueStation::new);
            case "hydrator" -> new MachineBlock(Hydrator::new);
            case "stone_workbench" -> new MachineBlock(Workbench::new);
            case "block_placer" -> new MachineBlock.Omni(BlockPlacer::new);
            case "dice" -> new MachineBlock.Omni(Dice::new);
            case "plate_vector" -> new VectorPlate.Plate();
            default -> Plates.create(id);
        };
        if (block == null) block = SimpleBlocks.create(id);
        if (block != null) BLOCKS.put(id, block);
        return block;
    }

    public static void register() {
        Machine.TYPE = Registry.register(Registries.BLOCK_ENTITY_TYPE, new Identifier("forge_utilities:cyclic_machine"),
            FabricBlockEntityTypeBuilder.<Machine>create(
                (pos, state) -> ((MachineBlock) state.getBlock()).factory.apply(pos, state),
                BLOCKS.values().stream().filter(MachineBlock.class::isInstance).toArray(Block[]::new)).build());
        FluidStorage.SIDED.registerForBlockEntity((machine, side) -> machine.vat, Machine.TYPE);
        ImbueStation.watchArrows();
        Plates.register();
        SimpleBlocks.register();
    }

    /** The item of a block that {@link #create} made. */
    public static BlockItem item(Block block, Item.Settings settings) {
        return block instanceof Scaffold ? new Scaffold.Placer(block, settings) : new BlockItem(block, settings);
    }

    static Block block(String id) { return BLOCKS.get(id); }

    private CyclicMachines() {}
}
