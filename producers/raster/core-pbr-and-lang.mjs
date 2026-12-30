// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 4 Core Upgrade: emits out/assets/minecraft/lang/en_us.json and
// material-classified LabPBR 1.3 normal (_n.png) + specular (_s.png) companions
// for diffuse block textures without modifying any existing file in out/.
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG,encodePNG} from './png.mjs';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {containedPath} from '../../scripts/asset-files.mjs';

const clamp=(v,lo=0,hi=255)=>Math.max(lo,Math.min(hi,Math.round(v)));

const LOWERCASE_WORDS=new Set(['of','the','and','in','on','with','a','an','to']);
const SPECIAL_ID_NAMES=Object.freeze({
    tnt:'TNT',
    tnt_minecart:'Minecart with TNT',
    jack_o_lantern:"Jack o'Lantern",
    enchanting_table:'Enchanting Table',
    experience_orb:'Experience Orb',
    experience_bottle:"Bottle o' Enchanting",
    xp_orb:'Experience Orb',
    lily_of_the_valley:'Lily of the Valley',
    heart_of_the_sea:'Heart of the Sea',
    eye_of_ender:'Ender Eye',
    ender_eye:'Eye of Ender',
    enderdragon:'Ender Dragon',
    ender_dragon:'Ender Dragon',
    polarbear:'Polar Bear',
    magmacube:'Magma Cube',
    armorstand:'Armor Stand',
    fishing_hook:'Fishing Bobber',
    lead_knot:'Leash Knot',
    guardian_elder:'Elder Guardian',
    slime_ball:'Slimeball',
    clay_ball:'Clay Ball',
    snowball:'Snowball',
    firework_rocket:'Firework Rocket',
    firework_star:'Firework Star',
    totem_of_undying:'Totem of Undying',
    nether_wart_block:'Nether Wart Block',
    red_nether_bricks:'Red Nether Bricks',
    command_block_minecart:'Minecart with Command Block',
    chest_minecart:'Minecart with Chest',
    furnace_minecart:'Minecart with Furnace',
    hopper_minecart:'Minecart with Hopper',
    spawner:'Monster Spawner',
    trial_spawner:'Trial Spawner',
    jigsaw:'Jigsaw Block',
    structure_block:'Structure Block',
    light:'Light',
    barrier:'Barrier',
    bedrock:'Bedrock',
    crafter:'Crafter',
    pvp:'PVP'
});

const TOKEN_OVERRIDES=Object.freeze({
    tnt:'TNT',
    xp:'XP',
    pvp:'PVP',
    mc:'MC',
    gui:'GUI',
    ii:'II',
    iii:'III',
    iv:'IV',
    o:"o'"
});

function formatMinecraftName(id){
    if(SPECIAL_ID_NAMES[id])return SPECIAL_ID_NAMES[id];
    const parts=id.split('_').filter(Boolean);
    const out=[];
    for(let i=0;i<parts.length;i++){
        const raw=parts[i].toLowerCase();
        if(raw==='o'&&i>0&&i<parts.length-1){
            const next=parts[i+1].toLowerCase();
            out.push(`o'${next.charAt(0).toUpperCase()}${next.slice(1)}`);
            i++;
            continue;
        }
        if(TOKEN_OVERRIDES[raw]){
            out.push(TOKEN_OVERRIDES[raw]);
            continue;
        }
        if(i>0&&i<parts.length-1&&LOWERCASE_WORDS.has(raw)){
            out.push(raw);
            continue;
        }
        out.push(raw.charAt(0).toUpperCase()+raw.slice(1));
    }
    return out.join(' ');
}

function walkPngs(dir,prefix=''){
    if(!existsSync(dir))return [];
    const results=[];
    for(const entry of readdirSync(dir,{withFileTypes:true})){
        const rel=prefix?`${prefix}/${entry.name}`:entry.name;
        const full=join(dir,entry.name);
        if(entry.isDirectory())results.push(...walkPngs(full,rel));
        else if(entry.name.endsWith('.png'))results.push(rel);
    }
    return results;
}

const SKIP_ENTITY_BASES=new Set([
    'banner_base','dragon_temp','enchanting_table_book','guardian_beam',
    'guardian_elder_e','beacon_beam','end_gateway_beam','end_portal',
    'shield_base','shield_base_nopattern','spider_eyes','trident_riptide'
]);

const ENTITY_SUBDIR_MAP=Object.freeze({
    allay:'allay',
    armorstand:'armor_stand',
    axolotl:'axolotl',
    banner:'banner',
    bear:'polar_bear',
    bed:'bed',
    bee:'bee',
    bell:'bell',
    boat:'boat',
    breeze:'breeze',
    camel:'camel',
    cat:'cat',
    chest:'chest',
    chest_boat:'chest_boat',
    conduit:'conduit',
    creeper:'creeper',
    decorated_pot:'decorated_pot',
    end_crystal:'end_crystal',
    enderdragon:'ender_dragon',
    enderman:'enderman',
    fox:'fox',
    frog:'frog',
    ghast:'ghast',
    goat:'goat',
    iron_golem:'iron_golem',
    llama:'llama',
    panda:'panda',
    parrot:'parrot',
    pig:'pig',
    player:'player',
    rabbit:'rabbit',
    sheep:'sheep',
    shield:'shield',
    shulker:'shulker',
    signs:'sign',
    sniffer:'sniffer',
    strider:'strider',
    tadpole:'tadpole',
    turtle:'turtle',
    villager:'villager',
    warden:'warden',
    wither:'wither',
    wolf:'wolf',
    zombie_villager:'zombie_villager'
});

