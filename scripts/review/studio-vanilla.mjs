// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

const materials = {
    blue_ice:0x608ac8,packed_ice:0x96b9dc,snow_block:0xeaf1f4,snow:0xeaf1f4,
    obsidian:0x211c32,crying_obsidian:0x4d326e,basalt:0x474958,blackstone:0x292630,
    polished_blackstone_bricks:0x38323f,deepslate_tiles:0x292933,bone_block:0xd3ceb7,
    smooth_quartz:0xeae7dd,quartz_block:0xded9ce,calcite:0xc6c8ce,soul_lantern:0x39465a,
    bricks:0x995c4d,moss_block:0x56663b,azalea:0x58703e,flowering_azalea:0x865e77,
    polished_deepslate:0x47434c,dark_oak_wood:0x422c20,water:0x325461,dirt:0x805c41,
    grass_block:0x73824c,dark_oak_fence:0x493225,dark_oak_fence_gate:0x5f4433,
    hay_block:0xc39949,deepslate_bricks:0x35343b,cobbled_deepslate:0x46444a,
    polished_blackstone:0x352f37,stripped_dark_oak_wood:0x62432f,
    coarse_dirt:0x796450,gravel:0x918374,farmland:0x664b36,barrel:0x74543a,
    campfire:0x674534,flower_pot:0xa2664c,green_bed:0x778058,yellow_bed:0xc4a14c,
    wheat:0xc5a658,poppy:0xa45247,oxeye_daisy:0xdbd4b3,short_grass:0x788850,
};
const facings = ['north','east','south','west'];
const sides = ['north','south','east','west','up','down'];

// Bounded studio stand-ins for vanilla blocks whose game assets are unavailable.
export function renderVanillaState({Name,Properties={}},textures) {
    const id = Name.slice('minecraft:'.length);
    const material = Object.hasOwn(materials,id) ? materials[id] : null;
    if (material === null) throw Error('No studio material for '+Name);
    let yaw = 0;
    const box = (from,to,color=material,top=color) => {
        const faces = Object.fromEntries(sides.map(side=>{
            const shade = side==='up' ? top : color;
            const texture = 'studio:'+shade.toString(16);
            if (!textures.has(texture)) textures.set(texture,{
                width:1,height:1,data:[shade>>16,(shade>>8)&255,shade&255,255],
            });
            return [side,{texture,uv:[0,0,16,16]}];
        }));
        return {from,to,faces,apply:{y:yaw}};
    };
    if(id==='snow')return [box([0,0,0],[16,2*Number(Properties.layers??1),16])];
    if(id==='soul_lantern'){
        const y=Properties.hanging==='true'?5:0;
        return [box([5,y,5],[11,y+2,11]),box([5,y+2,5],[11,y+7,11],0x65f0f0),
            box([5,y+7,5],[11,y+9,11]),box([7,y+9,7],[9,y+11,9])];
    }
    if (id==='dark_oak_fence') {
        const parts=[box([6,0,6],[10,16,10])];
        for (const y of [6,12]) {
            if (Properties.east==='true'||Properties.west==='true')
                parts.push(box([Properties.west==='true'?0:7,y,7],[Properties.east==='true'?16:9,y+3,9]));
            if (Properties.north==='true'||Properties.south==='true')
                parts.push(box([7,y,Properties.north==='true'?0:7],[9,y+3,Properties.south==='true'?16:9]));
        }
        return parts;
    }
    if (id==='dark_oak_fence_gate') return [box([0,4,7],[16,15,9])];
    if (id.endsWith('azalea')) return [box([6,0,6],[10,8,10]),box([1,7,1],[15,16,15])];
    if (id==='grass_block') return [
        box([0,0,0],[16,14,16],materials.dirt),box([0,14,0],[16,16,16]),
    ];
    if (id==='water') return [box([0,0,0],[16,14,16])];
    if (id==='farmland') return [
        box([0,0,0],[16,14,16],materials.dirt),
        box([0,14,0],[16,14.75,16]),
        ...[1,5,9,13].map(x=>box([x,14.75,0],[x+2,15,16],0x795639)),
    ];
    if (id==='flower_pot') return [
        box([5,0,5],[11,5,11]),box([4.5,4.5,4.5],[11.5,6,11.5]),
        box([5.5,6,5.5],[10.5,6.25,10.5],0x584637),
    ];
    if (id==='short_grass') return [
        box([6,0,6],[7.5,6,7.5]),box([8,0,8],[9.25,9,9.25],0x91985d),
        box([9.5,0,5],[11,4.5,6.5]),box([5,0,10],[6.5,5.5,11.5]),
    ];
    if (id==='poppy'||id==='oxeye_daisy') return [
        box([7.5,0,7.5],[8.5,8,8.5],0x687a45),
        box([5,7,6],[11,8.5,10]),box([6,8.5,5],[10,9.25,11]),
        box([7,9.25,7],[9,9.75,9],id==='poppy'?0x6b4636:0xc3a15a),
    ];
    if (id==='wheat') {
        const height = 5 + Math.max(0,Math.min(7,Number(Properties.age)||0));
        return [[4,6],[7,10],[10,5],[12,11]].flatMap(([x,z])=>[
            box([x,0,z],[x+1,height-2,z+1],0x9c8b4c),
            box([x-.5,height-3,z-.5],[x+1.5,height,z+1.5]),
        ]);
    }
    yaw = Math.max(0,facings.indexOf(Properties.facing))*90;
    if (id.endsWith('_bed')) {
        const head=Properties.part==='head';
        return [
            box([0,3,0],[16,5,16],0x785637),
            box([0,5,0],[16,8,16],material,head?0xb7af90:material),
            ...[1,13].map(x=>box([x,0,head?1:13],[x+2,3,head?3:15],0x644b35)),
        ];
    }
    if (id==='barrel') return [
        box([.5,0,.5],[15.5,16,15.5]),box([0,2,0],[16,4,16],0x4f4638),
        box([0,12,0],[16,14,16],0x4f4638),box([2,2,-.25],[14,14,.5],0x8c6947),
        box([7,7,-.5],[9,9,-.25],0x514737),
    ];
    if (id==='campfire') return [
        box([2,0,4],[14,2,7]),box([2,0,9],[14,2,12]),
        box([4,2,2],[7,4,14],0x79573c),box([9,2,2],[12,4,14],0x79573c),
        ...(Properties.lit==='false'?[]:[
            box([5,4,5],[11,7,11],0xc86f3d),
            box([7,7,6],[10,10,10],0xe6aa59),box([8,10,7],[9.5,12,8.5],0xe8bc6a),
        ]),
    ];
    return [box([0,0,0],[16,16,16])];
}
