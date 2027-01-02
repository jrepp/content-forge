// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// A sketch of the blocks around a game report, seen from the player's side. It shows where things are, not how they look:
// colors come from the name of a block, so nothing has to be loaded and blocks of unknown mods show as well.
const SceneBlocks=(()=>{
    const AIR=/^minecraft:(air|cave_air|void_air|light|barrier|structure_void)$/;
    // [words in the name without the mod, hue, saturation, lightness], first match wins
    const COLORS=[[/water/,212,70,50],[/lava|fire|magma/,22,90,52],[/glass|ice/,195,45,75],[/snow|quartz|calcite/,200,15,90],[/torch|lantern|glow|lamp/,45,90,62],
        [/leaves|vine|moss|sapling|fern|crop|wheat|lily/,110,38,36],[/dirt|farmland|podzol|mud/,26,38,34],[/grass/,98,40,42],[/sandstone|sand|end_stone/,46,48,70],
        [/stone_brick/,215,4,50],[/brick|terracotta/,14,42,45],[/oak|spruce|birch|jungle|acacia|cherry|mangrove|bamboo|plank|wood|log|chest|barrel|ladder/,34,42,46],[/gold/,46,85,58],
        [/diamond/,176,62,58],[/emerald/,145,62,46],[/copper/,18,55,52],[/netherrack|crimson/,0,45,32],[/obsidian|coal/,262,25,18],
        [/deepslate|basalt|blackstone/,230,6,28],[/iron|steel/,210,8,78],[/stone|andesite|gravel|furnace|bedrock|ore|concrete/,215,4,50]];
    const SMALL=/torch|flower|sapling|fern|short_grass|tall_grass|^grass$|button|lever|lantern|chain|candle|_bars|fence|_wall|rail$|redstone_wire|tulip|poppy|dandelion|orchid|mushroom$|sugar_cane|wheat|carrots|potatoes|_door|sign|ladder|vine/;
    const FLAT=/carpet|pressure_plate|rail$|redstone_wire|lily_pad|minecraft:snow\[/;

    function look(entry){
        const id=entry.split('[')[0],name=id.slice(id.indexOf(':')+1);
        let hash=7;for(const c of id)hash=(hash*31+c.charCodeAt(0))>>>0;
        const [,h,s,l]=COLORS.find(([words])=>words.test(name))||[null,hash%360,45,52];
        const slab=/_slab\[/.test(entry)&&!/type=double/.test(entry);
        const wide=!SMALL.test(name)||FLAT.test(entry);
        return {entry,air:AIR.test(id),h,s,l,clear:/water|glass|ice$/.test(name),pad:wide?0:.3,
            low:slab&&/type=top/.test(entry)?.5:0,high:FLAT.test(entry)?.1:slab&&!/type=top/.test(entry)?.5:SMALL.test(name)?.8:1};
    }

    // Everything the drawing needs: which of the four corners to look from, and the layer above which blocks are left out.
    function view(scene){
        const {blocks,target,player}=scene,[w,h,d]=blocks.size,[fx,fy,fz]=blocks.from;
        const kinds=blocks.palette.map(look),at=(x,y,z)=>x<0||y<0||z<0||x>=w||y>=h||z>=d?null:kinds[blocks.data[(y*d+z)*w+x]];
        const spot=target?.type==='block'&&target.position?target.position.map((n,i)=>Math.floor(n)-blocks.from[i]):null;
        const eye=player?.eye||player?.position,middle=[fx+w/2,0,fz+d/2],aim=target?.position?[target.position[0]+.5,0,target.position[2]+.5]:middle;
        const side=eye?[eye[0]<aim[0]?-1:1,eye[2]<aim[2]?-1:1]:[1,1];
        const full=k=>k&&!k.air&&!k.clear&&!k.pad&&k.low===0&&k.high===1;
        let top=h;
        if(spot&&at(...spot))for(let i=1;i<9;i++)if(full(at(spot[0]+i*side[0],spot[1]+i,spot[2]+i*side[1]))){top=spot[1]+1;break;}
        return {w,h,d,at,full,spot,side,top,fy};
    }

    function svg(scene,top){
        const v=view(scene),{w,h,d,at,full,spot,side:[sx,sz]}=v,limit=top??v.top;
        // Right is (sz, -sx) and the depth towards the eye is (sx, sz), so the place is turned and never mirrored.
        const point=(x,y,z)=>[((sz*x-sx*z)*10).toFixed(1),((sx*x+sz*z)*5-y*10).toFixed(1)];
        const box=(x,y,z,k)=>{
            const a=k.pad,lo=y+k.low,hi=y+k.high,x0=x+a,x1=x+1-a,z0=z+a,z1=z+1-a,px=sx>0?x1:x0,pz=sz>0?z1:z0;
            return {top:[[x0,hi,z0],[x1,hi,z0],[x1,hi,z1],[x0,hi,z1]],x:[[px,lo,z0],[px,lo,z1],[px,hi,z1],[px,hi,z0]],z:[[x0,lo,pz],[x1,lo,pz],[x1,hi,pz],[x0,hi,pz]]};
        };
        const path=corners=>corners.map(c=>point(...c).join()).join(' ');
        const cells=[];
        for(let y=0;y<Math.min(h,limit);y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){const k=at(x,y,z);if(!k.air)cells.push([sx*x+sz*z+y,x,y,z,k]);}
        cells.sort((a,b)=>a[0]-b[0]);
        let out='';
        for(const [,x,y,z,k] of cells){
            const whole=!k.pad&&k.low===0&&k.high===1,same=n=>n&&(full(n)||n.entry===k.entry&&k.clear);
            const f=box(x,y,z,k),hide={top:whole&&y+1<limit&&same(at(x,y+1,z)),x:whole&&same(at(x+sx,y,z)),z:whole&&same(at(x,y,z+sz))};
            const faces=[['x',.68],['z',.84],['top',1]].filter(([n])=>!hide[n]);
            if(faces.length)out+=`<g><title>${esc(k.entry)}</title>${faces.map(([n,shade])=>`<polygon points="${path(f[n])}" fill="hsl(${k.h} ${k.s}% ${Math.round(k.l*shade)}%)"${k.clear?' fill-opacity=".45"':''}/>`).join('')}</g>`;
        }
        if(spot&&spot[1]<limit){
            const k=at(...spot),f=box(...spot,k&&!k.air?k:{pad:0,low:0,high:1});
            out+=`<g class="scene-target">${Object.values(f).map(c=>`<polygon points="${path(c)}"/>`).join('')}</g>`;
        }
        const [fx,fy,fz]=scene.blocks.from;
        for(const e of scene.entities||[]){
            const p=[e.position[0]-fx,e.position[1]-fy,e.position[2]-fz];
            if(p[0]<0||p[2]<0||p[0]>w||p[2]>d||p[1]<0||p[1]>=limit)continue;
            const [cx,cy]=point(p[0],p[1]+.5,p[2]);
            out+=`<circle class="scene-entity" cx="${cx}" cy="${cy}" r="3.5"><title>${esc(e.id)}</title></circle>`;
        }
        // The frame is the whole room, so that it stays still when layers are taken away.
        const all=[0,w].flatMap(x=>[0,h].flatMap(y=>[0,d].map(z=>point(x,y,z).map(Number)))),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
        const x0=Math.min(...xs)-4,y0=Math.min(...ys)-4;
        return `<svg viewBox="${x0} ${y0} ${Math.max(...xs)-x0+4} ${Math.max(...ys)-y0+4}" role="img" aria-label="Blocks around the report, seen from the player's side">${out}</svg>`;
    }

    const cuts=new Map();
    function html(key,scene){
        if(!scene?.blocks)return '';
        const v=view(scene),top=cuts.get(key)??v.top;
        return `<figure class="scene-blocks" data-scene="${esc(key)}"><div>${svg(scene,top)}</div>
            <figcaption><label>Show up to height <output>${v.fy+top-1}</output> <input type="range" min="1" max="${v.h}" value="${top}"></label>
            <small>A sketch of the place, not its textures. ${v.spot?'The target has an outline. ':''}Point at a block for its name.</small></figcaption></figure>`;
    }
    function bind(panel,find){
        panel.querySelectorAll('[data-scene]').forEach(figure=>figure.querySelector('input').oninput=event=>{
            const scene=find(figure.dataset.scene),top=Number(event.target.value);if(!scene)return;
            cuts.set(figure.dataset.scene,top);
            figure.querySelector('output').textContent=scene.blocks.from[1]+top-1;
            figure.querySelector('div').innerHTML=svg(scene,top);
        });
    }
    return {html,svg,view,bind};
})();