function collectEntityIds(entityDir){
    const ids=new Set();
    for(const rel of walkPngs(entityDir)){
        const parts=rel.split('/');
        const base=basename(rel,'.png');
        if(SKIP_ENTITY_BASES.has(base)||base.endsWith('_overlay')||base.endsWith('_outer_layer')||base.includes('_pattern_')||base.includes('_markings_'))continue;
        if(parts.length===1){
            if(base==='fishing_hook')ids.add('fishing_bobber');
            else if(base==='lead_knot')ids.add('leash_knot');
            else if(base==='guardian_elder')ids.add('elder_guardian');
            else ids.add(base);
            continue;
        }
        const top=parts[0];
        if(top==='fish'){
            if(base==='tropical_a'||base==='tropical_b')ids.add('tropical_fish');
            else ids.add(base);
        }else if(top==='illager'){
            if(base==='vex_charging')ids.add('vex');
            else ids.add(base);
        }else if(top==='projectiles'){
            if(base==='tipped_arrow')ids.add('arrow');
            else ids.add(base);
        }else if(top==='skeleton'){
            ids.add(base);
        }else if(top==='zombie'){
            ids.add(base);
        }else if(top==='horse'){
            if(base==='horse_skeleton')ids.add('skeleton_horse');
            else if(base==='horse_zombie')ids.add('zombie_horse');
            else if(base.startsWith('horse_'))ids.add('horse');
            else ids.add(base);
        }else if(top==='cow'){
            ids.add(base.includes('mooshroom')?'mooshroom':'cow');
        }else if(top==='squid'){
            ids.add(base.includes('glow_squid')?'glow_squid':'squid');
        }else if(top==='slime'){
            ids.add(base.includes('magma')?'magma_cube':'slime');
        }else if(top==='piglin'){
            ids.add(base.includes('brute')?'piglin_brute':base.includes('zombified')?'zombified_piglin':'piglin');
        }else if(top==='hoglin'){
            ids.add(base.includes('zoglin')?'zoglin':'hoglin');
        }else if(top==='spider'){
            ids.add(base.includes('cave')?'cave_spider':'spider');
        }else if(ENTITY_SUBDIR_MAP[top]){
            ids.add(ENTITY_SUBDIR_MAP[top]);
        }else{
            ids.add(top);
        }
    }
    return ids;
}

