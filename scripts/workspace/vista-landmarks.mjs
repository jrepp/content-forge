// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Hand-placed features for the native review footprints. Smaller and larger
// procedural resizes continue to use the common terrain recipe.
export function placeVistaLandmark(id, span, placements) {
    const cells = new Map(placements.filter(p=>p.kind==='block').map(p=>[p.pos.join(),p]));
    function set(x,y,z,name,properties) {
        const pos=[x,y,z];
        const block={pos,kind:'block',id:name.includes(':')?name:'minecraft:'+name,
            role:/lantern|froglight|shroomlight/.test(name)?'light':'trim',
            ...(properties?{properties}:{}),...(y>=7?{cutawayHide:true}:{})};
        const existing=cells.get(pos.join());
        if (existing) {
            delete existing.properties;
            delete existing.cutawayHide;
            Object.assign(existing,block);
        } else {
            cells.set(pos.join(),block);
            placements.push(block);
        }
    }
    const pier=(x,z,base,top,name)=>{
        for(let y=base;y<=top;y++) set(x,y,z,name);
    };
    const slab=(x,y,z,name,type='bottom')=>set(x,y,z,name+'_slab',{type});
    if(span===16 && id==='corner-vista-cherry-bamboo-valley') {
        // Swept tiled roof over the tea terrace. The lower eaves lift at each corner.
        pier(7,7,4,7,'cherry_log');
        for(let x=6;x<=12;x++) for(let z=6;z<=12;z++){
            const dx=Math.abs(x-9),dz=Math.abs(z-9),ring=Math.max(dx,dz);
            if(ring===3) slab(x,8,z,'dark_prismarine',Math.min(dx,dz)===3?'top':'bottom');
            if(ring===2) set(x,8,z,'cherry_planks');
            if(ring===1) slab(x,9,z,'dark_prismarine');
        }
        set(9,9,9,'dark_prismarine');
        slab(9,10,9,'cherry');
        for(const [x,z,h] of [[1,5,3],[2,6,5],[1,6,4],[9,1,3],[10,1,5]]) {
            pier(x,z,2,h,'bamboo');
        }
    }
    if(span===16 && id==='corner-vista-lantern-road-millstream'){
        // Open-front half-timber mill. The gable faces the wheel race.
        for(const x of [7,11]) for(const z of [7,11]) pier(x,z,4,7,'lantern_road:oak_post');
        for(let y=5;y<=7;y++) for(let i=8;i<=10;i++){
            const panel=i===9&&y===6?'lantern_road:round_window':'lantern_road:lime_plaster';
            set(i,y,11,panel,{facing:'north'});
            set(11,y,i,panel,{facing:'west'});
        }
        for(let x=6;x<=12;x++){
            const rise=3-Math.abs(x-9);
            for(let z=6;z<=12;z++){
                if(rise===3) slab(x,10,z,'dark_oak');
                else set(x,7+rise,z,'spruce_stairs',{facing:x<9?'east':'west',half:'bottom',shape:'straight'});
            }
            if(rise>0) for(let y=7;y<7+rise;y++) {
                set(x,y,7,y===7?'dark_oak_log':'lantern_road:lime_plaster');
            }
        }
        set(9,8,7,'lantern_road:round_window',{facing:'north'});
        pier(11,10,7,11,'cobblestone');
        slab(11,12,10,'stone_brick');
        set(7,6,6,'lantern_road:brass_lantern');
        set(11,6,6,'lantern_road:brass_lantern');
    }
    if(span===16 && id==='corner-vista-seven-kettles-swamp'){
        // A flooded inlet with reed islands. Keep the bridge landing dry.
        for(let x=0;x<9;x++)for(let z=0;z<9;z++){
            if((x-1)**2+(z-3)**2>8 && (x-7)**2+(z-1)**2>5)continue;
            if(cells.get([x,2,z].join()))continue;
            set(x,1,z,'water');
            if((x*3+z*7)%5===0)set(x,2,z,'lily_pad');
        }
        for(const [x,z,h] of [[2,5,5],[1,4,4],[8,2,5],[7,2,3]]){
            set(x,1,z,'mud');
            pier(x,z,2,h,'sugar_cane');
        }
        // Drooping edge on a crooked lean-to, with a clear opening above the fire.
        for(let z=8;z<=12;z++)for(let x=6;x<=12;x++){
            if(x<9&&z<10)continue;
            const y=z<=9?9:8;
            slab(x,y,z,(x+z)%3===0?'spruce':'dark_oak',z%2?'top':'bottom');
            if(z===12 || (x===12&&z>=10))set(x,y+1,z,'moss_carpet');
        }
        pier(10,11,6,10,'cobbled_deepslate');
        set(10,11,11,'campfire',{facing:'north'});
        for(const [x,z] of [[6,10],[12,9],[9,8]])set(x,8,z,'hanging_roots');
    }
    if(span===12 && id==='corner-vista-lush-azalea-karst'){
        // Break the terrace skyline with a split geode, its mouth open to the spring.
        for(let x=4;x<=10;x++){
            const h=[5,7,8,9,8,7,6][x-4];
            pier(x,9,3,h-2,'calcite');
            set(x,h-1,9,'amethyst_block');
            set(x,h,9,'moss_block');
            set(x,h-2,8,'amethyst_block');
            set(x,h-2,7,'amethyst_cluster',{facing:'north'});
        }
        for(const [x,z,h] of [[9,8,6],[9,7,5],[9,6,4],[4,8,4]]) {
            pier(x,z,3,h,'calcite');
            set(x,h+1,z,'amethyst_cluster',{facing:'up'});
        }
        pier(6,8,4,6,'water');
        set(7,6,8,'ochre_froglight');
    }
    if(span===12 && id==='corner-vista-crimson-warped-clash'){
        // A basalt organ-pipe cliff divided by a narrow lava fall.
        for(const [x,z,h] of [[4,10,5],[5,10,8],[6,10,9],[6,9,7],[7,10,6],[8,10,8],[9,10,7],[10,9,6],[10,8,5]]){
            pier(x,z,3,h,'basalt');
            set(x,h,z,'polished_basalt');
        }
        pier(7,9,3,8,'lava');
        for(const [x,z,h] of [[0,4,3],[1,4,2],[9,1,3],[10,1,4]]) {
            pier(x,z,2,h,'blackstone');
            set(x,h+1,z,x<4?'crimson_fungus':'warped_fungus');
        }
    }
    if(span===12 && id==='corner-vista-ashen-winter-glacier'){
        // Ice pinnacles rise asymmetrically out of the rear moraine.
        for(const [x,z,h] of [[4,10,6],[5,10,8],[6,10,11],[6,9,8],[7,10,9],[7,9,6],[8,10,6],[10,7,7],[10,6,5]]) {
            pier(x,z,3,h-2,'blue_ice');
            pier(x,z,h-1,h,'packed_ice');
            set(x,h+1,z,'snow',{layers:'2'});
        }
        for(const [x,z,h] of [[1,5,3],[2,5,2],[8,1,3],[9,1,2]]) {
            pier(x,z,2,h,'packed_ice');
            set(x,h+1,z,'snow',{layers:'1'});
        }
    }
}
