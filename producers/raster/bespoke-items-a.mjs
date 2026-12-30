// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke 16x16 pixel-art item sprite generator for placeholder shard "items-a".
import {pathToFileURL} from 'node:url';
import {
    DYE_PALETTE,
    loadShardTargets,
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb,
    writeShardOutputs
} from './pixel-canvas.mjs';

const SHARD_FILE='work/placeholder-shards/shard-2-items-a.json';

function basenameOf(target){
    const name=target.split('/').pop()||'';
    return name.replace(/\.png$/i,'');
}

function drawGrid(canvas,rows,palette,ox=0,oy=0){
    for(let y=0;y<rows.length;y++){
        const row=rows[y];
        for(let x=0;x<row.length;x++){
            const ch=row[x];
            if(ch==='.'||ch===' ')continue;
            const col=palette[ch];
            if(!col)continue;
            if(col.length===4){
                canvas.put(ox+x,oy+y,[col[0],col[1],col[2]],col[3]);
            }else{
                canvas.put(ox+x,oy+y,col,255);
            }
        }
    }
}

function rgbLuminance([r,g,b]){
    return 0.2126*r+0.7152*g+0.0722*b;
}

function makeDyeRamp(dye){
    const lum=rgbLuminance(dye);
    if(lum<70){
        return {
            hi:mixRgb(dye,[255,255,255],0.26),
            top:mixRgb(dye,[255,255,255],0.14),
            mid:mixRgb(dye,[255,255,255],0.06),
            side:dye,
            dark:shadeRgb(dye,-14),
            deep:shadeRgb(dye,-20),
            out:[14,15,18]
        };
    }
    const clampMin=([r,g,b],floor=14)=>[Math.max(floor,r),Math.max(floor,g),Math.max(floor,b)];
    return {
        hi:shadeRgb(dye,42),
        top:shadeRgb(dye,22),
        mid:dye,
        side:shadeRgb(dye,-24),
        dark:shadeRgb(dye,-44),
        deep:shadeRgb(dye,-58),
        out:clampMin(shadeRgb(dye,-76),16)
    };
}

const SHERD_BASE=[
    '................',
    '....OOOOO.OOO...',
    '...OHHHHHHOHO...',
    '..OHBBBBBBBBHO..',
    '..OBBBBBBBBBBS..',
    '.OHBBBBBBBBBBBO.',
    '.OBBBBBBBBBBBBS.',
    '.OBBBBBBBBBBBBS.',
    '..OBBBBBBBBBBS..',
    '.OHBBBBBBBBBBBO.',
    '.OBBBBBBBBBBBBS.',
    '.OBBBBBBBBBBBBO.',
    '..OSBBBBBBBBBS..',
    '...OSSSSSSSSO...',
    '....OOOO.OOO....',
    '................'
];