const STANDARD_UI_KEYS=Object.freeze({
    'container.barrel':'Barrel',
    'container.beacon':'Beacon',
    'container.blast_furnace':'Blast Furnace',
    'container.brewing':'Brewing Stand',
    'container.cartography':'Cartography Table',
    'container.chest':'Chest',
    'container.chestDouble':'Large Chest',
    'container.crafter':'Crafter',
    'container.crafting':'Crafting',
    'container.creative':'Creative',
    'container.dispenser':'Dispenser',
    'container.dropper':'Dropper',
    'container.enchant':'Enchant',
    'container.enderchest':'Ender Chest',
    'container.furnace':'Furnace',
    'container.grindstone_title':'Repair & Disenchant',
    'container.hopper':'Item Hopper',
    'container.inventory':'Inventory',
    'container.isLocked':'%s is locked!',
    'container.lectern':'Lectern',
    'container.loom':'Loom',
    'container.merchant':'Merchant',
    'container.repair':'Repair & Name',
    'container.shulkerBox':'Shulker Box',
    'container.smoker':'Smoker',
    'container.spectatorCantOpen':'Unable to open. Loot not generated yet.',
    'container.stonecutter':'Stonecutter',
    'container.upgrade':'Upgrade Gear',
    'itemGroup.buildingBlocks':'Building Blocks',
    'itemGroup.coloredBlocks':'Colored Blocks',
    'itemGroup.combat':'Combat',
    'itemGroup.decorations':'Decoration Blocks',
    'itemGroup.foodAndDrink':'Food & Drinks',
    'itemGroup.functional':'Functional Blocks',
    'itemGroup.hotbar':'Saved Hotbars',
    'itemGroup.ingredients':'Ingredients',
    'itemGroup.inventory':'Survival Inventory',
    'itemGroup.misc':'Miscellaneous',
    'itemGroup.natural':'Natural Blocks',
    'itemGroup.op':'Operator Utilities',
    'itemGroup.redstone':'Redstone Blocks',
    'itemGroup.search':'Search Items',
    'itemGroup.spawnEggs':'Spawn Eggs',
    'itemGroup.tools':'Tools & Utilities',
    // Client menus, pause screen, HUD & multiplayer
    'menu.singleplayer':'Singleplayer',
    'menu.multiplayer':'Multiplayer',
    'menu.online':'Minecraft Realms',
    'menu.options':'Options...',
    'menu.quit':'Quit Game',
    'menu.returnToGame':'Back to Game',
    'menu.returnToMenu':'Save and Quit to Title',
    'menu.disconnect':'Disconnect',
    'menu.game':'Game Menu',
    'menu.paused':'Game Paused',
    'menu.shareToLan':'Open to LAN',
    'menu.advancements':'Advancements',
    'menu.stats':'Statistics',
    'menu.ModOptions':'Mods...',
    'gui.done':'Done',
    'gui.cancel':'Cancel',
    'gui.back':'Back',
    'gui.toTitle':'Back to Title Screen',
    'gui.toMenu':'Back to Server List',
    'gui.yes':'Yes',
    'gui.no':'No',
    'gui.none':'None',
    'gui.all':'All',
    'gui.proceed':'Proceed',
    'gui.continue':'Continue',
    'gui.search':'Search...',
    'gui.recipebook.search_hint':'Search...',
    'gui.recipebook.toggleRecipes.all':'Showing All',
    'gui.recipebook.toggleRecipes.craftable':'Showing Craftable',
    'multiplayer.title':'Play Multiplayer',
    'multiplayer.connect':'Join Server',
    'multiplayer.direct':'Direct Connection',
    'multiplayer.add':'Add Server',
    'multiplayer.edit':'Edit',
    'multiplayer.delete':'Delete',
    'multiplayer.refresh':'Refresh',
    'multiplayer.stopSleeping':'Leave Bed',
    'multiplayer.player.joined':'%s joined the game',
    'multiplayer.player.left':'%s left the game',
    'connect.connecting':'Connecting to the server...',
    'connect.authorizing':'Logging in...',
    'connect.encrypting':'Encrypting...',
    'connect.joining':'Joining world...',
    'disconnect.lost':'Connection Lost',
    'disconnect.Closed':'Connection closed',
    'disconnect.timeout':'Timed out',
    'disconnect.genericReason':'%s',
    'selectWorld.title':'Select World',
    'selectWorld.select':'Play Selected World',
    'selectWorld.create':'Create New World',
    'selectWorld.edit':'Edit',
    'selectWorld.delete':'Delete',
    'selectWorld.recreate':'Re-Create',
    'gameMode.survival':'Survival Mode',
    'gameMode.creative':'Creative Mode',
    'gameMode.adventure':'Adventure Mode',
    'gameMode.spectator':'Spectator Mode',
    'gameMode.changed':'Your game mode has been updated to %s',
    'difficulty.peaceful':'Peaceful',
    'difficulty.easy':'Easy',
    'difficulty.normal':'Normal',
    'difficulty.hard':'Hard',
    // Options, video, audio & keybinds
    'options.title':'Options',
    'options.fov':'FOV',
    'options.fov.min':'Normal',
    'options.fov.max':'Quake Pro',
    'options.video':'Video Settings...',
    'options.videoTitle':'Video Settings',
    'options.controls':'Controls...',
    'options.keybinds':'Key Binds...',
    'options.language':'Language...',
    'options.sounds':'Music & Sounds...',
    'options.chat':'Chat Settings...',
    'options.resourcepack':'Resource Packs...',
    'options.accessibility':'Accessibility Settings...',
    'options.renderDistance':'Render Distance',
    'options.simulationDistance':'Simulation Distance',
    'options.guiScale':'GUI Scale',
    'options.guiScale.auto':'Auto',
    'options.fullscreen':'Fullscreen',
    'options.vsync':'VSync',
    'options.framerateLimit':'Max Framerate',
    'options.framerateLimit.max':'Unlimited',
    'options.gamma':'Brightness',
    'options.gamma.min':'Moody',
    'options.gamma.max':'Bright',
    'options.mipmapLevels':'Mipmap Levels',
    'options.biomeBlendRadius':'Biome Blend',
    'options.entityShadows':'Entity Shadows',
    'options.graphics':'Graphics',
    'options.graphics.fast':'Fast',
    'options.graphics.fancy':'Fancy',
    'options.graphics.fabulous':'Fabulous!',
    'options.ao':'Smooth Lighting',
    'options.clouds.fancy':'Fancy',
    'options.clouds.fast':'Fast',
    'options.off':'OFF',
    'options.on':'ON',
    'soundCategory.master':'Master Volume',
    'soundCategory.music':'Music',
    'soundCategory.record':'Jukebox/Note Blocks',
    'soundCategory.weather':'Weather',
    'soundCategory.block':'Blocks',
    'soundCategory.hostile':'Hostile Creatures',
    'soundCategory.neutral':'Friendly Creatures',
    'soundCategory.player':'Players',
    'soundCategory.ambient':'Ambient/Environment',
    'soundCategory.voice':'Voice/Speech',
    'key.categories.movement':'Movement',
    'key.categories.misc':'Miscellaneous',
    'key.categories.multiplayer':'Multiplayer',
    'key.categories.gameplay':'Gameplay',
    'key.categories.ui':'Game Interface',
    'key.categories.inventory':'Inventory',
    'key.categories.creative':'Creative Mode',
    'key.forward':'Walk Forwards',
    'key.left':'Strafe Left',
    'key.back':'Walk Backwards',
    'key.right':'Strafe Right',
    'key.jump':'Jump',
    'key.sneak':'Sneak',
    'key.sprint':'Sprint',
    'key.inventory':'Open/Close Inventory',
    'key.swapOffhand':'Swap Item With Offhand',
    'key.drop':'Drop Selected Item',
    'key.use':'Use Item/Place Block',
    'key.attack':'Attack/Destroy',
    'key.pickItem':'Pick Block',
    'key.chat':'Open Chat',
    'key.playerlist':'List Players',
    'key.command':'Open Command',
    'key.screenshot':'Take Screenshot',
    'key.togglePerspective':'Toggle Perspective',
    'key.fullscreen':'Toggle Fullscreen',
    'key.advancements':'Advancements',
    'key.hotbar.1':'Hotbar Slot 1',
    'key.hotbar.2':'Hotbar Slot 2',
    'key.hotbar.3':'Hotbar Slot 3',
    'key.hotbar.4':'Hotbar Slot 4',
    'key.hotbar.5':'Hotbar Slot 5',
    'key.hotbar.6':'Hotbar Slot 6',
    'key.hotbar.7':'Hotbar Slot 7',
    'key.hotbar.8':'Hotbar Slot 8',
    'key.hotbar.9':'Hotbar Slot 9',
    // Item tooltips, equipment modifiers & attributes (essential for vanilla + modded gear)
    'item.modifiers.mainhand':'When in Main Hand:',
    'item.modifiers.offhand':'When in Off Hand:',
    'item.modifiers.feet':'When on Feet:',
    'item.modifiers.legs':'When on Legs:',
    'item.modifiers.chest':'When on Body:',
    'item.modifiers.head':'When on Head:',
    'item.unbreakable':'Unbreakable',
    'item.durability':'Durability: %s / %s',
    'item.color':'Color: %s',
    'item.dyed':'Dyed',
    'item.nbt_tags':'NBT: %s tag(s)',
    'item.disabled':'Disabled Item',
    'item.canBreak':'Can break:',
    'item.canPlace':'Can be placed on:',
    'attribute.name.generic.max_health':'Max Health',
    'attribute.name.generic.follow_range':'Mob Follow Range',
    'attribute.name.generic.knockback_resistance':'Knockback Resistance',
    'attribute.name.generic.movement_speed':'Speed',
    'attribute.name.generic.flying_speed':'Flying Speed',
    'attribute.name.generic.attack_damage':'Attack Damage',
    'attribute.name.generic.attack_knockback':'Attack Knockback',
    'attribute.name.generic.attack_speed':'Attack Speed',
    'attribute.name.generic.armor':'Armor',
    'attribute.name.generic.armor_toughness':'Armor Toughness',
    'attribute.name.generic.luck':'Luck',
    'attribute.name.generic.max_absorption':'Max Absorption',
    'attribute.name.horse.jump_strength':'Horse Jump Strength',
    'attribute.name.zombie.spawn_reinforcements':'Zombie Reinforcements',
    'attribute.modifier.plus.0':'+%s %s',
    'attribute.modifier.plus.1':'+%s%% %s',
    'attribute.modifier.plus.2':'+%s%% %s',
    'attribute.modifier.take.0':'-%s %s',
    'attribute.modifier.take.1':'-%s%% %s',
    'attribute.modifier.take.2':'-%s%% %s',
    'attribute.modifier.equals.0':'%s %s',
    'attribute.modifier.equals.1':'%s%% %s',
    'attribute.modifier.equals.2':'%s%% %s',
    // Potion durations, potency & smithing upgrades
    'effect.none':'No Effects',
    'effect.duration.infinite':'Infinite',
    'potion.withAmplifier':'%s %s',
    'potion.withDuration':'%s (%s)',
    'potion.potency.0':'',
    'potion.potency.1':'II',
    'potion.potency.2':'III',
    'potion.potency.3':'IV',
    'potion.potency.4':'V',
    'potion.potency.5':'VI',
    'upgrade.minecraft.netherite_upgrade':'Netherite Upgrade',
    'item.minecraft.smithing_template.upgrade':'Upgrade: ',
    'item.minecraft.smithing_template.applies_to':'Applies to:',
    'item.minecraft.smithing_template.ingredients':'Ingredients:',
    'item.minecraft.smithing_template.armor_trim.applies_to':'Armor',
    'item.minecraft.smithing_template.armor_trim.ingredients':'Ingot & Crystals',
    'item.minecraft.smithing_template.netherite_upgrade.applies_to':'Diamond Equipment',
    'item.minecraft.smithing_template.netherite_upgrade.ingredients':'Netherite Ingot',
    // Chat & common death messages
    'chat.type.text':'<%s> %s',
    'chat.type.announcement':'[%s] %s',
    'chat.type.admin':'[%s: %s]',
    'chat.coordinates':'%s, %s, %s',
    'death.attack.generic':'%1$s died',
    'death.attack.fall':'%1$s hit the ground too hard',
    'death.attack.drown':'%1$s drowned',
    'death.attack.lava':'%1$s tried to swim in lava',
    'death.attack.inFire':'%1$s went up in flames',
    'death.attack.onFire':'%1$s burned to death',
    'death.attack.mob':'%1$s was slain by %2$s',
    'death.attack.player':'%1$s was slain by %2$s',
    'death.attack.arrow':'%1$s was shot by %2$s',
    'death.attack.explosion':'%1$s blew up',
    'death.attack.explosion.player':'%1$s was blown up by %2$s',
    'death.attack.magic':'%1$s was killed by magic',
    'death.attack.outOfWorld':'%1$s fell out of the world',
    'death.attack.starve':'%1$s starved to death',
    'death.attack.inWall':'%1$s suffocated in a wall'
});

