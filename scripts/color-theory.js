// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isomorphic Perceptual Color Theory (OKLab / OKLCH) & Shader Color-Grading Engine
// Pure ESM shared across Browser UI (Palette Dock, Studio, Pixel Painter) and Node Services.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v, d = 3) => {
    const f = 10 ** d;
    return Math.round(v * f) / f;
};

export function parseHexRgb(hex) {
    const raw = String(hex || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(raw)) {
        return [
            parseInt(raw[0] + raw[0], 16),
            parseInt(raw[1] + raw[1], 16),
            parseInt(raw[2] + raw[2], 16)
        ];
    }
    if (!/^[0-9a-f]{6,8}$/i.test(raw)) return [128, 128, 128];
    return [
        parseInt(raw.slice(0, 2), 16),
        parseInt(raw.slice(2, 4), 16),
        parseInt(raw.slice(4, 6), 16)
    ];
}

export function rgbToHex(r, g, b) {
    const toByte = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function srgbToLinear(cByte) {
    const c = clamp(cByte / 255, 0, 1);
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(cLin) {
    const c = clamp(cLin, 0, 1);
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * (c ** (1 / 2.4)) - 0.055;
    return clamp(Math.round(s * 255), 0, 255);
}

export function rgbToOklab(rByte, gByte, bByte) {
    const r = srgbToLinear(rByte);
    const g = srgbToLinear(gByte);
    const b = srgbToLinear(bByte);

    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

    return {
        L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    };
}

export function oklabToRgb(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    return [linearToSrgb(rLin), linearToSrgb(gLin), linearToSrgb(bLin)];
}

export function hexToOklch(hex) {
    const [r, g, b] = parseHexRgb(hex);
    const lab = rgbToOklab(r, g, b);
    const C = Math.hypot(lab.a, lab.b);
    let H = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
    if (H < 0) H += 360;
    // Warmth: positive along amber/orange-yellow axis (~55 deg), negative along cyan-blue (~235 deg)
    const rad = ((H - 55) * Math.PI) / 180;
    const temperature = round(clamp(Math.cos(rad) * Math.min(1, C / 0.12), -1, 1), 3);
    return {
        hex: rgbToHex(r, g, b),
        L: round(lab.L, 4),
        C: round(C, 4),
        H: C < 0.004 ? 0 : round(H, 1),
        a: round(lab.a, 4),
        b: round(lab.b, 4),
        temperature,
        achromatic: C < 0.022
    };
}

export function oklchToHex(L, C, H) {
    if (L && typeof L === 'object') ({L, C, H} = L);
    let curC = Math.max(0, C);
    const clampedL = clamp(L, 0.02, 0.99);
    const rad = (H * Math.PI) / 180;
    // Simple gamut compression: binary step down chroma if linear RGB leaves [0, 1]
    for (let step = 0; step < 12; step++) {
        const a = curC * Math.cos(rad);
        const b = curC * Math.sin(rad);
        const l_ = clampedL + 0.3963377774 * a + 0.2158037573 * b;
        const m_ = clampedL - 0.1055613458 * a - 0.0638541728 * b;
        const s_ = clampedL - 0.0894841775 * a - 1.2914855480 * b;
        const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
        const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
        const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
        const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
        if (r >= -0.002 && r <= 1.002 && g >= -0.002 && g <= 1.002 && bl >= -0.002 && bl <= 1.002) {
            return rgbToHex(linearToSrgb(r), linearToSrgb(g), linearToSrgb(bl));
        }
        curC *= 0.86;
    }
    const [r, g, b] = oklabToRgb(clampedL, curC * Math.cos(rad), curC * Math.sin(rad));
    return rgbToHex(r, g, b);
}

export function hueDifference(h1, h2) {
    const diff = Math.abs((Number(h1) || 0) - (Number(h2) || 0)) % 360;
    return diff > 180 ? 360 - diff : diff;
}

export function oklabDistance(c1, c2) {
    const p1 = typeof c1 === 'string' ? hexToOklch(c1) : c1;
    const p2 = typeof c2 === 'string' ? hexToOklch(c2) : c2;
    return round(Math.hypot(p1.L - p2.L, p1.a - p2.a, p1.b - p2.b), 4);
}

// Profile a decoded RGBA buffer (16x16 or any sprite/tile) into perceptual OKLCH metrics.
export function profileRgbaTexels(rgba, width, height, {tintHex = null} = {}) {
    const tintRgb = tintHex ? parseHexRgb(tintHex) : null;
    let sumL = 0, sumA = 0, sumB = 0, minL = 1, maxL = 0, opaque = 0, translucent = 0;
    const hist = new Map();

    for (let i = 0; i < rgba.length; i += 4) {
        const alpha = rgba[i + 3];
        if (alpha < 16) continue;
        if (alpha < 245) translucent++;
        opaque++;
        const r = tintRgb ? Math.round((rgba[i] * tintRgb[0]) / 255) : rgba[i];
        const g = tintRgb ? Math.round((rgba[i + 1] * tintRgb[1]) / 255) : rgba[i + 1];
        const b = tintRgb ? Math.round((rgba[i + 2] * tintRgb[2]) / 255) : rgba[i + 2];
        const lab = rgbToOklab(r, g, b);
        sumL += lab.L;
        sumA += lab.a;
        sumB += lab.b;
        if (lab.L < minL) minL = lab.L;
        if (lab.L > maxL) maxL = lab.L;
        const qHex = rgbToHex(r & 0xf8, g & 0xf8, b & 0xf8);
        hist.set(qHex, (hist.get(qHex) || 0) + 1);
    }

    if (!opaque) {
        return {
            dominantHex: '#808080',
            meanHex: '#808080',
            L: 0.5,
            C: 0,
            H: 0,
            a: 0,
            b: 0,
            internalContrast: 0,
            temperature: 0,
            translucentRatio: 0,
            achromatic: true,
            swatches: []
        };
    }

    const meanL = sumL / opaque;
    const meanA = sumA / opaque;
    const meanB = sumB / opaque;
    const [mr, mg, mb] = oklabToRgb(meanL, meanA, meanB);
    const meanHex = rgbToHex(mr, mg, mb);
    const meanOklch = hexToOklch(meanHex);

    const topSwatches = [...hist.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([hex, count]) => ({hex, share: round(count / opaque, 3)}));

    return {
        dominantHex: topSwatches[0]?.hex || meanHex,
        meanHex,
        L: meanOklch.L,
        C: meanOklch.C,
        H: meanOklch.H,
        a: round(meanA, 4),
        b: round(meanB, 4),
        internalContrast: round(maxL - minL, 4),
        temperature: meanOklch.temperature,
        translucentRatio: round(translucent / opaque, 3),
        achromatic: meanOklch.achromatic,
        swatches: topSwatches
    };
}

// Evaluate perceptual color-theory harmony between two adjacent or co-occurring blocks/colors.
export function evaluatePairHarmony(colorA, colorB, {sameMaterialFamily = false} = {}) {
    const a = typeof colorA === 'string' ? hexToOklch(colorA) : colorA;
    const b = typeof colorB === 'string' ? hexToOklch(colorB) : colorB;
    const deltaL = round(Math.abs(a.L - b.L), 4);
    const deltaC = round(Math.abs(a.C - b.C), 4);
    const deltaH = (a.achromatic || b.achromatic) ? 0 : round(hueDifference(a.H, b.H), 1);
    const deltaE = oklabDistance(a, b);

    let relation = 'balanced-contrast';
    let quality = 'harmonious';
    let score = 82;
    let note = 'Clear perceptual value or temperature separation.';

    // 1. Value collapse between two distinct materials (e.g. blackstone vs obsidian in shadow)
    if (!sameMaterialFamily && deltaL < 0.036 && deltaE < 0.055) {
        relation = 'value-collapse';
        quality = 'defect';
        score = 32;
        note = `Adjacent materials collapse in value (|dL|=${deltaL.toFixed(3)}, dE=${deltaE.toFixed(3)}); separate lightness by >=0.07 or shift temperature.`;
    } else if (!a.achromatic && !b.achromatic && a.C > 0.085 && b.C > 0.085 && deltaL < 0.055 && deltaH > 42 && deltaH < 105) {
        // 2. High-chroma muddying clash at nearly identical lightness
        relation = 'chroma-clash';
        quality = 'warning';
        score = 46;
        note = `High-chroma neighbors (${deltaH}° apart) compete at similar lightness (|dL|=${deltaL.toFixed(3)}); mute the structural base to C<=0.05.`;
    } else if (a.achromatic && b.achromatic) {
        relation = deltaL >= 0.08 ? 'achromatic-step' : 'tonal-neutral';
        score = deltaL >= 0.08 ? 90 : 76;
        note = 'Neutral architectural value pairing.';
    } else if ((a.achromatic && b.C >= 0.055) || (b.achromatic && a.C >= 0.055) || (Math.min(a.C, b.C) < 0.035 && Math.max(a.C, b.C) >= 0.075)) {
        relation = 'neutral-accent';
        score = 94;
        note = 'Classic 60-30-10 pairing: low-chroma structural ground anchors a chromatic accent.';
    } else if (deltaH <= 16) {
        relation = 'monochromatic';
        score = deltaL >= 0.06 ? 91 : 78;
        note = 'Monochromatic hue continuity stepped by lightness.';
    } else if (deltaH <= 42) {
        relation = 'analogous';
        score = 92;
        note = `Analogous hue progression (${deltaH}° hue step).`;
    } else if (deltaH >= 160) {
        relation = 'complementary';
        score = deltaC >= 0.03 || deltaL >= 0.08 ? 93 : 80;
        note = `Complementary warm/cool tension (${deltaH}° opposition).`;
    } else if (deltaH >= 138 && deltaH < 160) {
        relation = 'split-complementary';
        score = 91;
        note = `Split-complementary harmony (${deltaH}° separation).`;
    } else if (deltaH >= 108 && deltaH < 138) {
        relation = 'triadic';
        score = Math.min(a.C, b.C) <= 0.075 ? 88 : 74;
        note = `Triadic hue triad (${deltaH}° interval).`;
    } else if (Math.sign(a.temperature) !== Math.sign(b.temperature) && Math.abs(a.temperature - b.temperature) >= 0.35) {
        relation = 'warm-cool-contrast';
        score = 87;
        note = 'Warm-against-cool material contrast.';
    }

    return {
        relation,
        quality,
        score,
        deltaL,
        deltaC,
        deltaH,
        deltaE,
        note
    };
}

// Generate deterministic color-theory harmony swatches in perceptual OKLCH space
// for the Studio Palette Dock, Pixel Painter, and design-properties authoring.
export function generateHarmonySwatches(baseHex, mode = 'analogous') {
    const base = hexToOklch(baseHex);
    const L = clamp(base.L, 0.22, 0.86);
    const C = base.C < 0.02 ? 0.065 : clamp(base.C, 0.03, 0.16);
    const H = base.H || 65;
    const wrap = h => ((h % 360) + 360) % 360;

    if (mode === 'value-ramp') {
        return [0.24, 0.39, 0.55, 0.71, 0.85].map((lv, idx) => ({
            role: ['deep-shadow', 'shadow', 'midtone', 'light', 'highlight'][idx],
            hex: oklchToHex(lv, C * (idx === 0 || idx === 4 ? 0.78 : 1), wrap(H + (idx - 2) * 4))
        }));
    }
    if (mode === 'complementary') {
        return [
            {role: 'dominant-60', hex: oklchToHex(clamp(L * 0.85, 0.24, 0.68), Math.min(C, 0.045), H)},
            {role: 'base-shade', hex: oklchToHex(clamp(L * 0.62, 0.18, 0.52), Math.min(C, 0.04), wrap(H - 8))},
            {role: 'secondary-30', hex: oklchToHex(clamp(L * 1.06, 0.34, 0.82), C * 0.85, wrap(H + 14))},
            {role: 'complement-10', hex: oklchToHex(clamp(0.68, 0.48, 0.84), Math.max(C, 0.11), wrap(H + 180))},
            {role: 'complement-deep', hex: oklchToHex(clamp(0.42, 0.26, 0.58), Math.max(C * 0.8, 0.075), wrap(H + 180))}
        ];
    }
    if (mode === 'split-complementary') {
        return [
            {role: 'dominant-60', hex: oklchToHex(L, Math.min(C, 0.05), H)},
            {role: 'base-dark', hex: oklchToHex(clamp(L - 0.18, 0.18, 0.7), Math.min(C, 0.045), H)},
            {role: 'split-a', hex: oklchToHex(clamp(L + 0.08, 0.38, 0.82), Math.max(C, 0.095), wrap(H + 150))},
            {role: 'split-b', hex: oklchToHex(clamp(L + 0.04, 0.35, 0.8), Math.max(C, 0.095), wrap(H + 210))},
            {role: 'highlight', hex: oklchToHex(clamp(L + 0.22, 0.55, 0.9), C * 0.6, H)}
        ];
    }
    if (mode === 'triadic') {
        return [
            {role: 'dominant-60', hex: oklchToHex(L, Math.min(C, 0.055), H)},
            {role: 'triad-secondary', hex: oklchToHex(clamp(L + 0.04, 0.32, 0.78), Math.min(Math.max(C, 0.08), 0.11), wrap(H + 120))},
            {role: 'triad-accent', hex: oklchToHex(clamp(L + 0.12, 0.45, 0.85), Math.max(C, 0.11), wrap(H + 240))},
            {role: 'neutral-anchor', hex: oklchToHex(0.32, 0.018, H)},
            {role: 'warm-highlight', hex: oklchToHex(0.82, 0.045, wrap(H + 15))}
        ];
    }
    // Default: analogous
    return [
        {role: 'cool-neighbor', hex: oklchToHex(clamp(L - 0.12, 0.2, 0.74), C * 0.9, wrap(H - 28))},
        {role: 'sub-dominant', hex: oklchToHex(clamp(L - 0.04, 0.24, 0.78), C, wrap(H - 14))},
        {role: 'key-color', hex: base.hex},
        {role: 'warm-neighbor', hex: oklchToHex(clamp(L + 0.07, 0.3, 0.84), C, wrap(H + 14))},
        {role: 'light-accent', hex: oklchToHex(clamp(L + 0.16, 0.38, 0.9), C * 0.85, wrap(H + 28))}
    ];
}

// Organize a weighted list of blocks/colors in a world scene or biome into a 60-30-10
// architectural color-theory palette with overall harmony diagnostics.
export function organizeScenePalette(entries = []) {
    const valid = entries
        .filter(e => e && (e.color || e.hex) && (e.weight ?? 1) > 0)
        .map(e => {
            const c = e.color || hexToOklch(e.hex);
            return {...e, color: c, weight: Number(e.weight ?? 1)};
        })
        .sort((a, b) => b.weight - a.weight);

    const totalWeight = valid.reduce((s, e) => s + e.weight, 0) || 1;
    const dominantBase = [];
    const secondaryStructure = [];
    const focalAccents = [];

    for (const item of valid) {
        const share = round(item.weight / totalWeight, 4);
        const enriched = {
            id: item.id,
            pack: item.pack || 'core',
            hex: item.color.hex,
            L: item.color.L,
            C: item.color.C,
            H: item.color.H,
            temperature: item.color.temperature,
            emissive: Boolean(item.emissive),
            share
        };
        if (item.emissive || (item.color.C >= 0.095 && share <= 0.18)) {
            focalAccents.push(enriched);
        } else if (dominantBase.reduce((s, x) => s + x.share, 0) < 0.58 && item.color.C < 0.085) {
            dominantBase.push(enriched);
        } else if (secondaryStructure.reduce((s, x) => s + x.share, 0) < 0.32) {
            secondaryStructure.push(enriched);
        } else {
            focalAccents.push(enriched);
        }
    }

    const baseShare = round(dominantBase.reduce((s, x) => s + x.share, 0), 3);
    const secondaryShare = round(secondaryStructure.reduce((s, x) => s + x.share, 0), 3);
    const accentShare = round(focalAccents.reduce((s, x) => s + x.share, 0), 3);

    const weightedL = round(valid.reduce((s, e) => s + e.color.L * e.weight, 0) / totalWeight, 3);
    const weightedC = round(valid.reduce((s, e) => s + e.color.C * e.weight, 0) / totalWeight, 3);
    const weightedTemp = round(valid.reduce((s, e) => s + e.color.temperature * e.weight, 0) / totalWeight, 3);

    const anchorHex = dominantBase[0]?.hex || valid[0]?.color.hex || '#7a7a7a';
    const recommendedHarmony = generateHarmonySwatches(anchorHex, weightedTemp < -0.1 ? 'complementary' : 'split-complementary');

    return {
        ratio60_30_10: {dominant: baseShare, secondary: secondaryShare, accent: accentShare},
        metrics: {
            meanLightness: weightedL,
            meanChroma: weightedC,
            temperatureBias: weightedTemp,
            mood: weightedL < 0.36 ? 'deep-atmospheric' : weightedL > 0.66 ? 'high-key-airy' : 'midtone-grounded',
            temperatureLabel: weightedTemp > 0.16 ? 'warm' : weightedTemp < -0.16 ? 'cool' : 'neutral-balanced'
        },
        tiers: {
            dominantBase: dominantBase.slice(0, 6),
            secondaryStructure: secondaryStructure.slice(0, 6),
            focalAccents: focalAccents.slice(0, 6)
        },
        recommendedSwatches: recommendedHarmony
    };
}

// Synthesize a deterministic Bliss / Iris / LabPBR 1.3 shader & color-grading profile
// tailored to a biome or connected multi-mod structure scene.
export function deriveShaderGradingProfile({
    palette,
    biomeEffects = null,
    emissiveShare = 0,
    metallicShare = 0,
    foliageShare = 0,
    translucentShare = 0,
    pbrCoveredBlocks = 0,
    totalDistinctBlocks = 1
} = {}) {
    const meanL = palette?.metrics?.meanLightness ?? 0.5;
    const temp = palette?.metrics?.temperatureBias ?? 0;

    // Prevent shadow collapse on dark deepslate/blackstone/obsidian/smeltery scenes
    const shadowLift = meanL < 0.34 ? round(0.08 + (0.34 - meanL) * 0.35, 3)
        : meanL < 0.44 ? round((0.44 - meanL) * 0.35, 3) : 0;
    const exposureBias = meanL < 0.36 ? '+0.25 EV' : meanL > 0.68 ? '-0.15 EV' : '0.00 EV';
    const contrastCurve = meanL < 0.35 ? 'soft-toe-filmic' : emissiveShare > 0.06 ? 'high-dynamic-aces' : 'balanced-filmic';

    const fogHex = biomeEffects?.fogColor || (temp < -0.12 ? '#24384a' : temp > 0.15 ? '#3a2d24' : '#2c353d');
    const fogOklch = hexToOklch(fogHex);
    const shadowTintHex = oklchToHex(0.28, clamp(Math.max(fogOklch.C, 0.035), 0.025, 0.075), fogOklch.H || (temp < 0 ? 235 : 210));

    const topAccent = palette?.tiers?.focalAccents?.[0];
    const hiHue = topAccent && !topAccent.emissive ? topAccent.H : topAccent?.emissive ? topAccent.H : (temp < -0.1 ? 65 : 75);
    const highlightTintHex = oklchToHex(0.86, 0.055, hiHue || 72);

    const pbrCoverageRatio = round(pbrCoveredBlocks / Math.max(1, totalDistinctBlocks), 3);

    return {
        colorGrading: {
            exposureBias,
            shadowLift,
            contrastCurve,
            temperatureShiftKelvin: Math.round(-temp * 450),
            splitToning: {
                shadowTintHex,
                highlightTintHex,
                balance: round(clamp(emissiveShare * 2.5 - 0.1, -0.35, 0.45), 2)
            }
        },
        effects: {
            bloomIntensity: round(clamp(0.22 + emissiveShare * 2.4, 0.18, 0.85), 2),
            emissiveLuminanceGain: round(clamp(1.0 + emissiveShare * 3.0, 1.0, 2.2), 2),
            subsurfaceScatteringWeight: round(clamp(0.15 + foliageShare * 1.35, 0.1, 0.9), 2),
            specularReflectionGain: round(clamp(0.35 + metallicShare * 1.1 + translucentShare * 0.6, 0.25, 1.0), 2),
            volumetricFogDensity: biomeEffects?.fogColor ? 0.48 : round(clamp(0.22 + translucentShare * 0.5, 0.18, 0.65), 2),
            ambientOcclusionStrength: meanL < 0.34 ? 0.62 : 0.82
        },
        pbrReadiness: {
            coveredBlocks: pbrCoveredBlocks,
            totalDistinctBlocks,
            coverageRatio: pbrCoverageRatio,
            status: pbrCoverageRatio >= 0.95 ? 'complete' : pbrCoverageRatio >= 0.6 ? 'partial' : 'needs-pbr-sync'
        }
    };
}