const SHERD_MOTIFS={
    angler:[
        '......II..',
        '.....ICCI.',
        '......II..',
        '......IC..',
        '..I...IC..',
        '.ICI..IC..',
        '.ICI..IC..',
        '..ICIIIC..',
        '...ICCI...',
        '....II....'
    ],
    archer:[
        '...II.....',
        '..ICCI....',
        '.ICI.I....',
        '.IC..I.I..',
        'IICCCIIICI',
        '.IC..I.I..',
        '.ICI.I....',
        '..ICCI....',
        '...II.....',
        '..........'
    ],
    arms_up:[
        '.I..II..I.',
        '.ICICCIICI',
        '..ICIIICI.',
        '...ICCI...',
        '...ICCI...',
        '...ICCI...',
        '..IC..CI..',
        '..IC..CI..',
        '.ICI..ICI.',
        '..........'
    ],
    blade:[
        '....II....',
        '...ICCI...',
        '...ICCI...',
        '...ICCI...',
        '...ICCI...',
        '.IIICCIII.',
        '.ICCCCCCI.',
        '....II....',
        '...ICCI...',
        '..........'
    ],
    brewer:[
        '...IIII...',
        '...ICCI...',
        '....II....',
        '...ICCI...',
        '..ICCCCI..',
        '.ICCCCCCI.',
        '.ICIICCCI.',
        '.ICCCCCCI.',
        '..ICCCCI..',
        '...IIII...'
    ],
    burn:[
        '....II....',
        '...ICI.I..',
        '..ICCIICI.',
        '.IICCIICI.',
        '.ICCCICCI.',
        '.ICCCCCCI.',
        '.ICCCCCCI.',
        '..ICCCCI..',
        '...IIII...',
        '..........'
    ],
    danger:[
        '.CCC..CCC.',
        '.III..III.',
        '.III..III.',
        '...IIII...',
        '..ICCCCI..',
        '..IC..CI..',
        '.IIC..CII.',
        '.ICI..ICI.',
        '..........',
        '..........'
    ],
    explorer:[
        '....II....',
        '...ICCI...',
        '...ICCI...',
        '.IIICCIII.',
        'ICCCICCCCI',
        '.IIICCIII.',
        '...ICCI...',
        '...ICCI...',
        '....II....',
        '..........'
    ],
    friend:[
        '....II....',
        '...ICCI...',
        '....II....',
        '.II....II.',
        '.ICI..ICI.',
        '.IIICCIII.',
        '.ICI..ICI.',
        '.II....II.',
        '..........',
        '..........'
    ],
    heart:[
        '.III..III.',
        'ICCCIICCCI',
        'ICCCCCCCCI',
        'ICCCCCCCCI',
        '.ICCCCCCI.',
        '..ICCCCI..',
        '...ICCI...',
        '....II....',
        '..........',
        '..........'
    ],
    heartbreak:[
        '.III..III.',
        'ICCCII.CCI',
        'ICCC.IICCI',
        'ICCI.ICCCI',
        '.ICCI.CCI.',
        '..IC.ICCI.',
        '...I..CI..',
        '...I..I...',
        '..........',
        '..........'
    ],
    howl:[
        '.II..II...',
        '.ICI.ICI..',
        '.ICCCCCI..',
        '.ICCICCCII',
        '.ICCCCI...',
        '.ICCCCIII.',
        '.ICCCCI...',
        '..ICCCI...',
        '..IIIII...',
        '..........'
    ]
};

function renderPotterySherd(motif,rng){
    const canvas=makeCanvas(16,16);
    const palette={
        O:[78,40,24],
        S:[112,58,36],
        B:[156,88,56],
        H:[188,114,76]
    };
    drawGrid(canvas,SHERD_BASE,palette);
    // Subtle deterministic clay grain on base terracotta pixels before carving motif
    for(let y=2;y<=13;y++){
        for(let x=2;x<=13;x++){
            const [r,g,b,a]=canvas.get(x,y);
            if(a===0)continue;
            if(r===156&&g===88&&b===56){
                const d=Math.round((rng()-0.5)*10);
                canvas.put(x,y,shadeRgb([156,88,56],d));
            }
        }
    }
    const grid=SHERD_MOTIFS[motif];
    if(!grid)throw new Error(`Unknown pottery sherd motif: ${motif}`);
    drawGrid(canvas,grid,{
        I:[74,36,20],
        C:[200,144,92]
    },3,3);
    return canvas.toPNG();
}

const BED_GRID=[
    '................',
    '....OO..........',
    '...OHWO.........',
    '..OHWWO.........',
    '.OHWWPPKK.......',
    '.OWwPPPPBKK.....',
    '.OWWqpPPBLLKK...',
    '.OWwWqBBBBLLKK..',
    '.OWO.OSSBBBBLLK.',
    '.OwO..OSSBBBBBK.',
    '.OO....OSSBBSSK.',
    '........OSSSSWK.',
    '.........OODDWK.',
    '..........OOWWO.',
    '...........OwO..',
    '................'
];

function renderBed(colorName){
    const dye=DYE_PALETTE[colorName];
    if(!dye)throw new Error(`Unknown bed dye color: ${colorName}`);
    const ramp=makeDyeRamp(dye);
    const canvas=makeCanvas(16,16);
    drawGrid(canvas,BED_GRID,{
        O:[42,28,16],
        W:[154,112,62],
        w:[106,74,38],
        H:[186,142,86],
        P:[236,240,244],
        p:[194,202,212],
        q:[128,136,148],
        B:ramp.mid,
        L:ramp.hi,
        S:ramp.side,
        D:ramp.dark,
        K:ramp.out
    });
    return canvas.toPNG();
}