const ENCHANTMENT_NAMES=Object.freeze({
    aqua_affinity:'Aqua Affinity',
    bane_of_arthropods:'Bane of Arthropods',
    binding_curse:'Curse of Binding',
    blast_protection:'Blast Protection',
    channeling:'Channeling',
    depth_strider:'Depth Strider',
    efficiency:'Efficiency',
    feather_falling:'Feather Falling',
    fire_aspect:'Fire Aspect',
    fire_protection:'Fire Protection',
    flame:'Flame',
    fortune:'Fortune',
    frost_walker:'Frost Walker',
    impaling:'Impaling',
    infinity:'Infinity',
    knockback:'Knockback',
    looting:'Looting',
    loyalty:'Loyalty',
    luck_of_the_sea:'Luck of the Sea',
    lunge:'Lunge',
    lure:'Lure',
    mending:'Mending',
    multishot:'Multishot',
    piercing:'Piercing',
    power:'Power',
    projectile_protection:'Projectile Protection',
    protection:'Protection',
    punch:'Punch',
    quick_charge:'Quick Charge',
    respiration:'Respiration',
    riptide:'Riptide',
    sharpness:'Sharpness',
    silk_touch:'Silk Touch',
    smite:'Smite',
    soul_speed:'Soul Speed',
    sweeping:'Sweeping Edge',
    swift_sneak:'Swift Sneak',
    thorns:'Thorns',
    unbreaking:'Unbreaking',
    vanishing_curse:'Curse of Vanishing'
});

const ROMAN_LEVELS=Object.freeze(['I','II','III','IV','V','VI','VII','VIII','IX','X']);

