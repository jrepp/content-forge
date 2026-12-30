// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke pixel-art producer for core expansion shard-3-effects-paintings:
// 33 native 18x18 HUD mob effect icons (textures/mob_effect/*.png) and
// 31 native 1x framed canvas paintings (textures/painting/*.png).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb,
    writeExpansionOutputs
} from './pixel-canvas.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SHARD_FILE = 'work/core-expansion-20261226/shard-3-effects-paintings.json';

// ---------------------------------------------------------------------------
// Shared pixel-art helpers
// ---------------------------------------------------------------------------

function renderSprite18(rows, palette) {
    if (rows.length !== 18) {
        throw new Error(`Expected 18 rows in 18x18 sprite, got ${rows.length}`);
    }
    const c = makeCanvas(18, 18);
    for (let y = 0; y < 18; y++) {
        const row = rows[y];
        if (row.length !== 18) {
            throw new Error(`Row ${y} in 18x18 sprite has length ${row.length}, expected 18`);
        }
        for (let x = 0; x < 18; x++) {
            const ch = row[x];
            if (ch === '.') continue;
            const entry = palette[ch];
            if (!entry) {
                throw new Error(`Missing palette symbol '${ch}' in 18x18 sprite`);
            }
            if (entry.length === 4) {
                c.put(x, y, [entry[0], entry[1], entry[2]], entry[3]);
            } else {
                c.put(x, y, entry, 255);
            }
        }
    }
    return c.toPNG();
}

function renderSprite(width, height, rows, palette, ox = 0, oy = 0, targetCanvas = null) {
    const c = targetCanvas || makeCanvas(width, height);
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.') continue;
            const entry = palette[ch];
            if (!entry) {
                throw new Error(`Missing palette symbol '${ch}' in sprite`);
            }
            if (entry.length === 4) {
                c.put(ox + x, oy + y, [entry[0], entry[1], entry[2]], entry[3]);
            } else {
                c.put(ox + x, oy + y, entry, 255);
            }
        }
    }
    return c;
}

// ---------------------------------------------------------------------------
// Part A: 33 Native 18x18 HUD Status Effect Icons (hud-mob-effect-v1)
// ---------------------------------------------------------------------------

