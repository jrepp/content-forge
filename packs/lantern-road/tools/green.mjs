// Generate a showcase datapack for an empty superflat preview world with grass at Y 63.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const root=process.argv[2],dir=join(root,'data/clover/functions');
mkdirSync(dir,{recursive:true});
writeFileSync(join(root,'pack.mcmeta'),JSON.stringify({pack:{pack_format:26,description:'Clover Downs preview'}}));
const save=(id,list)=>writeFileSync(join(dir,id+'.mcfunction'),list.join('\n')+'\n');
let seed=771;
const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const scene=[],cmd=s=>scene.push(s);
const set=(x,y,z,b)=>cmd('setblock '+[x,y,z,b].join(' '));
const fill=(...args)=>cmd('fill '+args.join(' '));
const tree=(x,y,z)=>cmd('place feature minecraft:oak '+[x,y,z].join(' '));
for(let i=0;i<24;i++){
    const a=i*Math.PI/12,r=54+roll()*16,x=Math.round(Math.sin(a)*r),z=Math.round(Math.cos(a)*r);
    const h=6+Math.floor(roll()*11),size=16+roll()*7;
    for(let n=0;n<h;n++){
        const rx=size*Math.sqrt(1-n/h),rz=rx*.79;
        for(let j=-Math.floor(rz);j<=rz;j++){
            const w=Math.floor(rx*Math.sqrt(1-(j/rz)**2));
            fill(x-w,64+n,z+j,x+w,64+n,z+j,'grass_block');
        }
    }
    tree(x,64+h,z);
}
for(let i=0;i<58;i++){
    const a=roll()*Math.PI*2,r=38+roll()*11;
    tree(Math.round(Math.sin(a)*r),64,Math.round(Math.cos(a)*r));
}
for(let i=0;i<2100;i++){
    const x=Math.round(roll()*80-40),z=Math.round(roll()*76-38);
    if(Math.abs(x)<7&&Math.abs(z)<12)continue;
    set(x,64,z,roll()<.76?'short_grass':['poppy','oxeye_daisy','dandelion','cornflower'][i%4]);
}
for(const [x,z,id,rotation='none'] of [[-8,5,'brackenbank_home'],[11,5,'copperkettle_inn'],[-32,5,'aldersluice_mill'],[-9,-29,'brackenbank_home','clockwise_90'],[10,-15,'brackenbank_home','counterclockwise_90']]){
    const width=id==='brackenbank_home'?14:20;
    if(rotation==='none')fill(x,64,z,x+width,64,z+16,'air');
    else fill(x<0?-25:10,64,-29,x<0?-9:26,64,-15,'air');
    cmd('place template lantern_road:'+id+' '+x+' 61 '+z+' '+rotation);
}
for(let z=-10;z<=35;z++){
    const x=-15+(z<5?Math.round(3*Math.sin((z-5)/7)):z>20?Math.round(3*Math.sin((z-20)/7)):0);
    if(z>=5&&z<=20)continue;
    fill(x-2,64,z,x+2,64,z,'air');
    fill(x-2,62,z,x+2,63,z,'water');
    if(z%3===0)set(x-3,64,z,'sugar_cane');
}
for(let x=-35;x<=34;x++)for(let z=-36;z<=5;z++){
    const cross=Math.abs(z+1)<=1,main=Math.abs(x-Math.round(1.4*Math.sin(z/6)))<=1;
    const plaza=x*x+z*z<30;
    if(!(main||cross||plaza||Math.abs(z+22)<=1&&Math.abs(x)<14||z>=0&&(Math.abs(x-21)<2||Math.abs(x+24)<2)))continue;
    set(x,64,z,'air');
    set(x,63,z,Math.abs(x)<=5&&Math.abs(z)<=2?'coarse_dirt':cross&&x>=-22&&x<=-14?'spruce_planks':roll()<.84?'dirt_path':'coarse_dirt');
}
for(const z of [-3,1])for(let x=-22;x<=-14;x++){
    set(x,64,z,'spruce_fence');
    if(x===-22||x===-14)set(x,65,z,'lantern');
}
for(const [x,z] of [[-9,3],[9,3],[15,-8],[-24,-9],[-8,-13],[8,-13],[6,21],[-9,19],[29,-12],[-29,-22],[24,-30]]){
    set(x,64,z,'air');tree(x,64,z);
}
for(const x of [-6,6])for(const z of [2,-5,-15]){
    set(x,64,z,'oak_fence');set(x,65,z,'oak_fence');set(x,66,z,'lantern');
}
for(const x of [10,22]){
    fill(x,64,-12,x+9,64,-5,'air');
    fill(x,63,-12,x+9,63,-5,'farmland[moisture=7]');
    set(x+4,63,-9,'water');
    fill(x,64,-12,x+9,64,-5,'wheat[age=7] replace air');
    fill(x,64,-4,x+9,64,-4,'oak_fence');
}
for(const x of [-1,1])for(let i=0;i<11;i++){
    const k=x*(4+i);
    if(i===5||i===6)continue;
    set(k,64,4,'flowering_azalea_leaves[persistent=true]');
    set(k,64,3,i%2?'oxeye_daisy':'poppy');
}
cmd('kill @e[type=minecraft:item,x=0,y=64,z=0,distance=..50]');
cmd('execute positioned 0 64 0 run lanternroad company');
cmd('function clover:portrait');
const portrait=[],travel=[];
for(const [i,id] of ['wizard','pip','clover','bramble','fen','rue','moss','lark'].entries()){
    const who='@e[type=lantern_road:'+id+',x=0,y=64,z=0,distance=..48,sort=nearest,limit=1]';
    const [x,z]=[[0,1],[-4.7,-.4],[-3.1,.3],[-1.6,0],[-.65,-1.5],[1.4,-.5],[3,.3],[4.7,-.4]][i];
    portrait.push('data merge entity '+who+' {NoAI:1b,PersistenceRequired:1b}','tp '+who+' '+x+' 64 '+z+' facing 0 65 -12');
    travel.push('data merge entity '+who+' {NoAI:0b}');
}
save('portrait',portrait);save('travel',travel);
save('generate_once',scene);
save('build',['execute unless data storage clover:preview built run function clover:generate_once','data modify storage clover:preview built set value 1b']);console.log(scene.length);