const POTION_EFFECT_SUFFIXES=Object.freeze({
    empty:['Uncraftable Potion','Uncraftable Splash Potion','Uncraftable Lingering Potion','Uncraftable Tipped Arrow'],
    water:['Water Bottle','Splash Water Bottle','Lingering Water Bottle','Arrow of Splashing'],
    mundane:['Mundane Potion','Mundane Splash Potion','Mundane Lingering Potion','Tipped Arrow'],
    thick:['Thick Potion','Thick Splash Potion','Thick Lingering Potion','Tipped Arrow'],
    awkward:['Awkward Potion','Awkward Splash Potion','Awkward Lingering Potion','Tipped Arrow'],
    night_vision:'Night Vision',
    invisibility:'Invisibility',
    leaping:'Leaping',
    fire_resistance:'Fire Resistance',
    swiftness:'Swiftness',
    slowness:'Slowness',
    turtle_master:'the Turtle Master',
    water_breathing:'Water Breathing',
    healing:'Healing',
    harming:'Harming',
    poison:'Poison',
    regeneration:'Regeneration',
    strength:'Strength',
    weakness:'Weakness',
    luck:'Luck',
    slow_falling:'Slow Falling'
});

const BIOME_IDS=Object.freeze([
    'badlands','bamboo_jungle','basalt_deltas','beach','birch_forest','cherry_grove',
    'cold_ocean','crimson_forest','dark_forest','deep_cold_ocean','deep_dark','deep_frozen_ocean',
    'deep_lukewarm_ocean','deep_ocean','desert','dripstone_caves','end_barrens','end_highlands',
    'end_midlands','eroded_badlands','flower_forest','forest','frozen_ocean','frozen_peaks',
    'frozen_river','grove','ice_spikes','jagged_peaks','jungle','lukewarm_ocean','lush_caves',
    'mangrove_swamp','meadow','mushroom_fields','nether_wastes','ocean','old_growth_birch_forest',
    'old_growth_pine_taiga','old_growth_spruce_taiga','plains','river','savanna','savanna_plateau',
    'small_end_islands','snowy_beach','snowy_plains','snowy_slopes','snowy_taiga','soul_sand_valley',
    'sparse_jungle','stony_peaks','stony_shore','sunflower_plains','swamp','taiga','the_end',
    'the_void','warm_ocean','warped_forest','windswept_forest','windswept_gravelly_hills',
    'windswept_hills','windswept_savanna','wooded_badlands'
]);

const TRIM_PATTERNS=Object.freeze([
    'coast','dune','eye','host','raiser','rib','sentry','shaper',
    'silence','snout','spire','tide','vex','ward','wayfinder','wild'
]);

const TRIM_MATERIAL_IDS=Object.freeze([
    'amethyst','copper','diamond','emerald','gold','iron','lapis','netherite','quartz','redstone'
]);

const GOAT_HORN_INSTRUMENTS=Object.freeze({
    ponder_goat_horn:'Ponder',
    sing_goat_horn:'Sing',
    seek_goat_horn:'Seek',
    feel_goat_horn:'Feel',
    admire_goat_horn:'Admire',
    call_goat_horn:'Call',
    yearn_goat_horn:'Yearn',
    dream_goat_horn:'Dream'
});

const DYE_COLOR_IDS=Object.freeze([
    'white','orange','magenta','light_blue','yellow','lime','pink','gray',
    'light_gray','cyan','purple','blue','brown','green','red','black'
]);

const INTERNAL_ITEM_MODEL_RX=/^(?:generated|handheld|handheld_rod|template_.+|clock_\d+|compass_\d+|recovery_compass_\d+|bow_pulling_\d+|crossbow_(?:standby|pulling_\d+|arrow|firework)|brush_brushing_\d+|bundle_(?:empty|filled)|fishing_rod_cast|spyglass_in_hand|trident_(?:in_hand|throwing)|tooting_goat_horn|elytra_broken|.+_trim)$/;

function buildEnUsLangMap(outDir){
    const raw={...STANDARD_UI_KEYS};
    for(const [ench,label] of Object.entries(ENCHANTMENT_NAMES)){
        raw[`enchantment.minecraft.${ench}`]=label;
    }
    for(let i=0;i<ROMAN_LEVELS.length;i++){
        raw[`enchantment.level.${i+1}`]=ROMAN_LEVELS[i];
    }
    for(const [pot,val] of Object.entries(POTION_EFFECT_SUFFIXES)){
        if(Array.isArray(val)){
            raw[`item.minecraft.potion.effect.${pot}`]=val[0];
            raw[`item.minecraft.splash_potion.effect.${pot}`]=val[1];
            raw[`item.minecraft.lingering_potion.effect.${pot}`]=val[2];
            raw[`item.minecraft.tipped_arrow.effect.${pot}`]=val[3];
        }else{
            raw[`item.minecraft.potion.effect.${pot}`]=`Potion of ${val}`;
            raw[`item.minecraft.splash_potion.effect.${pot}`]=`Splash Potion of ${val}`;
            raw[`item.minecraft.lingering_potion.effect.${pot}`]=`Lingering Potion of ${val}`;
            raw[`item.minecraft.tipped_arrow.effect.${pot}`]=`Arrow of ${val}`;
        }
    }
    for(const b of BIOME_IDS){
        raw[`biome.minecraft.${b}`]=b==='the_end'?'The End':b==='the_void'?'The Void':formatMinecraftName(b);
    }
    for(const p of TRIM_PATTERNS){
        raw[`trim_pattern.minecraft.${p}`]=`${formatMinecraftName(p)} Armor Trim`;
    }
    for(const m of TRIM_MATERIAL_IDS){
        raw[`trim_material.minecraft.${m}`]=`${formatMinecraftName(m)} Material`;
    }
    for(const [inst,label] of Object.entries(GOAT_HORN_INSTRUMENTS)){
        raw[`instrument.minecraft.${inst}`]=label;
    }
    for(const c of DYE_COLOR_IDS){
        const label=formatMinecraftName(c);
        raw[`color.minecraft.${c}`]=label;
        raw[`item.minecraft.firework_star.${c}`]=label;
        raw[`item.minecraft.shield.${c}`]=`${label} Shield`;
    }

    const bsDir=join(outDir,'assets/minecraft/blockstates');
    const blockIds=new Set();
    if(existsSync(bsDir)){
        for(const f of readdirSync(bsDir)){
            if(!f.endsWith('.json'))continue;
            const id=f.slice(0,-5);
            blockIds.add(id);
            raw[`block.minecraft.${id}`]=formatMinecraftName(id);
        }
    }
    const itemDir=join(outDir,'assets/minecraft/models/item');
    if(existsSync(itemDir)){
        for(const f of readdirSync(itemDir)){
            if(!f.endsWith('.json'))continue;
            const id=f.slice(0,-5);
            if(INTERNAL_ITEM_MODEL_RX.test(id))continue;
            raw[`item.minecraft.${id}`]=formatMinecraftName(id);
        }
    }
    const effectDir=join(outDir,'assets/minecraft/textures/mob_effect');
    if(existsSync(effectDir)){
        for(const f of readdirSync(effectDir)){
            if(!f.endsWith('.png'))continue;
            const id=f.slice(0,-4);
            raw[`effect.minecraft.${id}`]=formatMinecraftName(id);
        }
    }
    const entityDir=join(outDir,'assets/minecraft/textures/entity');
    for(const id of collectEntityIds(entityDir)){
        raw[`entity.minecraft.${id}`]=formatMinecraftName(id);
    }

    const sorted={};
    for(const k of Object.keys(raw).sort((a,b)=>(a<b?-1:a>b?1:0))){
        sorted[k]=raw[k];
    }
    return sorted;
}