function addSpriteOutline(c,outlineRgb){
    const {width,height}=c;
    const toOutline=[];
    for(let y=0;y<height;y++){
        for(let x=0;x<width;x++){
            if(c.get(x,y)[3]!==0)continue;
            const n=[
                c.get(x-1,y)[3],
                c.get(x+1,y)[3],
                c.get(x,y-1)[3],
                c.get(x,y+1)[3]
            ];
            if(n.some(a=>a>0))toOutline.push([x,y]);
        }
    }
    for(const [x,y] of toOutline)c.put(x,y,outlineRgb,255);
}

function renderShulkerBox(colorName){
    const c=makeCanvas(16,16);
    const base=colorName?DYE_PALETTE[colorName]:[146,102,148];
    if(!base)throw new Error(`Unknown shulker box dye color: ${colorName}`);

    const topFace=mixRgb(base,[255,255,255],0.24);
    const topRim=mixRgb(base,[255,255,255],0.42);
    const leftFace=base;
    const rightFace=shadeRgb(base,-26);
    const seamDark=mixRgb(shadeRgb(base,-80),[24,16,28],0.45);
    const lowerLeft=shadeRgb(base,-18);
    const lowerRight=shadeRgb(base,-44);
    const outline=mixRgb(shadeRgb(base,-98),[22,16,26],0.45);

    // Top isometric lid diamond (y: 2..6, x: 2..13)
    const lidRows=[
        [6,9],
        [4,11],
        [2,13],
        [2,13],
        [4,11]
    ];
    for(let i=0;i<lidRows.length;i++){
        const y=2+i;
        const [x0,x1]=lidRows[i];
        for(let x=x0;x<=x1;x++){
            c.put(x,y,y===2||x===x0?topRim:topFace);
        }
    }
    // Center clasp seal on top lid
    c.boxOutline(6,3,4,3,shadeRgb(base,-22));
    c.put(7,4,topRim);
    c.put(8,4,topRim);

    // Upper shell walls (y: 6..9)
    for(let y=6;y<=9;y++){
        for(let x=2;x<=13;x++){
            if(y===6&&x>=4&&x<=11)continue;
            const isLeft=x<8;
            c.put(x,y,isLeft?leftFace:rightFace);
        }
    }
    // Front vertical ridge on upper lid
    c.put(7,6,topRim);
    c.put(8,6,topRim);
    c.put(7,7,mixRgb(leftFace,topRim,0.35));
    c.put(8,7,mixRgb(rightFace,topRim,0.35));

    // Serrated / crenellated mid-shell overlap seam (y: 8..9)
    for(let x=2;x<=13;x++){
        const tooth=(x%2===0);
        c.put(x,tooth?9:8,seamDark);
        if(tooth){
            c.put(x,8,x<8?leftFace:rightFace);
        }else{
            c.put(x,9,x<8?lowerLeft:lowerRight);
        }
    }

    // Lower shell walls (y: 10..13), slightly tapered bottom
    for(let y=10;y<=13;y++){
        const inset=y===13?4:3;
        for(let x=inset;x<=15-inset;x++){
            let rgb=x<8?lowerLeft:lowerRight;
            if(y===13)rgb=seamDark;
            c.put(x,y,rgb);
        }
    }
    c.put(7,13,seamDark);
    c.put(8,13,seamDark);

    addSpriteOutline(c,outline);
    return c.toPNG();
}

const SCROLL_BASE=[
    '................',
    '...OOOOOOOOOO...',
    '..OrrrrrrrrRRO..',
    '..OssssssssssO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '...OLPPPPPPPSO..',
    '..OssssssssssO..',
    '..ORrrrrrrrRRO..',
    '...OOOOOOOOOO...',
    '................'
];

const BANNER_EMBLEMS={
    creeper:[
        '........',
        '.II..II.',
        '.II..II.',
        '...II...',
        '..IIII..',
        '..IIII..',
        '..I..I..',
        '........'
    ],
    flower:[
        '...II...',
        '.I.II.I.',
        '..I..I..',
        'II.II.II',
        '..I..I..',
        '.I.II.I.',
        '...II...',
        '........'
    ],
    globe:[
        '..IIII..',
        '.I.II.I.',
        'I..II..I',
        'IIIIIIII',
        'I..II..I',
        '.I.II.I.',
        '..IIII..',
        '........'
    ]
};