const MOB_EFFECT_SPRITES = {
    speed: {
        palette: {
            k: [14, 34, 48],
            d: [22, 114, 146],
            c: [46, 182, 214],
            l: [122, 232, 246],
            w: [242, 250, 255],
            s: [184, 212, 224],
            y: [246, 228, 128]
        },
        rows: [
            '..................',
            '..................',
            '..................',
            '.......kkkk.......',
            '......kllcck.kkk..',
            '.....klcccckkwwsk.',
            '.yyy.kcckwwlwssk..',
            '.....kccklwwskk...',
            '..yyy.kcccssk.....',
            '.....kccccdk......',
            '...kkcccdddk......',
            '..kllccdddddk.....',
            '.klccccddddddk....',
            '.kddddddddddddk...',
            '..kkkkkkkkkkkk....',
            '..................',
            '..................',
            '..................'
        ]
    },
    slowness: {
        palette: {
            k: [22, 24, 30],
            d: [58, 64, 74],
            m: [98, 106, 118],
            l: [152, 162, 176],
            h: [204, 214, 226],
            r: [124, 86, 56]
        },
        rows: [
            '..................',
            '...........kkkk...',
            '..........khmmdk..',
            '..........kd..dk..',
            '..........khmmdk..',
            '.........kkk..kk..',
            '........kmdk......',
            '....kkkk.kd.......',
            '..kkhllmkkd.......',
            '.khhlllmmmk.......',
            '.khllmmmmmdk......',
            '.kllmmmmmddk......',
            '.kmmmmdddddk......',
            '.kmmmdddddk.......',
            '..kddddddk........',
            '...kkkkkk.........',
            '..................',
            '..................'
        ]
    },
    haste: {
        palette: {
            k: [54, 34, 12],
            b: [118, 72, 28],
            r: [164, 108, 44],
            g: [218, 158, 28],
            y: [248, 218, 64],
            w: [255, 250, 196],
            a: [255, 240, 136]
        },
        rows: [
            '..................',
            '...a..............',
            '.a....kkkkkkk.....',
            '.a...kwwwyyygk....',
            '....kwyykkwyygk...',
            '...kwyk.kbrkyggk..',
            '...kkk.kbrbk.kgk..',
            '......kbrbk...kk..',
            '.....kbrbk........',
            '....kbrbk.........',
            '...kbrbk..........',
            '..kbrbk...........',
            '.kbrbk............',
            '.kkkk.............',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    mining_fatigue: {
        palette: {
            k: [26, 28, 34],
            d: [64, 68, 76],
            m: [106, 112, 122],
            l: [148, 154, 164],
            b: [94, 82, 68],
            r: [132, 116, 98]
        },
        rows: [
            '..................',
            '..................',
            '.....kkkkkkk......',
            '....kllmmddmk.....',
            '...klmkdkmmmdk....',
            '..klmk.kdkdmdmk...',
            '..kkk.kbrk.kddk...',
            '.....kbrk...kk....',
            '....kbrk..........',
            '...kbrk...........',
            '..kbrk............',
            '.kbrk.............',
            '.kdk..............',
            '.kk...............',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    strength: {
        palette: {
            k: [28, 18, 24],
            s: [118, 128, 144],
            m: [176, 188, 206],
            w: [238, 246, 255],
            g: [224, 174, 48],
            r: [178, 34, 44],
            c: [232, 72, 74]
        },
        rows: [
            '..................',
            '.............kkk..',
            '............kwwk..',
            '...........kwwmk..',
            '..........kwwmsk..',
            '.........kwwmsk...',
            '........kwwmsk....',
            '....kk.kwwmsk.....',
            '...kggkwwmsk......',
            '....kgggmsk.......',
            '....krkggk........',
            '...kcrkggk........',
            '..kcrk..kk........',
            '..kck.............',
            '.kggk.............',
            '.kkk..............',
            '..................',
            '..................'
        ]
    },
    weakness: {
        palette: {
            k: [30, 32, 36],
            d: [76, 80, 88],
            m: [122, 128, 136],
            l: [168, 174, 182],
            b: [96, 86, 76],
            r: [128, 114, 102]
        },
        rows: [
            '..................',
            '............kkk...',
            '...........kllk...',
            '..........klmmk...',
            '.........klmdk....',
            '........kmdk......',
            '........kkk.......',
            '..................',
            '.......kkk........',
            '......klmdk.......',
            '..kk.klmdk........',
            '.krrkkddk.........',
            '..krrrrk..........',
            '..kbrrrk..........',
            '.kbrk.k...........',
            '.kkk..............',
            '..................',
            '..................'
        ]
    },
    instant_health: {
        palette: {
            k: [56, 12, 22],
            d: [148, 18, 42],
            r: [216, 36, 62],
            l: [246, 98, 118],
            w: [255, 226, 232],
            g: [255, 236, 152]
        },
        rows: [
            '..................',
            '.............g....',
            '...kkkk...kkggg...',
            '..kllrrk.krrrgk...',
            '.klwwrrrkrrrrddk..',
            '.klwrrrrrrrrrddk..',
            '.krrrrrrrrrrrddk..',
            '.krrrrrrrrrrdddk..',
            '..krrrrrrrrdddk...',
            '..krrrrrrrdddk....',
            '...krrrrrdddk.....',
            '....krrrdddk......',
            '.....krrddk.......',
            '......krdk........',
            '.......kk.........',
            '..................',
            '..................',
            '..................'
        ]
    },
    instant_damage: {
        palette: {
            k: [24, 6, 14],
            m: [112, 16, 38],
            r: [178, 28, 56],
            b: [212, 184, 188],
            s: [154, 118, 124],
            o: [248, 92, 82]
        },
        rows: [
            '..................',
            '..r....r...r...r..',
            '...r..kmmmmk..r...',
            '....kmmbbbbmmk....',
            '..rmkbbbbbssbkmr..',
            '...kbbkkbbkkbbk...',
            '..rmkbkkbbkkbkmr..',
            '...kbbbbbkbbsbk...',
            '..rmksbbkbbsskmr..',
            '...kmmbkbkbkmmk...',
            '..r..ksksksks..r..',
            '.....kmmmmmmk.....',
            '..r...kkkkkk...r..',
            '....o........o....',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    jump_boost: {
        palette: {
            k: [14, 42, 24],
            d: [28, 126, 56],
            g: [66, 198, 88],
            l: [154, 244, 134],
            w: [236, 255, 224],
            s: [182, 206, 194]
        },
        rows: [
            '..................',
            '........kk........',
            '.......kwwk.......',
            '......kllggk......',
            '.....kllkklgk.....',
            '....kkk....kkk....',
            '.....kkkkkk.......',
            '....kllllggk......',
            '....kggggddk......',
            '...klggggdddk.....',
            '..klgggggddddk....',
            '..kddddddddddk....',
            '...kkkkkkkkkk.....',
            '....ksksssksk.....',
            '.....ksssssk......',
            '......kkkkk.......',
            '..................',
            '..................'
        ]
    },
    nausea: {
        palette: {
            k: [26, 14, 34],
            p: [122, 46, 158],
            m: [174, 78, 206],
            g: [112, 194, 54],
            l: [168, 236, 86],
            d: [58, 108, 34]
        },
        rows: [
            '..................',
            '.....kkkkkkkk.....',
            '...kkllggggppkk...',
            '..kllggggppppppk..',
            '.klggppkkkkmmpppk.',
            '.kggpkmmmmppklgpk.',
            '.kgpkmmkggkmpklgk.',
            '.kppkmgkllkmpklgk.',
            '.kppkmgkkpkmpkdgk.',
            '.kmpkdgkppkmpkdgk.',
            '.kmpkddggkmpkddpk.',
            '..kmpkddmmppkdpk..',
            '..kmmppkkkkddppk..',
            '...kmmppppddddk...',
            '....kkppppddkk....',
            '......kkkkkk......',
            '..................',
            '..................'
        ]
    },
    regeneration: {
        palette: {
            k: [64, 18, 42],
            d: [188, 56, 114],
            p: [242, 114, 168],
            l: [255, 182, 214],
            w: [255, 240, 246],
            y: [252, 220, 74],
            g: [255, 248, 184]
        },
        rows: [
            '..................',
            '............y.....',
            '...kkkk...kgygk...',
            '..kllppk.kppygpk..',
            '.klwwpppkppppyppk.',
            '.klwppppppppppddk.',
            '.kpppppppgppppddk.',
            '.kppppppgygppdddk.',
            '..kppppppgppdddk..',
            '..kppppppppdddk...',
            '...kppppppdddk....',
            '....kppppdddk.....',
            '.....kppdddk......',
            '......kpddk.......',
            '.......kk.........',
            '..................',
            '..................',
            '..................'
        ]
    },
    resistance: {
        palette: {
            k: [26, 30, 38],
            d: [88, 98, 114],
            s: [152, 166, 184],
            l: [216, 228, 242],
            g: [218, 168, 42],
            y: [250, 224, 96]
        },
        rows: [
            '..................',
            '..kkkkkkkkkkkkkk..',
            '.kggggggggggggggk.',
            '.kglssssssddsssyk.',
            '.kglssssddssssdyk.',
            '.kglsssddgygdssyk.',
            '.kglsssdyyygdssyk.',
            '.kglsssdygygdssyk.',
            '.kglssssdggdssdyk.',
            '..kglssssssssddyk.',
            '..kglsssssssddyk..',
            '...kglsssssddyk...',
            '....kglsssddyk....',
            '.....kglssdyk.....',
            '......kgldyk......',
            '.......kggk.......',
            '........kk........',
            '..................'
        ]
    },
    fire_resistance: {
        palette: {
            k: [48, 16, 12],
            r: [176, 38, 18],
            o: [238, 114, 24],
            y: [250, 198, 52],
            w: [255, 246, 166],
            d: [114, 24, 14]
        },
        rows: [
            '..................',
            '........kk........',
            '.......kyyk.......',
            '......kywwyk......',
            '....k.kywwyk.k....',
            '...koykywwykyok...',
            '..kroyywwwwyyork..',
            '.kroyywwwwwwyyork.',
            '.kroyyywwwwyyyork.',
            '.krooyyyyyyyyoork.',
            '.kdroooooooooordk.',
            '..kdrooooooorrdk..',
            '..kdrrrrrrrrrrdk..',
            '...kdrrrrrrrrdk...',
            '....kddrrrrddk....',
            '.....kkddddkk.....',
            '.......kkkk.......',
            '..................'
        ]
    },
    water_breathing: {
        palette: {
            k: [14, 46, 78],
            b: [36, 124, 206],
            c: [72, 186, 244],
            l: [164, 232, 255],
            w: [242, 252, 255],
            t: [24, 152, 168]
        },
        rows: [
            '..................',
            '.........kkkk.....',
            '........klwwck....',
            '.......klwcccbk...',
            '..kkk..klccccbk...',
            '.klwck..kccccbk...',
            '.kccbk...kkkkk....',
            '.kbbbk............',
            '..kkk....kkk......',
            '........klwck.....',
            '...t....kccbk.....',
            '..tt....kbbbk.....',
            '.t.tt....kkk......',
            '..t.t.............',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    invisibility: {
        palette: {
            o: [176, 208, 236, 165],
            f: [212, 232, 252, 95],
            l: [240, 248, 255, 190],
            e: [110, 178, 236, 225]
        },
        rows: [
            '..................',
            '.....oo..oo.......',
            '....olfffflo......',
            '...offfffffllo....',
            '...ofeeffeeffo....',
            '...oeeeeeeeeeo....',
            '...offfffffffo....',
            '..offfffffffffo...',
            '..o.fffffffff.o...',
            '..o..fffffff..o...',
            '..o.fffffffff.o...',
            '..o..fffffff..o...',
            '..o.ff.fff.ff.o...',
            '..o..f..f..f..o...',
            '...o.........o....',
            '..................',
            '..................',
            '..................'
        ]
    },
    blindness: {
        palette: {
            k: [14, 12, 22],
            d: [62, 54, 82],
            m: [134, 126, 158],
            l: [212, 206, 228],
            r: [178, 42, 66],
            p: [108, 32, 118]
        },
        rows: [
            '..................',
            '.............kk...',
            '............kpk...',
            '....kkkk...kpk....',
            '..kkmmmmkkkpk.....',
            '.kmlllllmmpk......',
            '.kmlkkkkkpkmmkk...',
            '..kkdppkpklllllk..',
            '....kkkkpkmllllk..',
            '......kpkdkmmmkk..',
            '.....kpk.kkkk.....',
            '....kpk...........',
            '...kpk............',
            '..kpk.............',
            '..kk..............',
            '..................',
            '..................',
            '..................'
        ]
    },
    night_vision: {
        palette: {
            k: [12, 26, 18],
            s: [216, 244, 222],
            g: [48, 184, 86],
            l: [134, 246, 112],
            w: [246, 255, 242],
            d: [22, 92, 46]
        },
        rows: [
            '..................',
            '..................',
            '.....kkkkkkkk.....',
            '...kkssllllsskk...',
            '..kssllgkkglsssk..',
            '.kssllgkwkglssddk.',
            '.kssllgkdkglssddk.',
            '.kssllggkkglssddk.',
            '..kssllgggglssdk..',
            '...kkssddddsskk...',
            '.....kkkkkkkk.....',
            '..................',
            '..................',
            '..................',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    hunger: {
        palette: {
            k: [32, 34, 16],
            d: [74, 92, 32],
            g: [116, 144, 48],
            l: [152, 178, 72],
            b: [192, 198, 152],
            s: [138, 144, 104]
        },
        rows: [
            '..................',
            '.........kkkkk....',
            '.......kkllgggk...',
            '......kllggggddk..',
            '.....kllggdggddk..',
            '.....kgggdggggdk..',
            '.....kggggggggdk..',
            '.....kggdggggdk...',
            '....kbsggddddk....',
            '...kbbbskkkkk.....',
            '..kbbbsk..........',
            '.kbkbsk...........',
            '.kkbbk............',
            '..ksk.............',
            '...k..............',
            '..................',
            '..................',
            '..................'
        ]
    },
    saturation: {
        palette: {
            k: [54, 26, 8],
            d: [164, 78, 18],
            o: [226, 134, 28],
            y: [248, 204, 64],
            w: [255, 246, 214],
            b: [242, 232, 206],
            s: [194, 174, 142]
        },
        rows: [
            '..................',
            '..................',
            '...w....kkkkk.....',
            '..www..kkyyoook...',
            '...w..kyyooooodk..',
            '.....kyyowwooodk..',
            '.....koooooooddk..',
            '.....kooooooddk...',
            '.....koooooddk....',
            '....kbsoodddk.....',
            '...kbbbskkkk......',
            '..kbbbsk..........',
            '.kbkbsk......w....',
            '.kkbbk......www...',
            '..ksk........w....',
            '...k..............',
            '..................',
            '..................'
        ]
    },
    poison: {
        palette: {
            k: [16, 36, 12],
            d: [58, 132, 28],
            g: [112, 212, 46],
            l: [182, 250, 96],
            w: [236, 255, 198]
        },
        rows: [
            '..................',
            '.....kkkkkkkk.....',
            '...kkllggggggkk...',
            '..kllggggggggddk..',
            '.klggggggggggdddk.',
            '.kggkkkggggkkkddk.',
            '.kggkkkggggkkkddk.',
            '.kggggggkkggggddk.',
            '..kgggggggggdddk..',
            '...kkggkggkddkk...',
            '.....kdkdkdkk.....',
            '.....kkkkkkk......',
            '............kk....',
            '...........klgk...',
            '..........kllgdk..',
            '..........kggddk..',
            '...........kkkk...',
            '..................'
        ]
    },
    wither: {
        palette: {
            k: [12, 12, 16],
            d: [38, 38, 44],
            m: [68, 70, 80],
            l: [118, 122, 136],
            e: [212, 218, 232]
        },
        rows: [
            '..................',
            '....kkkkkkkkkk....',
            '..kkmmddddddmmkk..',
            '.kmmddddddddddmdk.',
            '.kmdddddddddddddk.',
            '.kddeeeddddeeeddk.',
            '.kddkkkddddkkkddk.',
            '.kmdddddkkddddmdk.',
            '..kdddlkddkldddk..',
            '...kkdkkddkkdkk...',
            '.....kdkdkdkk.....',
            '....kmmmmmmmmk....',
            '...kmddddddddmk...',
            '....kkddddddkk....',
            '......kkkkkk......',
            '..................',
            '..................',
            '..................'
        ]
    },
    health_boost: {
        palette: {
            k: [54, 14, 22],
            d: [152, 22, 42],
            r: [218, 38, 62],
            l: [248, 102, 124],
            g: [246, 202, 54],
            w: [255, 246, 178]
        },
        rows: [
            '..................',
            '.......kkkk.......',
            '...kkkkggwgkkkk...',
            '..kllrrgwwgrrrrk..',
            '.klrrrrgwwgrrrddk.',
            '.klrrggggggggrddk.',
            '.krrrggggggggrddk.',
            '.krrrrrgwwgrrdddk.',
            '..krrrrgwwgrdddk..',
            '..krrrrggggdddk...',
            '...krrrrrrdddk....',
            '....krrrrdddk.....',
            '.....krrdddk......',
            '......krddk.......',
            '.......kk.........',
            '..................',
            '..................',
            '..................'
        ]
    },
    absorption: {
        palette: {
            k: [64, 38, 8],
            d: [174, 112, 16],
            g: [236, 176, 36],
            y: [252, 226, 92],
            w: [255, 250, 206]
        },
        rows: [
            '..................',
            '..................',
            '...kkkk...kkkk....',
            '..kyyggk.kggggk...',
            '.kywwggggggggddk..',
            '.kywgggggggggddk..',
            '.kgggggggggggddk..',
            '.kggggggggggdddk..',
            '..kggggggggdddk...',
            '..kgggggggdddk....',
            '...kgggggdddk.....',
            '....kgggdddk......',
            '.....kggddk.......',
            '......kgdk........',
            '.......kk.........',
            '..................',
            '..................',
            '..................'
        ]
    },
    glowing: {
        palette: {
            k: [92, 58, 18],
            g: [218, 194, 88],
            y: [250, 236, 148],
            w: [255, 254, 236],
            a: [246, 224, 128]
        },
        rows: [
            '..................',
            '........k.........',
            '.......kak........',
            '..k...kywyk...k...',
            '...a.kywwwyk.a....',
            '....kywwwwwyk.....',
            '....kwwywywwk.....',
            '..k.kwwywywwk.k...',
            '.kaykywwwwwykyak..',
            '..k.kywwwwwyk.k...',
            '...kywwwwwwwyk....',
            '...kkkkkkkkkkk....',
            '.....kkywykk......',
            '....a..kkk..a.....',
            '........y.........',
            '........k.........',
            '..................',
            '..................'
        ]
    },
    levitation: {
        palette: {
            k: [48, 24, 58],
            p: [148, 92, 168],
            l: [204, 152, 224],
            w: [246, 234, 252],
            c: [238, 228, 206]
        },
        rows: [
            '..................',
            '........kk........',
            '.......kwwk.......',
            '......kllppk......',
            '.....kllppppk.....',
            '..kk.kllppppk.kk..',
            '.kcck.kppppk.kcck.',
            '.kccckkppppkkccck.',
            '..kccckkppkkccck..',
            '...kkk.kppk.kkk...',
            '.......kppk.......',
            '.......kppk.......',
            '........kk........',
            '......l....l......',
            '........ww........',
            '......p....p......',
            '..................',
            '..................'
        ]
    },
    luck: {
        palette: {
            k: [14, 46, 20],
            d: [28, 124, 46],
            g: [56, 188, 74],
            l: [134, 236, 114],
            w: [212, 255, 196]
        },
        rows: [
            '..................',
            '...kkk....kkk.....',
            '..kllgk..kggdk....',
            '.klwgggkkgdddk....',
            '.kgggggkkggddk....',
            '..kggggllggdk.....',
            '...kkkllggkk......',
            '..kkklggggkkk.....',
            '.kllgggkkggddk....',
            '.kggggdkkddddk....',
            '..kggddk.kdddk....',
            '...kkkk...kkk.k...',
            '..........kdkkdk..',
            '...........kddk...',
            '............kk....',
            '..................',
            '..................',
            '..................'
        ]
    },
    unluck: {
        palette: {
            k: [36, 28, 16],
            d: [92, 74, 38],
            m: [134, 112, 54],
            l: [172, 148, 78],
            r: [118, 62, 34]
        },
        rows: [
            '..................',
            '.....kkkk.........',
            '....klmmdk........',
            '...kllmmddk.......',
            '...kmmmmmddk.kkk..',
            '....kmmdddkkkmmdk.',
            '....kdddkkmmmdddk.',
            '..kkkddkkmmdkddk..',
            '.klmmddkdkddkkk...',
            '.kmdddddkkdk......',
            '..kddddk.kdk......',
            '...kkkk..kdk......',
            '..........kdk.....',
            '...........kdk....',
            '............kk....',
            '..................',
            '..................',
            '..................'
        ]
    },
    slow_falling: {
        palette: {
            k: [54, 68, 86],
            s: [148, 178, 212],
            l: [208, 228, 248],
            w: [248, 252, 255],
            q: [188, 206, 226]
        },
        rows: [
            '..................',
            '............kkk...',
            '..........kkwwk...',
            '.........kwwwwk...',
            '........kwwwlwk...',
            '.......kwwlwsk....',
            '......kwwqsssk....',
            '.....kwwqsssk.....',
            '....kwwqsssk......',
            '...kwwqsssk.......',
            '...kwqsskk........',
            '..kwqssk..........',
            '..kqsk............',
            '.kqk..............',
            '.kk...............',
            '..................',
            '..................',
            '..................'
        ]
    },
    conduit_power: {
        palette: {
            k: [48, 24, 34],
            c: [228, 112, 98],
            p: [248, 186, 168],
            w: [252, 242, 232],
            a: [38, 198, 214],
            l: [132, 246, 252],
            d: [18, 116, 144]
        },
        rows: [
            '..................',
            '.....kkkkkkkk.....',
            '...kkwwppppcckk...',
            '..kwwppccccppcck..',
            '.kwppcckkkkkcccdk.',
            '.kwpcckllaaakccdk.',
            '.kppcklaawwwakcdk.',
            '.kcccklawdkwakcdk.',
            '.kcccklaaaadakcdk.',
            '.kcccdkddaaadkcdk.',
            '..kccddkkkkkkddk..',
            '...kcccdddddddcck.',
            '....kkccccccddkk..',
            '......kkkkkkkk....',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    dolphins_grace: {
        palette: {
            k: [16, 46, 78],
            d: [42, 118, 184],
            b: [86, 174, 232],
            l: [168, 224, 252],
            w: [238, 248, 255]
        },
        rows: [
            '..................',
            '........kk........',
            '.......kbbk.......',
            '.....kkkbbkkkk....',
            '...kkllbbbbbbdk...',
            '..kllbbbbbbkbbdk..',
            '.klbbbbbwwwwbbddk.',
            '.kbbbdwwwwwkbbdk..',
            '.kkddkwwk..kbbk...',
            '..kkk.......kdk...',
            '...........kbbdk..',
            '..........kdkkdk..',
            '...w..w...kk..kk..',
            '..w....w..........',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    bad_omen: {
        palette: {
            k: [22, 20, 26],
            d: [64, 68, 76],
            s: [122, 128, 142],
            l: [184, 192, 206],
            r: [164, 28, 38],
            c: [92, 212, 224]
        },
        rows: [
            '..................',
            '...kkkkkkkkkkkk...',
            '..krrrrrrrrrrrrk..',
            '..krsllllllllsrk..',
            '..krsddddddddsrk..',
            '..krsdkkkkkkdsrk..',
            '..krsdkcddlckdsrk.',
            '..krsdssssssdsrk..',
            '..krsddddddddsrk..',
            '..krrsddkkddsrrk..',
            '...krsddkkddsrk...',
            '...krrsddddsrrk...',
            '....krrrrrrrrk....',
            '.....krrkkrrk.....',
            '......kk..kk......',
            '..................',
            '..................',
            '..................'
        ]
    },
    hero_of_the_village: {
        palette: {
            k: [18, 42, 22],
            d: [24, 134, 54],
            g: [58, 214, 96],
            l: [152, 252, 168],
            w: [236, 255, 240],
            y: [244, 198, 46],
            o: [176, 122, 24]
        },
        rows: [
            '..................',
            '..................',
            '......kkkkkk......',
            '.....klwggggk.....',
            '....klwggggddk....',
            '.yy.kggggggddk.yy.',
            '.oy.kggggdddkk.yo.',
            '.oy.kgggddddk..yo.',
            '.oy..kggdddk...yo.',
            '.oyo..kkkkk...oyo.',
            '..oyy.......yyo...',
            '...ooyyyyyyyoo....',
            '.....koooook......',
            '......kkkkk.......',
            '..................',
            '..................',
            '..................',
            '..................'
        ]
    },
    darkness: {
        palette: {
            k: [6, 8, 16],
            v: [16, 24, 42],
            t: [14, 96, 114],
            a: [44, 178, 192],
            w: [192, 246, 248],
            d: [10, 48, 68]
        },
        rows: [
            '..................',
            '..................',
            '.....kkkkkkkk.....',
            '...kkvvddddvvkk...',
            '..kvvvddttddvvvk..',
            '.kvvddtkkkkktddvk.',
            '.kvddtkvaaaavktdk.',
            '.kvdtkvawwwwavktk.',
            '.kvdtkvawwkkavktk.',
            '.kvdtkvaaaadavktk.',
            '.kvddtkdddddkktdk.',
            '.kvvvddkkkkkddvvk.',
            '..kvvvddttddvvvk..',
            '...kkvvddddvvkk...',
            '.....kkkkkkkk.....',
            '..................',
            '..................',
            '..................'
        ]
    }
};

function buildMobEffect(name) {
    const spec = MOB_EFFECT_SPRITES[name];
    if (!spec) {
        throw new Error(`Unknown mob effect icon: ${name}`);
    }
    return renderSprite18(spec.rows, spec.palette);
}

// ---------------------------------------------------------------------------
// Part B: 31 Native 1x Framed Canvas Paintings (framed-canvas-painting-v1)
// ---------------------------------------------------------------------------

// Classic 4x4 Bayer matrix normalized to [0..15] for quantized painterly dithering.
const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
];

function paintDitherBand(c, x0, y0, w, h, paletteBands, rng) {
    const n = paletteBands.length;
    for (let y = y0; y < y0 + h; y++) {
        const t = h <= 1 ? 0 : (y - y0) / (h - 1);
        const scaled = t * (n - 1);
        const idx = Math.min(n - 2, Math.floor(scaled));
        const frac = scaled - idx;
        for (let x = x0; x < x0 + w; x++) {
            const threshold = (BAYER4[y & 3][x & 3] + 0.5) / 16;
            const pick = frac > threshold ? idx + 1 : idx;
            const base = paletteBands[pick];
            const grain = rng() < 0.14 ? (rng() < 0.5 ? -4 : 4) : 0;
            c.put(x, y, shadeRgb(base, grain), 255);
        }
    }
}

function drawBeveledFrame(c) {
    const { width: w, height: h } = c;
    const outer = [92, 58, 32];
    const outerDark = [68, 42, 22];
    const highlight = [132, 86, 46];
    const innerShadow = [58, 34, 18];

    const thick = w >= 32 && h >= 32 ? 2 : 1;

    if (thick === 1) {
        for (let x = 0; x < w; x++) {
            c.put(x, 0, x === w - 1 ? outer : highlight, 255);
            c.put(x, h - 1, outerDark, 255);
        }
        for (let y = 1; y < h - 1; y++) {
            c.put(0, y, highlight, 255);
            c.put(w - 1, y, outerDark, 255);
        }
        c.put(0, 0, outer, 255);
        c.put(w - 1, 0, outer, 255);
        return 1;
    }

    // 2px beveled walnut/oak frame for >= 32x32 canvases
    for (let x = 0; x < w; x++) {
        c.put(x, 0, outer, 255);
        c.put(x, h - 1, outerDark, 255);
    }
    for (let y = 0; y < h; y++) {
        c.put(0, y, outer, 255);
        c.put(w - 1, y, outerDark, 255);
    }
    for (let x = 1; x < w - 1; x++) {
        c.put(x, 1, highlight, 255);
        c.put(x, h - 2, innerShadow, 255);
    }
    for (let y = 1; y < h - 1; y++) {
        c.put(1, y, highlight, 255);
        c.put(w - 2, y, innerShadow, 255);
    }
    c.put(1, 1, highlight, 255);
    c.put(w - 2, 1, outer, 255);
    c.put(1, h - 2, outer, 255);
    c.put(w - 2, h - 2, outerDark, 255);
    return 2;
}

function paintCanvasBack() {
    const c = makeCanvas(16, 16);
    const rng = makeRng('painting-back');
    const linen = [212, 198, 168];
    const linenShadow = [188, 174, 144];
    const wood = [132, 86, 46];
    const woodDark = [92, 58, 32];
    const woodLight = [156, 108, 62];
    const tack = [66, 68, 76];

    // Linen backing with subtle woven cross-hatch
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const weave = ((x + y) & 1) === 0 ? linen : linenShadow;
            c.put(x, y, shadeRgb(weave, Math.round((rng() - 0.5) * 6)), 255);
        }
    }

    // Wooden stretcher frame (2px perimeter) + central vertical & horizontal brace
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const onOuter = x === 0 || y === 0 || x === 15 || y === 15;
            const onFrame = x < 2 || y < 2 || x > 13 || y > 13;
            const onCross = x === 7 || x === 8 || y === 7 || y === 8;
            if (onFrame || onCross) {
                let col = wood;
                if (onOuter || x === 8 || y === 8) col = woodDark;
                else if (x === 1 || y === 1 || x === 7 || y === 7) col = woodLight;
                c.put(x, y, shadeRgb(col, Math.round((rng() - 0.5) * 6)), 255);
            }
        }
    }
    // Corner metal staples / tacks
    for (const [tx, ty] of [[2, 2], [13, 2], [2, 13], [13, 13], [7, 7], [8, 8]]) {
        c.put(tx, ty, tack, 255);
    }
    return c.toPNG();
}

// 16x16 paintings (framed with 1px bevel -> 14x14 interior at x=1..14, y=1..14)
const PAINTINGS_16 = {
    alban: {
        palette: {
            S: [84, 146, 206],
            s: [132, 186, 232],
            W: [242, 246, 252],
            I: [184, 206, 228],
            M: [98, 114, 134],
            G: [78, 132, 54],
            g: [52, 98, 38],
            R: [184, 48, 38],
            C: [232, 220, 198],
            T: [98, 62, 34]
        },
        rows: [
            'SSSSSSSSsssssS',
            'SSSSssSSWSSSSs',
            'SSsSSWWWIWSWWs',
            'SsSWWWWWIIWWWI',
            'sSWWMMWWIMMMWI',
            'SMMMMMMIIMMMMI',
            'MMMMMMMMMMMMMM',
            'gGGGgGGGGGGGGg',
            'GGGGgGRRRGGGGg',
            'GGGgGRRRRRgGGG',
            'ggGGgCCCCgGGGG',
            'GGGGgCTTCgGGGG',
            'gGGGGggggggggG',
            'gggggggggggggg'
        ]
    },
    aztec: {
        palette: {
            B: [56, 136, 212],
            b: [112, 184, 236],
            Y: [248, 214, 96],
            S: [218, 178, 108],
            D: [168, 128, 68],
            K: [114, 82, 42],
            G: [72, 128, 48],
            E: [36, 52, 38]
        },
        rows: [
            'BBBBBBBBBBBBBY',
            'BBbbBBBBBBBBYY',
            'BBBBBBBBbBBBBB',
            'BBBBbSSSKbBBBB',
            'BBBBbSSSKbBBBB',
            'BBBbSSSSSKbBBB',
            'BBbSSSEESSSbBB',
            'BBSSSSSSSSSDbB',
            'BbSSSDKKDSSSDb',
            'bSSSSDKKDSSSSb',
            'SSSSSDKKDSSSSS',
            'GDDDDDKKDDDDDG',
            'GGGGGGGGGGGGGG',
            'GDDDDDDDDDDDDG'
        ]
    },
    aztec2: {
        palette: {
            B: [62, 148, 218],
            C: [228, 196, 128],
            D: [176, 136, 74],
            K: [118, 86, 44],
            R: [172, 56, 36],
            T: [44, 148, 136],
            E: [38, 34, 30],
            S: [204, 166, 102]
        },
        rows: [
            'BBBBBBBBBBBBBB',
            'BCCBBBBBBBBCCB',
            'BCDBBTTTTBBDCB',
            'BCDBTRRRRTBDCB',
            'BCDBTCKKCTBDCB',
            'BCDBTCKKCTBDCB',
            'BCDSSCCCCSSDCB',
            'BCKSSSSSSSSKCB',
            'BCKSSKEEKSSKCB',
            'BCKSSKEEKSSKCB',
            'KKKKKKKKKKKKKK',
            'SSSSSSSSSSSSSS',
            'DDDDDDDDDDDDDD',
            'KKKKKKKKKKKKKK'
        ]
    },
    bomb: {
        palette: {
            W: [122, 92, 68],
            w: [92, 68, 48],
            T: [158, 104, 58],
            t: [112, 72, 38],
            K: [24, 26, 32],
            M: [64, 70, 82],
            L: [132, 142, 158],
            F: [246, 198, 56],
            R: [232, 86, 28],
            S: [222, 226, 232]
        },
        rows: [
            'WWWWWWwwWWWWWW',
            'WWWwWWwWWFRFWW',
            'WWWWwSSWWFFWWW',
            'WWWwSSWKWWWWWW',
            'WWWWWWKWWWWWWW',
            'WWWwKKKKKKWWWW',
            'WWWKLLMMMMKWWW',
            'WWKLMMMMMMMKWW',
            'WWKMMMMMMKKKWW',
            'WWKMMMMKKKKKWW',
            'WWWKKKKKKKKWWW',
            'TTTTTTTTTTTTTT',
            'TTTTTTTTTTTTTT',
            'tttttttttttttt'
        ]
    },
    kebab: {
        palette: {
            W: [198, 184, 156],
            T: [148, 96, 52],
            t: [104, 64, 32],
            B: [228, 228, 232],
            b: [168, 174, 186],
            M: [158, 54, 36],
            m: [108, 34, 22],
            G: [78, 156, 48],
            Y: [232, 184, 54],
            S: [198, 182, 144]
        },
        rows: [
            'WWWWWWWWWWWWWW',
            'WWWSWWWWWSWWWW',
            'WWWMWSWWWMWSWW',
            'WWWmWSWWWmWSWW',
            'WWWGWSWWWGWSWW',
            'WWWMWSWWWMWSWW',
            'WWWYWSWWWYWSWW',
            'WBBBBBBBBBBBBW',
            'WBBbGGGGGGbBBW',
            'WWBbMMMMMMbBWW',
            'WWWbbbbbbbbWWW',
            'TTTTTTTTTTTTTT',
            'tttttttttttttt',
            'tttttttttttttt'
        ]
    },
    plant: {
        palette: {
            W: [164, 212, 242],
            w: [228, 242, 252],
            F: [122, 86, 54],
            G: [48, 134, 46],
            L: [98, 194, 72],
            D: [32, 88, 32],
            P: [176, 84, 46],
            p: [132, 58, 32],
            S: [206, 172, 132],
            s: [154, 122, 88]
        },
        rows: [
            'WWWWwFWWWWwFWW',
            'WWwWWFWWLWWFWW',
            'WWWWLFGGLGFWWW',
            'WWLLGDDDDGGLLW',
            'WLGDDGGGGGGDLW',
            'FFFFFFFFFFFFFF',
            'WWLGDDGGDDGWWW',
            'WWWWGDDDDGWWWW',
            'WWWWPPPPPPWWWW',
            'WWWWppppppWWWW',
            'SSSSPPPPPPSSSS',
            'SSSSppppppSSSS',
            'ssssssssssssss',
            'ssssssssssssss'
        ]
    },
    wasteland: {
        palette: {
            S: [214, 186, 126],
            s: [236, 214, 162],
            H: [188, 118, 64],
            R: [152, 78, 44],
            D: [112, 54, 32],
            C: [186, 148, 92],
            G: [104, 116, 48],
            g: [68, 78, 32]
        },
        rows: [
            'ssssssssssssss',
            'sSSSSSSSSSSSSs',
            'SSSSSSSSSSSSSS',
            'SSSHHHSSSHHSSS',
            'SHHRRRHHHRRRHS',
            'RRRRRRRRRRRRRR',
            'CCCCCCCCCCCCCC',
            'CCCDCCCCCDCCCC',
            'CCCCCDCCgGGCCC',
            'CCCDCCCCGggGCC',
            'CCCCCCCDgGgCCC',
            'CDCCCCDCCCCCDC',
            'CCDDDDCCCCDDCC',
            'DDDDDDDDDDDDDD'
        ]
    }
};

function buildPainting16(name) {
    if (name === 'back') return paintCanvasBack();
    const spec = PAINTINGS_16[name];
    if (!spec) throw new Error(`Unknown 16x16 painting: ${name}`);
    const c = makeCanvas(16, 16);
    renderSprite(14, 14, spec.rows, spec.palette, 1, 1, c);
    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 32x16 paintings (2x1 horizontal, 1px beveled frame -> interior 30x14 at 1..30, 1..14)
// ---------------------------------------------------------------------------

function buildPainting32x16(name) {
    const c = makeCanvas(32, 16);
    const rng = makeRng(`painting-${name}`);

    if (name === 'courbet') {
        paintDitherBand(c, 1, 1, 30, 7, [[92, 152, 214], [156, 202, 238]], rng);
        // Distant misty mountain ridge
        for (let x = 1; x <= 30; x++) {
            const mh = 5 + Math.round(Math.sin(x * 0.3) * 2 + Math.cos(x * 0.6) * 1.2);
            for (let y = mh; y <= 9; y++) {
                c.put(x, y, y === mh ? [188, 202, 218] : [96, 114, 134], 255);
            }
        }
        // Trail & alpine meadow
        paintDitherBand(c, 1, 9, 30, 6, [[86, 132, 54], [58, 96, 38]], rng);
        c.line(2, 14, 16, 10, [158, 128, 92]);
        c.line(16, 10, 29, 14, [158, 128, 92]);
        // Two hikers greeting
        // Left hiker (red jacket + hat)
        c.rect(9, 6, 2, 2, [224, 182, 148]);
        c.rect(8, 5, 4, 1, [92, 62, 34]);
        c.rect(9, 8, 3, 3, [186, 46, 38]);
        c.rect(9, 11, 1, 3, [46, 54, 72]);
        c.rect(11, 11, 1, 3, [46, 54, 72]);
        c.put(12, 8, [224, 182, 148]);
        // Right hiker (blue tunic + backpack)
        c.rect(19, 6, 2, 2, [218, 174, 138]);
        c.rect(19, 8, 3, 3, [48, 86, 162]);
        c.rect(22, 8, 1, 3, [122, 78, 42]);
        c.rect(19, 11, 1, 3, [58, 48, 42]);
        c.rect(21, 11, 1, 3, [58, 48, 42]);
        c.put(18, 8, [218, 174, 138]);
    } else if (name === 'creebet') {
        paintDitherBand(c, 1, 1, 30, 8, [[98, 168, 224], [176, 218, 246]], rng);
        // Sea across lower half
        paintDitherBand(c, 1, 8, 30, 7, [[46, 112, 184], [28, 72, 136]], rng);
        c.line(15, 10, 22, 10, [186, 226, 248]);
        c.line(21, 12, 28, 12, [186, 226, 248]);
        // Coastal stone cliff at left
        for (let y = 5; y <= 14; y++) {
            const w = 13 + Math.round(Math.sin(y * 0.7) * 1.5);
            for (let x = 1; x <= w; x++) {
                const col = (x + y) % 5 === 0 ? [92, 88, 82] : [132, 126, 116];
                c.put(x, y, col, 255);
            }
        }
        // Creeper-green shrubbery atop cliff with tiny hidden creeper face motif
        c.rect(2, 3, 11, 3, [54, 138, 48]);
        c.rect(4, 2, 7, 2, [84, 178, 66]);
        c.put(6, 4, [24, 34, 22]);
        c.put(8, 4, [24, 34, 22]);
        c.put(7, 5, [24, 34, 22]);
    } else if (name === 'pool') {
        // Warm terracotta & stone courtyard
        paintDitherBand(c, 1, 1, 30, 5, [[184, 214, 242], [134, 184, 226]], rng);
        c.rect(1, 6, 30, 9, [212, 194, 158]);
        // Turquoise swimming pool
        c.rect(4, 8, 22, 6, [238, 232, 214]);
        paintDitherBand(c, 5, 9, 20, 4, [[38, 186, 196], [24, 138, 162]], rng);
        c.line(7, 10, 14, 10, [154, 242, 246]);
        c.line(17, 12, 22, 12, [154, 242, 246]);
        // Two figures by pool & swimmer
        c.rect(8, 4, 2, 2, [232, 186, 148]);
        c.rect(8, 6, 2, 2, [214, 62, 58]);
        c.rect(24, 4, 2, 2, [224, 176, 136]);
        c.rect(24, 6, 2, 3, [52, 92, 178]);
        c.rect(14, 10, 2, 1, [232, 186, 148]);
    } else if (name === 'sea') {
        // Window frame view of deep blue ocean + potted flower on sill
        paintDitherBand(c, 1, 1, 30, 7, [[118, 182, 234], [194, 228, 248]], rng);
        paintDitherBand(c, 1, 8, 30, 5, [[34, 88, 168], [22, 54, 118]], rng);
        // Sailboat
        c.rect(18, 7, 5, 1, [118, 76, 42]);
        c.rect(19, 8, 3, 1, [88, 54, 28]);
        c.line(20, 3, 20, 7, [72, 46, 26]);
        c.line(20, 3, 22, 6, [244, 244, 248]);
        c.rect(20, 4, 2, 3, [244, 244, 248]);
        // Second distant sail
        c.rect(10, 6, 2, 2, [238, 236, 228]);
        // Wooden window sill & small red flower pot on left
        c.rect(1, 13, 30, 2, [138, 92, 48]);
        c.rect(4, 11, 3, 2, [176, 82, 44]);
        c.put(5, 10, [54, 138, 48]);
        c.put(5, 9, [218, 48, 48]);
        c.put(4, 9, [242, 92, 74]);
    } else if (name === 'sunset') {
        paintDitherBand(c, 1, 1, 30, 10, [[116, 36, 68], [208, 66, 42], [248, 152, 48], [254, 222, 94]], rng);
        // Glowing sun disc behind alpine ridge
        c.disc(16, 8, 4, [252, 208, 72]);
        c.disc(16, 8, 2.2, [255, 246, 178]);
        // Silhouetted dark alpine mountain ridge
        for (let x = 1; x <= 30; x++) {
            const peak = 10 - Math.round(Math.abs(Math.sin((x - 3) * 0.25)) * 3.5);
            for (let y = peak; y <= 14; y++) {
                const col = y === peak ? [78, 34, 48] : [32, 18, 32];
                c.put(x, y, col, 255);
            }
        }
    } else {
        throw new Error(`Unknown 32x16 painting: ${name}`);
    }

    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 16x32 paintings (1x2 vertical, 1px beveled frame -> interior 14x30 at 1..14, 1..30)
// ---------------------------------------------------------------------------

function buildPainting16x32(name) {
    const c = makeCanvas(16, 32);
    const rng = makeRng(`painting-${name}`);

    if (name === 'graham') {
        // Tall vaulted royal corridor & silhouette
        paintDitherBand(c, 1, 1, 14, 16, [[42, 34, 52], [78, 62, 74]], rng);
        paintDitherBand(c, 1, 17, 14, 14, [[88, 68, 52], [52, 38, 28]], rng);
        // Tall stone pillars & vaulted arch
        for (let y = 2; y <= 28; y++) {
            c.rect(1, y, 2, 1, y % 4 === 0 ? [92, 84, 78] : [132, 122, 112]);
            c.rect(13, y, 2, 1, y % 4 === 0 ? [92, 84, 78] : [132, 122, 112]);
        }
        // Vaulted sunlit window at corridor end
        paintDitherBand(c, 5, 5, 6, 12, [[236, 214, 148], [184, 142, 86]], rng);
        // Royal silhouette standing in center
        c.rect(7, 13, 2, 2, [28, 22, 28]);
        c.rect(6, 15, 4, 8, [34, 24, 34]);
        c.rect(5, 16, 1, 5, [138, 34, 42]);
        c.rect(10, 16, 1, 5, [138, 34, 42]);
        c.rect(6, 23, 4, 3, [24, 18, 22]);
    } else if (name === 'wanderer') {
        // Wanderer above the sea of fog
        paintDitherBand(c, 1, 1, 14, 15, [[146, 176, 198], [218, 226, 232]], rng);
        // Distant misty crags
        c.line(1, 11, 5, 13, [122, 142, 158]);
        c.line(10, 12, 14, 10, [122, 142, 158]);
        // Sea of fog layers
        paintDitherBand(c, 1, 16, 14, 15, [[226, 232, 236], [174, 186, 198], [116, 128, 142]], rng);
        // Dark rocky foreground crag at bottom
        for (let y = 21; y <= 30; y++) {
            const left = Math.max(1, 8 - Math.floor((y - 21) * 0.7));
            const right = Math.min(14, 10 + Math.floor((y - 21) * 0.6));
            c.rect(left, y, right - left + 1, 1, y < 24 ? [56, 52, 54] : [36, 34, 38]);
        }
        // Lone cloaked figure standing on crag looking out
        c.rect(7, 10, 2, 2, [44, 36, 34]);
        c.rect(6, 12, 4, 6, [28, 30, 38]);
        c.rect(7, 18, 1, 3, [24, 24, 30]);
        c.rect(8, 18, 1, 3, [24, 24, 30]);
        c.line(9, 13, 10, 20, [92, 62, 36]); // walking staff
    } else {
        throw new Error(`Unknown 16x32 painting: ${name}`);
    }

    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 32x32 paintings (2x2 square, 2px beveled frame -> interior 28x28 at 2..29, 2..29)
// ---------------------------------------------------------------------------

function paintElementalFrameBg(c, outerTone, innerTone, rng) {
    paintDitherBand(c, 2, 2, 28, 28, [outerTone, innerTone, outerTone], rng);
    c.boxOutline(4, 4, 24, 24, shadeRgb(outerTone, -28));
    c.boxOutline(5, 5, 22, 22, shadeRgb(innerTone, 22));
}

function buildPainting32x32(name) {
    const c = makeCanvas(32, 32);
    const rng = makeRng(`painting-${name}`);

    if (name === 'bust') {
        paintDitherBand(c, 2, 2, 28, 28, [[42, 46, 56], [68, 74, 88]], rng);
        // Classical marble columns on left & right
        for (const cx of [4, 24]) {
            c.rect(cx, 3, 4, 25, [196, 194, 188]);
            c.rect(cx + 1, 3, 1, 25, [228, 226, 220]);
            c.rect(cx + 3, 3, 1, 25, [142, 140, 136]);
            c.rect(cx - 1, 3, 6, 2, [218, 216, 210]);
            c.rect(cx - 1, 26, 6, 2, [168, 166, 160]);
        }
        // Pedestal
        c.rect(11, 22, 10, 8, [172, 170, 164]);
        c.rect(12, 23, 8, 1, [218, 216, 210]);
        // Marble bust shoulders, neck, curled head
        c.rect(10, 18, 12, 4, [212, 210, 204]);
        c.rect(12, 19, 8, 2, [238, 236, 230]);
        c.rect(14, 15, 4, 3, [196, 194, 188]);
        c.disc(16, 11, 4.2, [224, 222, 216]);
        c.disc(15, 10, 2.8, [242, 240, 234]);
        c.put(14, 11, [148, 146, 142]);
        c.put(17, 11, [148, 146, 142]);
        c.line(15, 13, 17, 13, [164, 162, 158]);
    } else if (name === 'earth') {
        paintElementalFrameBg(c, [96, 56, 36], [148, 86, 52], rng);
        // Terracotta mesa / cube geometric emblem
        c.rect(8, 17, 16, 9, [132, 72, 42]);
        c.rect(10, 12, 12, 6, [186, 108, 62]);
        c.rect(12, 8, 8, 5, [228, 154, 88]);
        c.rect(13, 9, 6, 2, [244, 192, 126]);
        // Emerald mineral vein center
        c.rect(15, 14, 2, 7, [48, 168, 88]);
        c.put(15, 15, [144, 238, 162]);
    } else if (name === 'fire') {
        paintElementalFrameBg(c, [78, 22, 16], [142, 42, 22], rng);
        // Blazing ember emblem
        c.disc(16, 19, 7, [198, 52, 22]);
        c.disc(16, 18, 5, [242, 122, 28]);
        c.rect(14, 8, 4, 8, [242, 122, 28]);
        c.rect(15, 6, 2, 6, [252, 204, 58]);
        c.disc(16, 19, 3, [254, 214, 72]);
        c.put(16, 19, [255, 248, 198]);
        c.put(11, 12, [252, 176, 48]);
        c.put(21, 13, [252, 176, 48]);
    } else if (name === 'water') {
        paintElementalFrameBg(c, [18, 58, 96], [34, 112, 162], rng);
        // Turquoise curling wave crest emblem
        c.disc(16, 18, 8, [28, 146, 186]);
        c.disc(16, 19, 6, [18, 88, 134]);
        c.rect(9, 19, 14, 6, [24, 118, 164]);
        c.line(9, 15, 14, 10, [132, 234, 246]);
        c.line(14, 10, 19, 11, [224, 250, 255]);
        c.line(19, 11, 21, 14, [132, 234, 246]);
        c.disc(16, 15, 2.2, [224, 250, 255]);
    } else if (name === 'wind') {
        paintElementalFrameBg(c, [66, 84, 98], [116, 142, 158], rng);
        // Ivory spiral gust emblem
        c.boxOutline(9, 9, 14, 14, [214, 228, 238]);
        c.boxOutline(10, 10, 12, 12, [244, 248, 252]);
        c.rect(19, 18, 4, 4, [116, 142, 158]); // open spiral tail
        c.boxOutline(12, 12, 8, 8, [226, 238, 246]);
        c.rect(12, 17, 2, 3, [116, 142, 158]);
        c.rect(15, 15, 2, 2, [252, 254, 255]);
        c.line(6, 16, 10, 16, [214, 228, 238]);
        c.line(21, 14, 26, 14, [214, 228, 238]);
    } else if (name === 'match') {
        // Dark room illuminated by warm glowing match
        paintDitherBand(c, 2, 2, 28, 28, [[14, 12, 18], [28, 20, 24]], rng);
        // Warm light pool
        c.disc(16, 13, 8, [56, 34, 22]);
        c.disc(16, 12, 5, [112, 62, 28]);
        // Hand holding matchstick from bottom-left
        c.line(5, 28, 12, 21, [168, 118, 86]);
        c.rect(9, 20, 5, 5, [196, 142, 106]);
        c.rect(12, 19, 3, 2, [218, 164, 126]);
        // Matchstick & sulfur head
        c.line(13, 20, 16, 14, [206, 174, 128]);
        c.put(16, 14, [148, 36, 32]);
        // Bright teardrop flame
        c.disc(16, 11, 2.6, [246, 136, 32]);
        c.rect(15, 8, 2, 4, [252, 214, 72]);
        c.put(16, 11, [255, 250, 212]);
    } else if (name === 'skull_and_roses') {
        // Moonlit dark garden backdrop
        paintDitherBand(c, 2, 2, 28, 28, [[18, 22, 44], [32, 38, 66], [22, 34, 28]], rng);
        c.disc(24, 7, 3, [228, 232, 244]);
        // Ivory skull centered
        c.disc(16, 14, 6, [226, 222, 206]);
        c.rect(12, 18, 8, 4, [204, 198, 182]);
        c.rect(12, 13, 3, 3, [26, 24, 34]);
        c.rect(17, 13, 3, 3, [26, 24, 34]);
        c.rect(15, 16, 2, 2, [34, 30, 42]);
        c.put(13, 20, [34, 30, 42]);
        c.put(15, 20, [34, 30, 42]);
        c.put(17, 20, [34, 30, 42]);
        c.put(19, 20, [34, 30, 42]);
        // Lush dark green leaves & crimson roses below
        c.rect(4, 22, 24, 7, [34, 78, 38]);
        for (const [rx, ry] of [[8, 24], [14, 25], [20, 24], [24, 25], [10, 20], [22, 20]]) {
            c.disc(rx, ry, 2.4, [156, 24, 36]);
            c.disc(rx - 0.5, ry - 0.5, 1.3, [218, 48, 62]);
            c.put(rx, ry, [248, 114, 122]);
        }
    } else if (name === 'stage') {
        // Spotlight floor & dark backstage
        paintDitherBand(c, 2, 2, 28, 20, [[22, 18, 32], [38, 30, 52]], rng);
        paintDitherBand(c, 2, 22, 28, 8, [[146, 108, 64], [96, 68, 38]], rng);
        // Spotlight cone on stage
        for (let y = 4; y <= 26; y++) {
            const half = 2 + Math.floor((y - 4) * 0.28);
            for (let x = 16 - half; x <= 16 + half; x++) {
                const cur = c.get(x, y);
                c.put(x, y, shadeRgb(cur, 42), 255);
            }
        }
        // Crimson theater curtains left, right, and top valance
        for (let y = 2; y <= 28; y++) {
            const fold = (y >> 1) & 1;
            const lw = 5 - Math.floor(y * 0.06);
            c.rect(2, y, lw, 1, fold ? [148, 24, 32] : [188, 36, 46]);
            c.rect(30 - lw, y, lw, 1, fold ? [148, 24, 32] : [188, 36, 46]);
        }
        c.rect(2, 2, 28, 4, [168, 28, 38]);
        c.line(2, 6, 29, 6, [232, 184, 58]);
        // Small performer silhouette on stage
        c.rect(15, 19, 2, 2, [24, 22, 32]);
        c.rect(14, 21, 4, 4, [24, 22, 32]);
    } else if (name === 'void') {
        // Starry abyss
        paintDitherBand(c, 2, 2, 28, 28, [[10, 12, 26], [24, 22, 52], [12, 10, 24]], rng);
        for (let i = 0; i < 24; i++) {
            const sx = 3 + Math.floor(rng() * 26);
            const sy = 3 + Math.floor(rng() * 26);
            c.put(sx, sy, i % 3 === 0 ? [246, 232, 178] : [184, 206, 242], 255);
        }
        // Luminous glowing portal/halo behind angelic winged figure
        c.disc(16, 13, 6, [68, 62, 124]);
        c.disc(16, 13, 3.5, [142, 132, 212]);
        // Spread wings
        for (let i = 0; i < 7; i++) {
            c.line(14 - i, 12 + Math.floor(i * 0.4), 6, 8 + i, [224, 228, 244]);
            c.line(18 + i, 12 + Math.floor(i * 0.4), 25, 8 + i, [224, 228, 244]);
        }
        // Robed central figure
        c.rect(15, 10, 2, 2, [246, 236, 212]);
        c.rect(14, 12, 4, 9, [232, 234, 248]);
        c.rect(15, 13, 2, 7, [168, 178, 224]);
    } else if (name === 'wither') {
        // Hellish nether sky & soul sand ground
        paintDitherBand(c, 2, 2, 28, 20, [[58, 22, 24], [108, 38, 34]], rng);
        paintDitherBand(c, 2, 22, 28, 8, [[74, 56, 44], [48, 36, 28]], rng);
        // Soul sand faces
        c.put(6, 25, [32, 22, 18]);
        c.put(8, 25, [32, 22, 18]);
        c.put(22, 26, [32, 22, 18]);
        c.put(24, 26, [32, 22, 18]);
        // 3-headed dark wither boss
        // Spine & ribcage
        c.rect(15, 13, 2, 11, [48, 50, 58]);
        c.rect(11, 14, 10, 2, [74, 78, 88]);
        c.rect(12, 17, 8, 2, [64, 68, 78]);
        c.rect(13, 20, 6, 2, [54, 58, 68]);
        // Center head
        c.rect(13, 6, 6, 6, [34, 36, 42]);
        c.rect(14, 8, 1, 1, [206, 234, 246]);
        c.rect(17, 8, 1, 1, [206, 234, 246]);
        // Left & right heads
        c.rect(6, 9, 5, 5, [38, 40, 48]);
        c.put(7, 11, [196, 228, 242]);
        c.put(9, 11, [196, 228, 242]);
        c.rect(21, 9, 5, 5, [38, 40, 48]);
        c.put(22, 11, [196, 228, 242]);
        c.put(24, 11, [196, 228, 242]);
    } else {
        throw new Error(`Unknown 32x32 painting: ${name}`);
    }

    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 64x32 painting (4x2 wide, 2px beveled frame -> interior 60x28 at 2..61, 2..29)
// ---------------------------------------------------------------------------

function buildPaintingFighters() {
    const c = makeCanvas(64, 32);
    const rng = makeRng('painting-fighters');

    // Dojo arena backdrop: parchment sky/wall & wooden floor
    paintDitherBand(c, 2, 2, 60, 20, [[218, 202, 168], [192, 172, 134]], rng);
    paintDitherBand(c, 2, 22, 60, 8, [[146, 104, 62], [112, 76, 42]], rng);
    // Dojo wall vertical panels & faint emblem
    for (const px of [12, 24, 39, 51]) {
        c.line(px, 2, px, 21, [164, 144, 108]);
    }
    c.disc(32, 12, 5, [196, 62, 52]);

    // Left fighter (blue gi, flying side kick toward center)
    c.disc(19, 11, 2.2, [224, 178, 138]); // head
    c.rect(18, 9, 3, 1, [38, 32, 28]); // hair
    c.rect(17, 13, 5, 6, [44, 82, 168]); // gi torso
    c.rect(17, 17, 5, 1, [28, 28, 36]); // black belt
    c.line(18, 19, 14, 25, [34, 64, 136]); // planted back leg
    c.line(19, 19, 15, 25, [34, 64, 136]);
    c.line(21, 17, 29, 15, [44, 82, 168]); // high extended kick!
    c.line(21, 18, 29, 16, [44, 82, 168]);
    c.rect(29, 14, 2, 2, [224, 178, 138]); // foot
    c.line(20, 14, 25, 12, [224, 178, 138]); // guard fist

    // Right fighter (crimson gi, dynamic roundhouse / block stance)
    c.disc(44, 10, 2.2, [218, 168, 128]);
    c.rect(43, 8, 3, 1, [32, 26, 24]);
    c.rect(42, 12, 5, 6, [184, 42, 42]);
    c.rect(42, 16, 5, 1, [28, 28, 36]);
    c.line(45, 18, 49, 25, [138, 32, 32]); // back leg
    c.line(46, 18, 50, 25, [138, 32, 32]);
    c.line(42, 17, 35, 14, [184, 42, 42]); // counter-kick
    c.line(42, 18, 35, 15, [184, 42, 42]);
    c.rect(33, 13, 2, 2, [218, 168, 128]);
    c.line(42, 13, 37, 12, [218, 168, 128]);

    // Impact sparks between kicks
    for (const [sx, sy] of [[31, 13], [32, 15], [31, 17], [33, 11]]) {
        c.put(sx, sy, [252, 224, 88]);
    }

    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 64x48 paintings (4x3, 2px beveled frame -> interior 60x44 at 2..61, 2..45)
// ---------------------------------------------------------------------------

function buildPaintingDonkeyKong() {
    const c = makeCanvas(64, 48);
    // Deep arcade cabinet black-indigo interior
    c.rect(2, 2, 60, 44, [14, 14, 24]);

    // Classic angled red steel girders (4 tiers)
    const drawGirder = (x0, x1, yBase, slope) => {
        for (let x = x0; x <= x1; x++) {
            const y = Math.round(yBase + (x - x0) * slope);
            c.put(x, y, [196, 46, 42]);
            c.put(x, y + 1, [142, 26, 28]);
            c.put(x, y + 2, [196, 46, 42]);
            if ((x & 3) === 0) c.put(x, y + 1, [238, 112, 92]);
        }
    };
    drawGirder(4, 59, 41, -0.04);
    drawGirder(6, 56, 31, 0.05);
    drawGirder(4, 56, 23, -0.05);
    drawGirder(10, 46, 13, 0.02);

    // Cyan ladders connecting tiers
    const drawLadder = (lx, y0, y1) => {
        for (let y = y0; y <= y1; y++) {
            c.put(lx, y, [78, 206, 238]);
            c.put(lx + 3, y, [78, 206, 238]);
            if ((y % 3) === 0) {
                c.put(lx + 1, y, [148, 232, 250]);
                c.put(lx + 2, y, [148, 232, 250]);
            }
        }
    };
    drawLadder(48, 33, 40);
    drawLadder(14, 22, 31);
    drawLadder(42, 14, 21);

    // Big brown ape at top-left girder + barrel stack
    c.rect(12, 5, 7, 7, [132, 74, 34]);
    c.rect(13, 6, 5, 2, [212, 162, 118]); // brow/muzzle
    c.put(14, 6, [24, 20, 20]);
    c.put(16, 6, [24, 20, 20]);
    c.rect(10, 8, 2, 4, [132, 74, 34]);
    c.rect(19, 8, 2, 4, [132, 74, 34]);
    // Stacked & rolling barrels
    for (const [bx, by] of [[5, 8], [5, 11], [27, 10], [32, 20], [22, 29]]) {
        c.rect(bx, by, 4, 3, [176, 112, 44]);
        c.rect(bx, by + 1, 4, 1, [96, 142, 212]);
    }

    // Rescued princess at top platform
    c.rect(28, 6, 3, 2, [246, 212, 74]);
    c.rect(28, 8, 3, 4, [238, 122, 178]);

    // Red-capped jumper climber on bottom/mid tier
    c.rect(20, 35, 3, 1, [212, 42, 38]);
    c.rect(20, 36, 3, 2, [238, 186, 144]);
    c.rect(19, 38, 4, 3, [46, 86, 192]);

    drawBeveledFrame(c);
    return c.toPNG();
}

function buildPaintingSkeleton() {
    const c = makeCanvas(64, 48);
    const rng = makeRng('painting-skeleton');

    // Deep gothic stone chamber + pointed archway
    paintDitherBand(c, 2, 2, 60, 44, [[22, 24, 32], [38, 42, 54], [26, 28, 36]], rng);
    // Gothic stone arch framing skeleton
    for (let y = 4; y <= 44; y++) {
        const archInset = y < 16 ? Math.round((16 - y) * 1.1) : 0;
        for (let x = 2; x < 62; x++) {
            if (x < 10 + archInset || x > 53 - archInset) {
                const stone = ((x >> 2) + (y >> 2)) % 2 === 0 ? [84, 88, 98] : [68, 72, 82];
                c.put(x, y, shadeRgb(stone, Math.round((rng() - 0.5) * 8)), 255);
            }
        }
    }
    // Stone pedestal floor
    paintDitherBand(c, 10, 40, 44, 6, [[74, 76, 84], [48, 50, 58]], rng);

    // Anatomical pixel skeleton centered at x=32
    const bone = [228, 222, 204];
    const boneShade = [168, 162, 146];
    const hollow = [22, 22, 28];
    // Skull
    c.disc(32, 13, 4.4, bone);
    c.rect(30, 16, 4, 3, boneShade);
    c.rect(29, 12, 2, 2, hollow);
    c.rect(33, 12, 2, 2, hollow);
    c.put(32, 14, hollow);
    // Spine & ribcage
    c.rect(31, 19, 2, 11, boneShade);
    for (let ry = 20; ry <= 26; ry += 2) {
        c.line(27, ry, 36, ry, bone);
    }
    c.rect(28, 28, 8, 3, boneShade); // pelvis
    // Arms & hands
    c.line(26, 20, 23, 29, bone);
    c.line(37, 20, 40, 29, bone);
    // Legs
    c.line(29, 31, 28, 41, bone);
    c.line(34, 31, 35, 41, bone);
    c.rect(26, 41, 3, 1, boneShade);
    c.rect(35, 41, 3, 1, boneShade);

    drawBeveledFrame(c);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 64x64 paintings (4x4 grand canvases, 2px beveled frame -> interior 60x60 at 2..61)
// ---------------------------------------------------------------------------

function buildPaintingBurningSkull() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('painting-burning-skull');

    // Deep charcoal night sky & ember glow backdrop
    paintDitherBand(c, 2, 2, 60, 60, [[18, 12, 16], [42, 18, 16], [78, 24, 14]], rng);

    // Roaring orange-gold pixel flame aura around skull
    for (let y = 6; y <= 58; y++) {
        for (let x = 8; x <= 56; x++) {
            const dx = (x - 32) / 21;
            const dy = (y - 36) / 24;
            const tongue = Math.sin(x * 0.45) * 0.18 + Math.cos(x * 0.9) * 0.1;
            const d = dx * dx + dy * dy + tongue + (y < 24 ? (24 - y) * 0.012 : 0);
            if (d < 1.1) {
                const col = d < 0.55 ? [252, 212, 68] : (d < 0.85 ? [242, 122, 28] : [182, 42, 18]);
                c.put(x, y, shadeRgb(col, Math.round((rng() - 0.5) * 12)), 255);
            }
        }
    }

    // Large dramatic bone skull centered at (32, 34)
    c.disc(32, 30, 14, [218, 210, 192]);
    c.disc(31, 28, 11, [242, 236, 222]);
    c.rect(24, 38, 16, 11, [196, 188, 170]);
    c.rect(26, 40, 12, 8, [224, 216, 198]);
    // Deep sockets, nasal cavity, and teeth
    c.disc(26, 30, 3.6, [24, 16, 18]);
    c.disc(38, 30, 3.6, [24, 16, 18]);
    c.put(26, 30, [246, 134, 32]); // fiery glint in sockets
    c.put(38, 30, [246, 134, 32]);
    c.rect(30, 35, 4, 4, [28, 18, 20]);
    for (let tx = 25; tx <= 39; tx += 3) {
        c.rect(tx, 43, 1, 5, [34, 24, 24]);
    }
    // Floating embers
    for (let i = 0; i < 20; i++) {
        const ex = 8 + Math.floor(rng() * 48);
        const ey = 4 + Math.floor(rng() * 18);
        c.put(ex, ey, i % 2 === 0 ? [254, 216, 82] : [242, 114, 28]);
    }

    drawBeveledFrame(c);
    return c.toPNG();
}

function buildPaintingPigscene() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('painting-pigscene');

    // Crimson velvet drapery backdrop
    paintDitherBand(c, 2, 2, 60, 44, [[106, 22, 32], [148, 32, 44], [92, 18, 26]], rng);
    for (let x = 6; x < 58; x += 6) {
        c.line(x, 2, x, 45, [76, 14, 22]);
        c.line(x + 2, 2, x + 2, 45, [174, 48, 58]);
    }
    // Dark oak table/floor foreground
    paintDitherBand(c, 2, 46, 60, 16, [[98, 62, 36], [62, 38, 22]], rng);

    // Standing classical figure on left admiring portrait
    c.disc(16, 26, 4.2, [224, 178, 142]);
    c.rect(13, 21, 6, 3, [58, 38, 24]);
    c.rect(11, 30, 10, 16, [44, 58, 96]);
    c.rect(13, 31, 6, 13, [62, 82, 128]);
    c.rect(13, 46, 6, 12, [34, 42, 66]);
    c.line(21, 33, 28, 30, [224, 178, 142]); // hand gesture

    // Contoured pink pig standing prominently on right/center
    c.disc(42, 41, 10, [228, 138, 156]);
    c.rect(32, 35, 20, 13, [238, 152, 168]);
    c.rect(34, 36, 16, 7, [248, 182, 196]);
    c.rect(33, 48, 4, 9, [212, 122, 142]);
    c.rect(47, 48, 4, 9, [212, 122, 142]);
    c.rect(33, 55, 4, 2, [118, 74, 68]); // hooves
    c.rect(47, 55, 4, 2, [118, 74, 68]);
    c.line(52, 38, 55, 35, [228, 138, 156]); // curly tail
    c.put(54, 34, [248, 182, 196]);
    // Contoured pig head & snout
    c.disc(35, 28, 7, [242, 158, 176]);
    c.rect(29, 22, 12, 12, [242, 158, 176]);
    c.rect(31, 24, 8, 7, [250, 188, 202]);
    c.rect(32, 28, 6, 4, [224, 118, 142]); // snout
    c.put(33, 29, [92, 42, 54]);
    c.put(36, 29, [92, 42, 54]);
    c.rect(30, 25, 2, 2, [24, 24, 30]); // eyes
    c.rect(38, 25, 2, 2, [24, 24, 30]);
    c.rect(29, 19, 3, 3, [218, 124, 144]); // ears
    c.rect(38, 19, 3, 3, [218, 124, 144]);

    drawBeveledFrame(c);
    return c.toPNG();
}

function buildPaintingPointer() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('painting-pointer');

    // Mountain sunset/twilight sky & valley
    paintDitherBand(c, 2, 2, 60, 34, [[78, 122, 182], [116, 156, 204], [164, 192, 222], [228, 194, 148]], rng);
    // Soft cloud wisps
    c.rect(10, 7, 12, 3, [238, 236, 238]);
    c.rect(12, 6, 8, 2, [252, 248, 244]);
    c.rect(44, 10, 11, 3, [232, 226, 228]);
    // Distant blue-slate mountain range
    for (let x = 2; x <= 61; x++) {
        const peak = 26 - Math.round(Math.abs(Math.sin(x * 0.14)) * 9 + Math.cos(x * 0.25) * 3);
        for (let y = peak; y <= 36; y++) {
            c.put(x, y, y < peak + 3 ? [112, 134, 162] : [68, 84, 112], 255);
        }
    }
    // Grassy plain foreground
    paintDitherBand(c, 2, 36, 60, 26, [[86, 126, 54], [58, 92, 38], [42, 68, 28]], rng);

    // Tall central monolith/obelisk standing on hill
    c.rect(34, 14, 7, 26, [72, 76, 86]);
    c.rect(35, 14, 3, 26, [122, 128, 142]);
    c.line(34, 14, 37, 10, [148, 154, 168]);
    c.line(40, 14, 37, 10, [72, 76, 86]);
    c.rect(36, 12, 3, 2, [148, 154, 168]);

    // Classical robed figure on left pointing dramatically toward the monolith
    c.disc(16, 30, 3.5, [224, 178, 142]); // head
    c.rect(14, 26, 5, 2, [74, 48, 32]);
    c.rect(12, 34, 9, 17, [176, 54, 46]); // crimson cloak
    c.rect(14, 35, 5, 16, [226, 214, 188]); // ivory tunic
    c.rect(13, 51, 3, 8, [68, 48, 36]);
    c.rect(17, 51, 3, 8, [68, 48, 36]);
    // Outstretched pointing arm
    c.line(20, 35, 29, 28, [224, 178, 142]);
    c.line(20, 36, 29, 29, [224, 178, 142]);
    c.put(30, 27, [238, 194, 156]);

    drawBeveledFrame(c);
    return c.toPNG();
}

function buildPainting(name) {
    if (name in PAINTINGS_16 || name === 'back') return buildPainting16(name);
    if (['courbet', 'creebet', 'pool', 'sea', 'sunset'].includes(name)) return buildPainting32x16(name);
    if (['graham', 'wanderer'].includes(name)) return buildPainting16x32(name);
    if (['bust', 'earth', 'fire', 'water', 'wind', 'match', 'skull_and_roses', 'stage', 'void', 'wither'].includes(name)) {
        return buildPainting32x32(name);
    }
    if (name === 'fighters') return buildPaintingFighters();
    if (name === 'donkey_kong') return buildPaintingDonkeyKong();
    if (name === 'skeleton') return buildPaintingSkeleton();
    if (name === 'burning_skull') return buildPaintingBurningSkull();
    if (name === 'pigscene') return buildPaintingPigscene();
    if (name === 'pointer') return buildPaintingPointer();
    throw new Error(`Unknown painting target: ${name}`);
}

// ---------------------------------------------------------------------------
// Entrypoint & Shard Writer
// ---------------------------------------------------------------------------

export function buildCoreEffectsPaintings({ outDir } = {}) {
    const shardData = JSON.parse(readFileSync(join(REPO_ROOT, SHARD_FILE), 'utf8'));
    const mobEffects = shardData.mobEffects || [];
    const paintings = shardData.paintings || [];

    const entries = [];
    for (const target of mobEffects) {
        const match = target.match(/^assets\/minecraft\/textures\/mob_effect\/([a-z0-9_]+)\.png$/);
        if (!match) throw new Error(`Invalid mob_effect target path: ${target}`);
        entries.push({
            target,
            bytes: buildMobEffect(match[1]),
            recipe: 'hud-mob-effect-v1'
        });
    }
    for (const target of paintings) {
        const match = target.match(/^assets\/minecraft\/textures\/painting\/([a-z0-9_]+)\.png$/);
        if (!match) throw new Error(`Invalid painting target path: ${target}`);
        entries.push({
            target,
            bytes: buildPainting(match[1]),
            recipe: 'framed-canvas-painting-v1'
        });
    }

    const opts = {
        shard: 'core-effects-paintings',
        producer: 'core-effects-paintings',
        entries
    };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreEffectsPaintings();
    console.log(JSON.stringify(result, null, 2));
}