const MATERIAL_PROFILES=Object.freeze({
    'metal-iron':{rMin:175,rMax:215,g:230,b:0},
    'metal-gold':{rMin:195,rMax:230,g:231,b:0},
    'metal-copper':{rMin:180,rMax:215,g:234,b:0},
    'metal-netherite':{rMin:155,rMax:185,g:237,b:0},
    'gem-crystal-glass':{rMin:210,rMax:245,g:30,b:0},
    'polished-stone':{rMin:95,rMax:145,g:15,b:16},
    'rough-stone-ore':{rMin:35,rMax:75,g:10,b:32},
    'wood-plank-bark':{rMin:55,rMax:95,g:8,b:28},
    'foliage-organic':{rMin:25,rMax:60,g:6,b:140},
    'soil-sand-snow':{rMin:15,rMax:45,g:6,b:48},
    'fluid-fx':{rMin:175,rMax:220,g:20,b:90},
    'matte-default':{rMin:45,rMax:85,g:10,b:24}
});

function classifyBlockMaterial(name){
    if(name.endsWith('_ore'))return 'rough-stone-ore';
    if(/^(crimson|warped)_(stem|hyphae)/.test(name))return 'wood-plank-bark';
    if(/(netherite|ancient_debris)/.test(name))return 'metal-netherite';
    if(/(copper|lightning_rod)/.test(name))return 'metal-copper';
    if(/^(gold_|raw_gold|bell|powered_rail|light_weighted_pressure_plate|gilded_blackstone)/.test(name))return 'metal-gold';
    if(/^(iron_|anvil|cauldron|chain$|hopper|rail|minecart|piston_inner|crafter|heavy_core|lantern|soul_lantern|lodestone|smithing_table_top|activator_rail|detector_rail|tripwire_hook)/.test(name))return 'metal-iron';
    if(/^(diamond_|emerald_|amethyst|budding_amethyst|quartz|beacon|conduit|prismarine_crystals|end_rod|sea_lantern|slime_block|honey_block)/.test(name)||/(glass|ice$|^ice_|packed_ice|blue_ice|frosted_ice)/.test(name))return 'gem-crystal-glass';
    if(/^(polished_|smooth_|chiseled_|obsidian|crying_obsidian|terracotta|glazed_|purpur|bone_block)/.test(name)||/(bricks|tiles|terracotta|concrete)/.test(name))return 'polished-stone';
    if(/(planks|log|wood|hyphae|bamboo|barrel|crafting_table|bookshelf|chiseled_bookshelf|loom|lectern|composter|beehive|bee_nest|chest|ladder|door|trapdoor|sign|jukebox|note_block|scaffolding)/.test(name))return 'wood-plank-bark';
    if(/(leaves|sapling|grass|fern|flower|tulip|orchid|vine|moss|azalea|crop|wheat|carrots|potatoes|beetroots|stem|wart|coral|kelp|lily|sculk|cactus|melon|pumpkin|jack_o_lantern|hay_block|mushroom|sponge|wool|carpet|potted_|poppy|dandelion|cornflower|allium|azure_bluet|oxeye_daisy|wither_rose|torchflower|pitcher_|pink_petals|sugar_cane|cocoa|frogspawn|sniffer_egg|turtle_egg|mangrove_propagule|spore_blossom|dripleaf|hanging_roots|roots|nether_sprouts|seagrass|sea_pickle|chorus_|cobweb)/.test(name))return 'foliage-organic';
    if(/^(dirt|coarse_dirt|rooted_dirt|mud|clay|farmland|podzol|mycelium|gravel|soul_sand|soul_soil|snow|powder_snow)/.test(name)||/(sand|powder)/.test(name))return 'soil-sand-snow';
    if(/(stone|deepslate|andesite|diorite|granite|tuff|calcite|basalt|netherrack|bedrock|prismarine|magma|furnace|smoker|dispenser|dropper|observer|piston|repeater|comparator)/.test(name))return 'rough-stone-ore';
    if(/^(water|lava|nether_portal|end_portal|end_gateway|bubble_column)/.test(name))return 'fluid-fx';
    return 'matte-default';
}

