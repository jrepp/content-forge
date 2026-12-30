// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Generates Fabric 1.20.4 Gradle build files and data-driven Java ModInitializer
// classes across the 8 forge_* Enigmatica 2 replacement content packs so every
// staged block (full, horizontal-facing, slab, stairs, emissive) and item registers
// into Minecraft 1.20.4 / Minosoft servers and clients.
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfig} from './config.mjs';
import {discoverContentPacks, selectContentPack} from './content-packs.mjs';

function pascalCase(id) {
    return id.split(/[_-]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');
}

function classifyPackBlocksAndItems(pack, ns) {
    const resRoot = pack.resources;
    const bsDir = join(resRoot, `assets/${ns}/blockstates`);
    const itemDir = join(resRoot, `assets/${ns}/models/item`);
    const blockFiles = existsSync(bsDir) ? readdirSync(bsDir).filter(f => f.endsWith('.json')).sort() : [];
    const blockSet = new Set(blockFiles.map(f => f.slice(0, -5)));

    const blocks = blockFiles.map(f => {
        const id = f.slice(0, -5);
        const bs = JSON.parse(readFileSync(join(bsDir, f), 'utf8'));
        const keys = Object.keys(bs.variants || {});
        const hasFacing = keys.some(k => k.includes('facing='));
        const isSlab = id.endsWith('_slab') && keys.some(k => k.includes('type=bottom'));
        const isStairs = id.endsWith('_stairs') && keys.some(k => k.includes('shape=straight'));
        const stem = id.replace(/_(slab|stairs)$/, '');
        const baseBlock = (isSlab || isStairs)
            ? (blockSet.has(stem) ? stem : blockSet.has(`${stem}_planks`) ? `${stem}_planks` : [...blockSet][0])
            : null;
        const luminous = /(smelter|infuser|flux|reactor|core_cell|controller|terminal|fluix|hologram|computer|obelisk|energy_core|lantern|crystal_chest)/.test(id);
        const woodLike = /(wood|plank|drawer|carpenter|hive|crate|lectern)/.test(id);
        return {
            id,
            kind: isSlab ? 'slab' : isStairs ? 'stairs' : hasFacing ? 'facing' : 'cube',
            baseBlock,
            luminous,
            material: woodLike ? 'wood' : 'metal_stone'
        };
    });

    // Order base blocks before dependent slabs/stairs so StairsBlock receives registered baseBlock.getDefaultState()
    blocks.sort((a, b) => {
        const rank = x => (x.kind === 'slab' || x.kind === 'stairs') ? 1 : 0;
        return rank(a) - rank(b) || a.id.localeCompare(b.id);
    });

    const itemFiles = existsSync(itemDir) ? readdirSync(itemDir).filter(f => f.endsWith('.json')).sort() : [];
    const standaloneItems = itemFiles
        .map(f => f.slice(0, -5))
        .filter(id => !blockSet.has(id));

    return {blocks, standaloneItems};
}

function buildModJavaSource({javaPkg, className, ns, displayName, iconId}) {
    return `// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package ${javaPkg};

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

public final class ${className} implements ModInitializer {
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
        try (var stream = Objects.requireNonNull(getClass().getResourceAsStream("/${ns}-registry.json"))) {
            RegistrySpec spec = new Gson().fromJson(new InputStreamReader(stream, StandardCharsets.UTF_8), RegistrySpec.class);
            if (spec.blocks != null) {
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
                    Identifier id = new Identifier("${ns}", b.id);
                    Registry.register(Registries.BLOCK, id, block);
                    registeredBlocks.put(b.id, block);
                    Item blockItem = Registry.register(Registries.ITEM, id, new BlockItem(block, new Item.Settings()));
                    creativeEntries.add(blockItem);
                }
            }
            if (spec.items != null) {
                for (String itemName : spec.items) {
                    Identifier id = new Identifier("${ns}", itemName);
                    Item item = Registry.register(Registries.ITEM, id, new Item(new Item.Settings()));
                    creativeEntries.add(item);
                }
            }
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize ${ns} registry", e);
        }

        Item icon = Registries.ITEM.getOrEmpty(new Identifier("${ns}", "${iconId}")).orElse(
            creativeEntries.isEmpty() ? Items.IRON_INGOT : creativeEntries.get(0)
        );
        ItemGroup group = FabricItemGroup.builder()
            .icon(() -> new ItemStack(icon))
            .displayName(Text.translatable("itemGroup.${ns}.main"))
            .entries((ctx, entries) -> creativeEntries.forEach(entries::add))
            .build();
        Registry.register(Registries.ITEM_GROUP, new Identifier("${ns}", "main"), group);
    }
}
`;
}

// Registry data is generated, but a pack may have replaced its initial code with live behavior.
function seedSource(path, text) {
    if (!existsSync(path)) writeFileSync(path, text, {flag: 'wx'});
}

export function scaffoldForgeModPacks(config = loadConfig(), {dryRun = false} = {}) {
    const packs = discoverContentPacks(config).filter(p => p.kind === 'mod' && p.id.startsWith('forge_'));
    const results = [];

    for (const info of packs) {
        const pack = selectContentPack(config, info.id);
        const ns = pack.namespaces[0] || pack.id;
        const shortSlug = ns.replace(/^forge_/, '');
        const javaPkg = `forge.${shortSlug}`;
        const className = `${pascalCase(ns)}Mod`;
        const {blocks, standaloneItems} = classifyPackBlocksAndItems(pack, ns);
        const iconId = blocks[0]?.id || standaloneItems[0] || 'main';

        if (!dryRun) {
            // 1. Root-level data-driven registry manifest in src/main/resources/<ns>-registry.json
            writeFileSync(join(pack.resources, `${ns}-registry.json`), JSON.stringify({
                schema: 1,
                namespace: ns,
                blocks,
                items: standaloneItems
            }, null, 2) + '\n');

            // 2. Update fabric.mod.json with main entrypoint + fabric-api dependency
            const fabricPath = join(pack.resources, 'fabric.mod.json');
            const curFabric = existsSync(fabricPath) ? JSON.parse(readFileSync(fabricPath, 'utf8')) : {};
            writeFileSync(fabricPath, JSON.stringify({
                schemaVersion: 1,
                id: ns,
                version: curFabric.version || '0.1.0',
                name: info.name,
                description: curFabric.description || `${info.name} for Minecraft 1.20.4`,
                environment: '*',
                license: 'GPL-3.0-or-later',
                ...curFabric,
                entrypoints: {
                    ...curFabric.entrypoints,
                    main: curFabric.entrypoints?.main ?? [`${javaPkg}.${className}`]
                },
                depends: {
                    minecraft: '1.20.4',
                    fabricloader: '>=0.15.11',
                    'fabric-api': '*',
                    java: '>=17',
                    ...curFabric.depends
                }
            }, null, 2) + '\n');

            // 3. Ensure itemGroup.<ns>.main exists in en_us.json
            const langPath = join(pack.resources, `assets/${ns}/lang/en_us.json`);
            mkdirSync(dirname(langPath), {recursive: true});
            const lang = existsSync(langPath) ? JSON.parse(readFileSync(langPath, 'utf8')) : {};
            if (!lang[`itemGroup.${ns}.main`]) {
                lang[`itemGroup.${ns}.main`] = info.name;
                writeFileSync(langPath, JSON.stringify(lang, null, 2) + '\n');
            }

            // 4. Write Java ModInitializer source
            const javaFile = join(pack.root, `src/main/java/forge/${shortSlug}/${className}.java`);
            mkdirSync(dirname(javaFile), {recursive: true});
            seedSource(javaFile, buildModJavaSource({
                javaPkg,
                className,
                ns,
                displayName: info.name,
                iconId
            }));

            // 5. Write Gradle Loom 1.20.4 build files matching veilstone
            seedSource(join(pack.root, 'gradle.properties'), 'org.gradle.jvmargs=-Xmx2G -XX:+UseParallelGC\n');
            seedSource(join(pack.root, 'settings.gradle.kts'), `pluginManagement {\n    repositories { maven("https://maven.fabricmc.net/"); gradlePluginPortal(); mavenCentral() }\n}\nrootProject.name = "${pack.root.split('/').pop()}"\n`);
            seedSource(join(pack.root, 'build.gradle.kts'), `plugins { id("fabric-loom") version "1.17.17" }\n\ngroup = "${javaPkg}"\nversion = "0.1.0"\nrepositories { mavenCentral(); maven("https://maven.fabricmc.net/") }\n\ndependencies {\n    minecraft("com.mojang:minecraft:1.20.4")\n    mappings("net.fabricmc:yarn:1.20.4+build.3:v2")\n    modImplementation("net.fabricmc:fabric-loader:0.15.11")\n    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")\n}\ntasks.withType<JavaCompile>().configureEach { options.release.set(17) }\n`);
            if (!existsSync(join(pack.root, '.gitignore'))) {
                writeFileSync(join(pack.root, '.gitignore'), '.gradle/\nbuild/\n');
            }
        }

        results.push({
            pack: pack.id,
            entrypoint: `${javaPkg}.${className}`,
            blocksRegistered: blocks.length,
            itemsRegistered: standaloneItems.length
        });
    }

    return {schema: 1, dryRun, packCount: results.length, packs: results};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const dryRun = process.argv.includes('--dry-run');
    console.log(JSON.stringify(scaffoldForgeModPacks(loadConfig(), {dryRun}), null, 2));
}
