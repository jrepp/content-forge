// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Java Edition 1.20.4 linear random_spread. Keep the seed as a signed 64-bit
// integer all the way from the text field to the legacy 48-bit random stream.
export function candidate(seed,rx,rz,{spacing,separation,salt}) {
    const multiplier=25214903917n;
    const mixed=seed+BigInt(rx)*341873128712n+BigInt(rz)*132897987541n+BigInt(salt);
    let state=BigInt.asUintN(48,mixed^multiplier);
    function offset(){
        const bound=spacing-separation;
        for(;;){
            state=BigInt.asUintN(48,state*multiplier+11n);
            const bits=Number(state>>17n);
            if((bound&(bound-1))===0)return Math.floor(bound*bits/2147483648);
            const mod=bits%bound;
            if(bits-mod+bound-1<2147483648)return mod;
        }
    }
    return [rx*spacing+offset(),rz*spacing+offset()];
}

export function sample(rows,{seed,x,z}) {
    if(typeof seed!=='string'||!/^[-+]?\d{1,19}$/.test(seed)||BigInt.asIntN(64,BigInt(seed))!==BigInt(seed))
        throw Error('Enter a signed 64-bit decimal seed');
    if(![x,z].every(n=>Number.isInteger(n)&&Math.abs(n)<=1874940))throw Error('Enter a center in whole chunks within the world border');
    const points=[],radius=48;
    for(const {id,values,linear} of rows){
        if(!linear)continue;
        const {spacing,separation}=values;
        if(!Number.isInteger(spacing)||spacing<1||!Number.isInteger(separation)||separation<0||spacing<=separation)throw Error('Invalid spread rules for '+id);
        for(let i=Math.floor((x-radius)/spacing);i<=Math.floor((x+radius)/spacing);i++)
            for(let j=Math.floor((z-radius)/spacing);j<=Math.floor((z+radius)/spacing);j++){
                const [cx,cz]=candidate(BigInt(seed),i,j,values);
                if(Math.abs(cx-x)<=radius&&Math.abs(cz-z)<=radius)points.push({id,cx,cz});
                if(points.length>20000)throw Error('Too many candidates for this preview');
            }
    }
    return {points,x,z,radius};
}