function isEmissiveBlock(name){
    if(/^(fire_coral|torchflower|potted_torchflower)/.test(name))return false;
    return (
        /^(lava|fire|soul_fire|glowstone|sea_lantern|shroomlight|redstone_lamp_on|furnace_front_on|blast_furnace_front_on|smoker_front_on|jack_o_lantern|magma|crying_obsidian|amethyst_cluster|sculk_vein|end_portal_frame_eye|nether_portal|end_portal|end_gateway|beacon|conduit|glow_lichen|repeater_on|comparator_on|powered_rail_on|activator_rail_on|detector_rail_on|observer_back_on|campfire|soul_campfire)$/.test(name)
        ||/(_froglight|amethyst_bud|respawn_anchor|sculk_catalyst|sculk_sensor|sculk_shrieker|torch|lantern|candle_lit|brewing_stand|enchanting_table|redstone_dust|redstone_wire)/.test(name)
        ||/^cave_vines.*berries/.test(name)
        ||/^crafter_.*_triggered/.test(name)
        ||/^copper_bulb.*lit/.test(name)
        ||/^fire(_\d+)?$/.test(name)
        ||/^soul_fire/.test(name)
    );
}

function isFullFieldEmitter(name){
    return /^(lava|fire|fire_1|soul_fire|glowstone|sea_lantern|shroomlight|redstone_lamp_on|nether_portal|end_portal|end_gateway|redstone_wire|redstone_dust)/.test(name)||/_froglight/.test(name);
}

function computeFrameMedianLum(data,width,frameH,yBase){
    const lums=[];
    for(let ly=0;ly<frameH;ly++){
        for(let x=0;x<width;x++){
            const o=((yBase+ly)*width+x)*4;
            if(data[o+3]===0)continue;
            lums.push((0.299*data[o]+0.587*data[o+1]+0.114*data[o+2])/255);
        }
    }
    if(!lums.length)return 0.5;
    lums.sort((a,b)=>a-b);
    return lums[lums.length>>1];
}

export function buildPbrCompanions(name,decoded){
    const {width,height,data}=decoded;
    const pixelCount=width*height;
    const nBuf=new Uint8Array(pixelCount*4);
    const sBuf=new Uint8Array(pixelCount*4);
    const frameH=(height>width&&height%width===0)?width:height;
    const frameCount=Math.floor(height/frameH);

    const material=classifyBlockMaterial(name);
    const prof=MATERIAL_PROFILES[material];
    const emissive=isEmissiveBlock(name);
    const fullEmitter=isFullFieldEmitter(name);
    const isOre=name.endsWith('_ore');
    const isRailOn=/^(activator|detector|powered)_rail_on$/.test(name);
    const isSubsurfaceCrystal=/(ice|amethyst|slime_block|honey_block)/.test(name);
    const isSnow=/^(snow|powder_snow)/.test(name);
    const strength=1.35;

    for(let f=0;f<frameCount;f++){
        const yBase=f*frameH;
        const medianLum=isOre?computeFrameMedianLum(data,width,frameH,yBase):0.5;

        const hAt=(x,ly)=>{
            const wx=((x%width)+width)%width;
            const wy=yBase+(((ly%frameH)+frameH)%frameH);
            const o=(wy*width+wx)*4;
            if(data[o+3]===0)return 0;
            return (0.299*data[o]+0.587*data[o+1]+0.114*data[o+2])/255;
        };

        for(let ly=0;ly<frameH;ly++){
            const y=yBase+ly;
            for(let x=0;x<width;x++){
                const o=(y*width+x)*4;
                const r=data[o],g=data[o+1],b=data[o+2],a=data[o+3];
                if(a===0){
                    nBuf[o]=128;nBuf[o+1]=128;nBuf[o+2]=255;nBuf[o+3]=0;
                    sBuf[o]=0;sBuf[o+1]=0;sBuf[o+2]=0;sBuf[o+3]=0;
                    continue;
                }

                const h=hAt(x,ly);
                const tl=hAt(x-1,ly-1),tc=hAt(x,ly-1),tr=hAt(x+1,ly-1);
                const ml=hAt(x-1,ly),mr=hAt(x+1,ly);
                const bl=hAt(x-1,ly+1),bc=hAt(x,ly+1),br=hAt(x+1,ly+1);

                const gx=(tr+2*mr+br)-(tl+2*ml+bl);
                const gy=(bl+2*bc+br)-(tl+2*tc+tr);
                let nx=-gx*strength,ny=-gy*strength,nz=1.0;
                const invLen=1/Math.hypot(nx,ny,nz);
                nx*=invLen;ny*=invLen;

                nBuf[o]=clamp((nx*0.5+0.5)*255);
                nBuf[o+1]=clamp((ny*0.5+0.5)*255);
                nBuf[o+2]=clamp((0.72+0.28*h)*255);
                nBuf[o+3]=clamp(64+191*h,1,255);

                const t=Math.min(1,Math.max(0,0.25+0.75*h));
                let sR=clamp(prof.rMin+(prof.rMax-prof.rMin)*t);
                let sG=prof.g;
                let sB=prof.b;

                if(material==='metal-copper'){
                    const oxidized=(g>=r*0.92&&b>=r*0.72)||g>r+8;
                    if(oxidized){
                        sR=clamp(70+30*t);
                        sG=12;
                        sB=25;
                    }
                }else if(material==='gem-crystal-glass'){
                    sG=clamp(22+16*t);
                    sB=isSubsurfaceCrystal?clamp(110+70*t):0;
                }else if(material==='polished-stone'){
                    sG=clamp(12+6*t);
                }else if(isSnow){
                    sR=70;
                    sB=175;
                }else if(isOre){
                    const maxC=Math.max(r,g,b),minC=Math.min(r,g,b);
                    const sat=maxC>0?(maxC-minC)/maxC:0;
                    const isVein=sat>0.22||(maxC-minC>24)||Math.abs(h-medianLum)>0.16;
                    if(isVein){
                        const metallicOre=/(iron|gold|copper)/.test(name);
                        sR=clamp((metallicOre?185:210)+30*t);
                        sG=/gold/.test(name)?231:/copper/.test(name)?234:/iron/.test(name)?230:34;
                        sB=0;
                    }
                }

                let sA=255;
                if(isRailOn){
                    if(name==='powered_rail_on'&&r>150&&g>115&&r-b>60&&r-g<=55){
                        sR=clamp(195+35*t);
                        sG=231;
                        sB=0;
                    }else if(r>125&&r-g>40&&r-b>55){
                        sR=clamp(80+50*t);
                        sG=14;
                        sB=16;
                        sA=Math.min(245,Math.max(120,Math.round(h*250)));
                    }else if(Math.abs(r-g)<25&&Math.abs(g-b)<25&&r>90){
                        sR=clamp(175+40*t);
                        sG=230;
                        sB=0;
                    }else if(r>g&&g>=b){
                        sR=clamp(65+20*t);
                        sG=8;
                        sB=28;
                    }
                }else if(emissive){
                    const warmGlow=name!=='jack_o_lantern'&&r>155&&r>g*1.95&&r>b*1.95;
                    const cyanGlow=b>155&&g>130&&r<120;
                    const violetGlow=r>125&&b>165&&g<115;
                    const lumThresh=name==='jack_o_lantern'?0.68:0.56;
                    const emits=fullEmitter
                        ?(h>0.32||warmGlow||cyanGlow||violetGlow)
                        :(h>lumThresh||warmGlow||cyanGlow||violetGlow);
                    if(emits){
                        sA=Math.min(254,Math.max(120,Math.round(h*250)));
                    }
                }

                sBuf[o]=sR;
                sBuf[o+1]=sG;
                sBuf[o+2]=sB;
                sBuf[o+3]=sA;
            }
        }
    }

    return {
        material,
        width,
        height,
        normalBytes:encodePNG(width,height,nBuf),
        specularBytes:encodePNG(width,height,sBuf)
    };
}