function renderBannerPattern(patternName){
    const emblem=BANNER_EMBLEMS[patternName];
    if(!emblem)throw new Error(`Unknown banner pattern: ${patternName}`);
    const canvas=makeCanvas(16,16);
    drawGrid(canvas,SCROLL_BASE,{
        O:[84,58,34],
        R:[168,138,92],
        r:[198,168,118],
        s:[126,98,58],
        P:[226,206,162],
        L:[242,226,186],
        S:[196,172,128]
    });
    drawGrid(canvas,emblem,{I:[54,38,24]},4,4);
    return canvas.toPNG();
}

const ITEM_SPRITES={
    bamboo_raft:{
        grid:[
            '................',
            '................',
            '.KKK............',
            '.KPWK...........',
            '.KWwKOOOOOOOOO..',
            '..KOWHtHNHtBBHO.',
            '..OGGGTGGGTGGGO.',
            '..OHHtHBNBBtBBO.',
            '.OGGGTGGGGTGGO..',
            '.OHHtHNBBtBBO...',
            '.OGGGTGGGGTOKK..',
            '.OBtHBNBtBOWPWK.',
            '.OGTGGGGTGOKWwK.',
            '.OBtBNBBtBOKKK..',
            '..OOOOOOOOO.....',
            '................'
        ],
        palette:{
            O:[56,48,20],
            H:[196,182,78],
            B:[156,144,54],
            G:[108,98,36],
            N:[92,68,28],
            T:[74,48,24],
            t:[108,74,38],
            K:[52,34,18],
            P:[182,134,72],
            W:[146,102,52],
            w:[106,70,34]
        }
    },
    bamboo_chest_raft:{
        grid:[
            '................',
            '.......CCC......',
            '.....CCUUUCC....',
            '.KKKCUUUUUuuC...',
            '.KPWCFUUuuRRCO..',
            '.KWKCcSSSrRRRHO.',
            '..KOCFFsFRRRCGO.',
            '..OHtCCFFCRRCBO.',
            '.OGGGTCDDDCTGGO.',
            '.OHHtHNDDtBBO...',
            '.OGGGTGGGGTOKK..',
            '.OBtHBNBtBOWPWK.',
            '.OGTGGGGTGOKWwK.',
            '.OBtBNBBtBOKKK..',
            '..OOOOOOOOO.....',
            '................'
        ],
        palette:{
            O:[56,48,20],
            H:[196,182,78],
            B:[156,144,54],
            G:[108,98,36],
            N:[92,68,28],
            T:[74,48,24],
            t:[108,74,38],
            D:[64,56,22],
            K:[52,34,18],
            P:[182,134,72],
            W:[146,102,52],
            w:[106,70,34],
            C:[46,30,14],
            U:[188,142,82],
            u:[164,118,64],
            F:[146,102,52],
            R:[114,76,36],
            c:[82,54,24],
            r:[68,44,20],
            S:[228,234,242],
            s:[148,156,168]
        }
    },
    brush:{
        grid:[
            '................',
            '.........OOOO...',
            '........OBBBBO..',
            '.......OBBBbBBO.',
            '......OBBbBBbBO.',
            '......OBbbBbBO..',
            '.....OcCbbbbO...',
            '....OcCCdOO.....',
            '...OCdCdO.......',
            '...OdwO.........',
            '..OWwO..........',
            '.OWwO...........',
            '.OwO............',
            '.OO.............',
            '................',
            '................'
        ],
        palette:{
            O:[52,34,22],
            W:[146,98,54],
            w:[106,68,34],
            C:[198,114,72],
            c:[234,152,104],
            d:[132,68,40],
            B:[234,224,196],
            b:[192,180,148]
        }
    },
    bundle:{
        grid:[
            '................',
            '.....OOOOOO.....',
            '....OhLLLLhO....',
            '.....OLssLO.....',
            '....OGGGGGGO....',
            '...OgLLLLLLgO...',
            '..OhLLLLLLLLsO..',
            '.OhLLLLhLLLLLsO.',
            '.OLLLLLLLLLLLsO.',
            '.OLLLLLLLLLLssO.',
            '.OLsLLLLLLLsssO.',
            '..OssssssssssO..',
            '...OssssssssO...',
            '....OOOOOOOO....',
            '................',
            '................'
        ],
        palette:{
            O:[62,38,22],
            L:[166,112,68],
            h:[198,142,92],
            s:[116,72,42],
            G:[218,174,68],
            g:[164,124,38]
        }
    },
    clock:{
        grid:[
            '................',
            '.....OOOOOO.....',
            '...OOHGGGGGOO...',
            '..OHGGDDDDGGSO..',
            '..OGGDDYYDDGGSO.',
            '.OHGDDYYYYDDGSO.',
            '.OGGDDDDDDDDGSO.',
            '.OGGPGGGGGPPGGS.',
            '.OGGNNNNNNNNGSO.',
            '.OSGNNMMNNNNGSO.',
            '..OGGNMMNNNGSO..',
            '..OSGNNNNNNGSO..',
            '...OOSGGGGSOO...',
            '.....OOOOOO.....',
            '................',
            '................'
        ],
        palette:{
            O:[86,58,14],
            G:[236,192,54],
            H:[252,232,124],
            S:[168,124,28],
            D:[86,168,242],
            Y:[254,226,68],
            N:[28,34,78],
            M:[226,232,248],
            P:[204,158,42]
        }
    },
    compass:{
        grid:[
            '................',
            '.....OOOOOO.....',
            '...OOHIIIIIOO...',
            '..OHIIDDDDIISO..',
            '..OIIDDRrDDIISO.',
            '.OHIDDDRRDDIISO.',
            '.OIIDDDRRDDIISO.',
            '.OIIDDDPPDDIISO.',
            '.OIIDDDWWDDIISO.',
            '.OSIDDDWWDDIISO.',
            '..OIIDDWWDDIISO.',
            '..OSIIDDDDIISO..',
            '...OOSIIIISOO...',
            '.....OOOOOO.....',
            '................',
            '................'
        ],
        palette:{
            O:[52,56,64],
            I:[192,198,208],
            H:[232,236,244],
            S:[118,124,136],
            D:[42,46,54],
            R:[222,48,42],
            r:[248,96,86],
            W:[228,232,240],
            P:[168,174,184]
        }
    },
    cocoa_beans:{
        grid:[
            '................',
            '......OOOO......',
            '....OOHBBBO.....',
            '...OHBBSSBOO....',
            '..OHBBSBBOO.....',
            '..OBBSBBBOOOO...',
            '..OBSSBBOHBBBO..',
            '...OBBBOOHBSBBO.',
            '....OOOOOBBSBBO.',
            '.......OBBSSBO..',
            '.......OBSSBBO..',
            '........OBBBO...',
            '.........OOO....',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[48,24,12],
            B:[132,74,42],
            H:[168,106,64],
            S:[86,46,24]
        }
    },
    crossbow:{
        grid:[
            '................',
            '......OOOO......',
            '.....OMMMmO.....',
            '....OMmS..MO....',
            '....Om.S..MMO...',
            '....O..S.WMmO...',
            '...O...SWWwMO...',
            '...O...SWw.MO...',
            '....O.SWG..MO...',
            '.....OWwSS.mO...',
            '....OWwO..SMO...',
            '...OWwO...OMO...',
            '..OWwO....OO....',
            '..OOO...........',
            '................',
            '................'
        ],
        palette:{
            O:[42,30,20],
            W:[146,98,52],
            w:[98,62,30],
            M:[176,184,194],
            m:[108,116,128],
            S:[222,226,232],
            G:[216,176,68]
        }
    },
    debug_stick:{
        grid:[
            '................',
            '..........PP....',
            '.........PEHP...',
            '........PEHHEP..',
            '........PEHHP...',
            '.......OWEEP....',
            '......OWwO......',
            '.....OWwO.......',
            '....OWwO........',
            '...OWwO.........',
            '..OWwO..........',
            '.OWwO...........',
            '.OwO............',
            '.OO.............',
            '................',
            '................'
        ],
        palette:{
            O:[48,28,24],
            W:[146,98,52],
            w:[102,64,30],
            E:[224,128,248],
            H:[250,206,255],
            P:[168,68,214]
        }
    },
    disc_fragment_5:{
        grid:[
            '................',
            '................',
            '......OOOO......',
            '....OOVvvVO.....',
            '...OVvvVVVCO....',
            '..OVvVVVVCHCO...',
            '..OVVVssVVCHO...',
            '...OVssCVVCO....',
            '...OOVCHCVVO....',
            '....OVCCHVVO....',
            '.....OVVvvVO....',
            '......OVVVO.....',
            '.......OOO......',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[18,20,26],
            V:[46,50,60],
            v:[68,74,88],
            s:[32,34,42],
            C:[42,204,198],
            H:[124,246,236]
        }
    },
    enchanted_golden_apple:{
        grid:[
            '................',
            '........WW......',
            '.......WWOLL....',
            '....MMOOWO.O....',
            '..MMGGGGGGMM....',
            '.MGGHHGGGGGGM...',
            '.MGHHHGGGGGGm...',
            '.MGGHHGGGGGGm...',
            '.MGGGGGGGGSSm...',
            '.mGGGGGGGSSSm...',
            '..mGGGGSSSSm....',
            '...mGGSSSSm.....',
            '....mOSSSm......',
            '.....OOOO.......',
            '................',
            '................'
        ],
        palette:{
            O:[96,62,16],
            M:[212,86,238],
            m:[172,54,206],
            G:[246,196,44],
            H:[255,248,168],
            S:[194,134,22],
            W:[118,76,36],
            L:[112,182,64]
        }
    },
    firework_rocket:{
        grid:[
            '................',
            '..........OO....',
            '.........ORrO...',
            '........ORRrO...',
            '.......ORRRrO...',
            '......OWWWRrO...',
            '.....ORRRWWwO...',
            '.....ORrRRWwO...',
            '......OWWWRRO...',
            '.....OTOWWWOO...',
            '....OTtO.OO.....',
            '...OTtO.........',
            '..OTtO..........',
            '..OOO...........',
            '................',
            '................'
        ],
        palette:{
            O:[52,32,30],
            R:[204,46,40],
            r:[236,94,82],
            W:[238,240,244],
            w:[192,196,204],
            T:[154,108,56],
            t:[108,72,34]
        }
    },
    firework_star:{
        grid:[
            '................',
            '................',
            '.......H........',
            '..H....S....H...',
            '...S..MSM..S....',
            '....SOOOOOOS....',
            '....OODddDOO....',
            '.HSMODDDDDOMSH..',
            '....OODDDDOO....',
            '....SOOOOOOS....',
            '...S..MSM..S....',
            '..H....S....H...',
            '.......H........',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[28,30,36],
            D:[52,54,62],
            d:[78,82,92],
            S:[192,198,210],
            H:[236,240,248],
            M:[132,138,150]
        }
    },
    glass_bottle:{
        grid:[
            '................',
            '......kkkk......',
            '......kCCk......',
            '.....OkkckO.....',
            '.....OHGGHO.....',
            '......OGgO......',
            '.....OGGGgO.....',
            '....OHGGGGgO....',
            '...OHGGGGGGgO...',
            '...OHGGGGGGgO...',
            '...OGGGGGGGgO...',
            '...OGGGGGgggO...',
            '....OggggggO....',
            '.....OOOOOO.....',
            '................',
            '................'
        ],
        palette:{
            O:[116,174,192],
            H:[226,248,255],
            G:[176,224,238,150],
            g:[136,194,214,175],
            C:[168,118,70],
            c:[118,78,42],
            k:[76,48,24]
        }
    },
    glow_berries:{
        grid:[
            '................',
            '......OOOO......',
            '.....OVvvVO.....',
            '......OVVO.OO...',
            '....OOOVVOVvVO..',
            '...ObBBOOVVVO...',
            '..ObBHHBbVV.....',
            '..ObBHHBbObBBO..',
            '...ObSSbObBHHBO.',
            '....OOO..ObSSbO.',
            '.....OVbBBOOO...',
            '.....ObBHHbO....',
            '......ObSSbO....',
            '.......OOO......',
            '................',
            '................'
        ],
        palette:{
            O:[42,68,24],
            V:[78,146,48],
            v:[112,184,68],
            B:[248,162,42],
            H:[255,236,134],
            S:[198,96,24],
            b:[142,62,16]
        }
    },
    item_frame:{
        grid:[
            '................',
            '.OOOOOOOOOOOOOO.',
            '.OHHHHHHHHHHHWO.',
            '.OHWWWWWWWWWWSO.',
            '.OHWllllllllWSO.',
            '.OHWlLLLLLLlWSO.',
            '.OHWlLLhhLLlWSO.',
            '.OHWlLhLLhLlWSO.',
            '.OHWlLhLLhLlWSO.',
            '.OHWlLLhhLLlWSO.',
            '.OHWlLLLLLLlWSO.',
            '.OHWllllllllWSO.',
            '.OWSSSSSSSSSSSO.',
            '.OOOOOOOOOOOOOO.',
            '................',
            '................'
        ],
        palette:{
            O:[68,44,22],
            W:[156,112,62],
            H:[188,144,86],
            S:[112,76,38],
            L:[164,102,62],
            l:[134,78,46],
            h:[186,122,78]
        }
    },
    glow_item_frame:{
        grid:[
            '................',
            '.OOOOOOOOOOOOOO.',
            '.OHHHHHHHHHHHWO.',
            '.OHWWWWWWWWWWSO.',
            '.OHWccccccccWSO.',
            '.OHWcCCCCCCcWSO.',
            '.OHWcCCGGCCcWSO.',
            '.OHWcCGCCGCcWSO.',
            '.OHWcCGCCGCcWSO.',
            '.OHWcCCGGCCcWSO.',
            '.OHWcCCCCCCcWSO.',
            '.OHWccccccccWSO.',
            '.OWSSSSSSSSSSSO.',
            '.OOOOOOOOOOOOOO.',
            '................',
            '................'
        ],
        palette:{
            O:[38,66,62],
            W:[138,134,96],
            H:[178,186,132],
            S:[94,96,66],
            C:[112,232,218],
            G:[246,224,118],
            c:[62,168,162]
        }
    },
    glowstone:{
        grid:[
            '................',
            '.......OO.......',
            '.....OOHHOO.....',
            '...OOHGGGGHOO...',
            '..OHGGHHGGGGHO..',
            '..OGGDGGGGSSSO..',
            '..OGHGSSGGSDDO..',
            '..OGGGSDSSGSSO..',
            '..OSGGSDDSSDSO..',
            '..ODSSSDDSSDSO..',
            '..OSSDDDDSSSSO..',
            '...OOSDDDDSSO...',
            '.....OODDOO.....',
            '.......OO.......',
            '................',
            '................'
        ],
        palette:{
            O:[84,48,16],
            H:[255,242,158],
            G:[248,202,82],
            S:[202,136,42],
            D:[136,78,26]
        }
    },
    grass_block:{
        grid:[
            '................',
            '.......OO.......',
            '.....OOHHOO.....',
            '...OOHGGGGHOO...',
            '..OHGGGGGGGGHO..',
            '..OGGHGGGGggGO..',
            '..OGGGGGggDDgO..',
            '..OGDDggDDddDO..',
            '..ODPDdDDddddO..',
            '..ODDDdDdPdddO..',
            '..ODPdDdDddddO..',
            '...OODdDdddOO...',
            '.....OODDOO.....',
            '.......OO.......',
            '................',
            '................'
        ],
        palette:{
            O:[38,32,22],
            G:[112,178,62],
            H:[142,208,84],
            g:[82,138,44],
            D:[136,94,58],
            d:[104,68,40],
            P:[162,118,76]
        }
    },
    host_armor_trim_smithing_template:{
        grid:[
            '................',
            '....OOOOOOOO....',
            '...OHHHHHHHSO...',
            '..OHSTTTTTTSDO..',
            '..OHSTGGGGTSDO..',
            '..OHSTSSSSSSDO..',
            '..OHSSSTTTSSDO..',
            '..OHSSTGGGTSSO..',
            '..OHSSSTTTSSDO..',
            '..OHSSSSSSSSDO..',
            '..OHSTGGGGTSDO..',
            '..OHSTTTTTTSDO..',
            '...ODDDDDDDDO...',
            '....OOOOOOOO....',
            '................',
            '................'
        ],
        palette:{
            O:[52,42,38],
            S:[144,122,108],
            H:[174,150,134],
            D:[102,84,74],
            T:[56,178,168],
            G:[228,186,82]
        }
    },
    lead:{
        grid:[
            '................',
            '................',
            '.......OOOO.....',
            '......OHRRRO....',
            '.....ORROORRO...',
            '.....ORO..ORO...',
            '....ORRO..ORRO..',
            '...ORSO..ORSO...',
            '..OMmORRORSO....',
            '..OMmMMRSSO.....',
            '...OOMmSSO......',
            '.....OOOO.......',
            '................',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[58,38,18],
            R:[162,118,66],
            H:[196,150,92],
            S:[112,76,40],
            M:[186,192,202],
            m:[116,122,132]
        }
    },
    leather_helmet:{
        grid:[
            '................',
            '................',
            '....OOOOOOOO....',
            '...OHHLLLLMMO...',
            '..OHLLLLLMMMMO..',
            '..OLLLMMMMMMMO..',
            '..OLTTTTTTTTMO..',
            '..OLLOO..OOMMO..',
            '..OLMO....OMSO..',
            '..OLMO....OMSO..',
            '..OMSO....OSSO..',
            '...OO......OO...',
            '................',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[72,58,48],
            H:[224,212,198],
            L:[198,184,168],
            M:[166,152,136],
            S:[128,114,100],
            T:[216,192,138]
        }
    },
    leather_chestplate:{
        grid:[
            '................',
            '..OOO......OOO..',
            '.OHLLO....OMMMO.',
            '.OHLLLOOOOMMMMO.',
            '.OLLLMMMMMMMSMO.',
            '.OMSOOLMMSOOSSO.',
            '..OO.OLMMSO.OO..',
            '.....OLMMSO.....',
            '.....OLMMSO.....',
            '.....OTTTTO.....',
            '.....OLMMSO.....',
            '.....OMMSSO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette:{
            O:[72,58,48],
            H:[224,212,198],
            L:[198,184,168],
            M:[166,152,136],
            S:[128,114,100],
            T:[216,192,138]
        }
    },
    leather_leggings:{
        grid:[
            '................',
            '...OOOOOOOOOO...',
            '...OTTTTTTTTO...',
            '...OHLLMMMMMO...',
            '...OLLMMMMMSO...',
            '...OLLMOOMMSO...',
            '...OLMO..OMSO...',
            '...OLMO..OMSO...',
            '...OLMO..OMSO...',
            '...OLMO..OMSO...',
            '...OMSO..OSSO...',
            '...OMSO..OSSO...',
            '...OSSO..OSSO...',
            '....OO....OO....',
            '................',
            '................'
        ],
        palette:{
            O:[72,58,48],
            H:[224,212,198],
            L:[198,184,168],
            M:[166,152,136],
            S:[128,114,100],
            T:[216,192,138]
        }
    },
    leather_boots:{
        grid:[
            '................',
            '................',
            '................',
            '................',
            '..OOOO....OOOO..',
            '..OTTO....OTTO..',
            '..OHLO....OMMO..',
            '..OLLO....OMMO..',
            '..OLMO....OMSO..',
            '.OHLMO....OMSSO.',
            '.OLLMOO..OOMSSO.',
            '.OSSSSO..OSSSSO.',
            '.OOOOOO..OOOOOO.',
            '................',
            '................',
            '................'
        ],
        palette:{
            O:[72,58,48],
            H:[224,212,198],
            L:[198,184,168],
            M:[166,152,136],
            S:[128,114,100],
            T:[216,192,138]
        }
    }
};