export function buildCorePbrAndLang({outDir=loadConfig().outDir,updateLang=false}={}){
    const lineage={};
    let normalCount=0;
    let specularCount=0;

    // 1. Core English Localization
    const langRel='assets/minecraft/lang/en_us.json';
    const langDest=containedPath(outDir,langRel);
    const langMap=buildEnUsLangMap(outDir);
    const langKeys=Object.keys(langMap).length;
    let langWritten=0;
    if(!existsSync(langDest)||updateLang){
        mkdirSync(dirname(langDest),{recursive:true});
        writeFileSync(langDest,JSON.stringify(langMap,null,2)+'\n');
        lineage[langRel]={producer:'core-pbr-and-lang',recipe:'core-lang-en-us-v2'};
        const prodFile=join(outDir,'.producers.json');
        if(existsSync(prodFile)){
            const prods=JSON.parse(readFileSync(prodFile,'utf8'));
            prods[langRel]=lineage[langRel];
            writeFileSync(prodFile,JSON.stringify(prods,null,2)+'\n');
        }
        langWritten=1;
    }

    // 2. Material-Classified LabPBR 1.3 _n / _s Companions
    const blockDir=containedPath(outDir,'assets/minecraft/textures/block');
    if(existsSync(blockDir)){
        const files=readdirSync(blockDir)
            .filter(f=>f.endsWith('.png')&&!f.endsWith('_n.png')&&!f.endsWith('_s.png'))
            .sort((a,b)=>(a<b?-1:a>b?1:0));

        for(const f of files){
            const base=f.slice(0,-4);
            const nRel=`assets/minecraft/textures/block/${base}_n.png`;
            const sRel=`assets/minecraft/textures/block/${base}_s.png`;
            const nDest=containedPath(outDir,nRel);
            const sDest=containedPath(outDir,sRel);
            const needN=!existsSync(nDest);
            const needS=!existsSync(sDest);
            if(!needN&&!needS)continue;

            const decoded=decodePNG(readFileSync(join(blockDir,f)));
            const pbr=buildPbrCompanions(base,decoded);

            if(needN){
                writeFileSync(nDest,pbr.normalBytes);
                lineage[nRel]={producer:'core-pbr-and-lang',recipe:`labpbr-normal-${pbr.material}-v1`};
                normalCount++;
            }
            if(needS){
                writeFileSync(sDest,pbr.specularBytes);
                lineage[sRel]={producer:'core-pbr-and-lang',recipe:`labpbr-specular-${pbr.material}-v1`};
                specularCount++;
            }
        }
    }

    const count=langWritten+normalCount+specularCount;
    const receiptPath=join(repoRoot,'work/mega-wave-20261226/result-core-pbr-and-lang.json');
    mkdirSync(dirname(receiptPath),{recursive:true});
    writeFileSync(receiptPath,JSON.stringify({
        shard:'core-pbr-and-lang',
        count,
        langKeys,
        normalCount,
        specularCount,
        lineage
    },null,2)+'\n');

    return {shard:'core-pbr-and-lang',count,langKeys,normalCount,specularCount,receiptPath};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const res=buildCorePbrAndLang({updateLang:process.argv.includes('--update-lang')});
    console.log(JSON.stringify(res));
}