function renderIndividualItem(name){
    const spec=ITEM_SPRITES[name];
    if(!spec)throw new Error(`No bespoke sprite definition for item: ${name}`);
    const canvas=makeCanvas(16,16);
    drawGrid(canvas,spec.grid,spec.palette);
    return canvas.toPNG();
}

function renderTarget(target){
    const name=basenameOf(target);
    const rng=makeRng(target);

    if(name.endsWith('_pottery_sherd')){
        const motif=name.slice(0,-'_pottery_sherd'.length);
        return {target,recipe:'pottery-sherd-v1',bytes:renderPotterySherd(motif,rng)};
    }
    if(name.endsWith('_bed')){
        const color=name.slice(0,-'_bed'.length);
        return {target,recipe:'dyed-bed-item-v1',bytes:renderBed(color)};
    }
    if(name.endsWith('_shulker_box')){
        const color=name.slice(0,-'_shulker_box'.length);
        return {target,recipe:'dyed-shulker-item-v1',bytes:renderShulkerBox(color)};
    }
    if(name.endsWith('_banner_pattern')){
        const pattern=name.slice(0,-'_banner_pattern'.length);
        return {target,recipe:'banner-pattern-scroll-v1',bytes:renderBannerPattern(pattern)};
    }
    return {target,recipe:'bespoke-item-sprite-v1',bytes:renderIndividualItem(name)};
}

export function buildBespokeItemsA({outDir}={}){
    const targets=loadShardTargets(SHARD_FILE);
    const entries=targets.map(renderTarget);
    return writeShardOutputs({
        shard:'items-a',
        producer:'bespoke-raster',
        entries,
        ...(outDir?{outDir}:{})
    });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const result=buildBespokeItemsA();
    console.log(JSON.stringify(result));
}
