// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Deterministic Bliss Shader + LabPBR 1.3 software preview renderer.
// Evaluates _n.png tangent normals & AO, _s.png smoothness/F0/SSS/emissive,
// 3D sub-voxel sun shadows, local emissive point-light bounce, bloom, and ACES split-tone grading.
import {lockedFaceUV} from './uv-lock.mjs';

const YAW = Math.PI / 8;

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function srgbToLinear(c255) {
    const c = c255 / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(lin) {
    const c = clamp(lin, 0, 1);
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(clamp(s * 255, 0, 255));
}

// ACES Filmic tone-mapping curve (Narkowicz approximation used widely in shader packs)
function acesTonemap(x) {
    const v = Math.max(0, x);
    return (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
}

function normalize3(v) {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
}

function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Transform model-space point [0..16] by element rotation + blockstate apply + block offset [bx, by, bz]
// Returns { world: [wx, wy, wz], screen: [sx, sy, sz] } where world is in texel units (16 = 1 block).
function transformVertex(point, rotation, pitch, apply = {}, blockPos = [0, 0, 0]) {
    const p = [point[0], point[1], point[2]];
    if (rotation?.angle) {
        const {origin = [0, 0, 0], axis, angle, rescale} = rotation;
        const i = ('xyz'.indexOf(axis) + 1) % 3;
        const j = (i + 1) % 3;
        const c = Math.cos((angle * Math.PI) / 180);
        const s = Math.sin((angle * Math.PI) / 180);
        const a = p[i] - origin[i];
        const b = p[j] - origin[j];
        p[i] = origin[i] + (a * c - b * s) / (rescale ? c : 1);
        p[j] = origin[j] + (a * s + b * c) / (rescale ? c : 1);
    }
    let [x, y, z] = [p[0] - 8, p[1] - 8, p[2] - 8];
    if (apply.x === 90) [y, z] = [z, -y];
    else if (apply.x === 180) [y, z] = [-y, -z];
    else if (apply.x === 270) [y, z] = [-z, y];
    if (apply.y === 90) [x, z] = [-z, x];
    else if (apply.y === 180) [x, z] = [-x, -z];
    else if (apply.y === 270) [x, z] = [z, -x];

    const wx = x + 8 + blockPos[0] * 16;
    const wy = y + 8 + blockPos[1] * 16;
    const wz = z + 8 + blockPos[2] * 16;

    const cx = wx - 8;
    const cy = wy - 8;
    const cz = wz - 8;
    const forward = -cx * Math.sin(YAW) - cz * Math.cos(YAW);
    const sx = -cx * Math.cos(YAW) + cz * Math.sin(YAW);
    const sy = -cy * Math.cos(pitch) + forward * Math.sin(pitch);
    const sz = cy * Math.sin(pitch) + forward * Math.cos(pitch);
    return {world: [wx, wy, wz], screen: [sx, sy, sz]};
}

export function buildBlissFaces(instances, pitch) {
    const out = [];
    for (const {elements, pos} of instances) {
        for (const element of elements) {
            const {from, to, rotation} = element;
            const [x, y, z] = from;
            const [X, Y, Z] = to;
            const corners = {
                north: [[x, y, z], [x, Y, z], [X, Y, z], [X, y, z]],
                south: [[X, y, Z], [X, Y, Z], [x, Y, Z], [x, y, Z]],
                east: [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]],
                west: [[x, y, Z], [x, Y, Z], [x, Y, z], [x, y, z]],
                up: [[x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]],
                down: [[x, y, Z], [x, y, z], [X, y, z], [X, y, Z]]
            };
            for (const [dir, face] of Object.entries(element.faces || {})) {
                const verts = corners[dir].map(pt => transformVertex(pt, rotation, pitch, element.apply, pos));
                const w0 = verts[0].world;
                const w1 = verts[1].world;
                const w3 = verts[3].world;
                // Edge vectors along u (0->1) and v (0->3)
                const eu = [w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]];
                const ev = [w3[0] - w0[0], w3[1] - w0[1], w3[2] - w0[2]];
                // Vertex order is outward. UV flips must never reverse the surface.
                const N = normalize3([
                    eu[1] * ev[2] - eu[2] * ev[1],
                    eu[2] * ev[0] - eu[0] * ev[2],
                    eu[0] * ev[1] - eu[1] * ev[0]
                ]);
                const uv = lockedFaceUV({from, to}, dir, face, element.apply?.uvlock ? element.apply : {});
                // UV locking and quarter turns can swap or mirror either axis.
                // The generated normal maps encode +V down the texture.
                const axis = i => {
                    const du = uv[1][i] - uv[0][i], dv = uv[3][i] - uv[0][i];
                    return normalize3(eu.map((coord, j) => coord * du + ev[j] * dv));
                };
                const T = axis(0), B = axis(1);

                out.push({
                    points: verts.map(v => [v.screen[0], v.screen[1], v.screen[2]]),
                    worldCorners: [w0, w1, verts[2].world, w3],
                    N,
                    T,
                    B,
                    uv,
                    texture: face.texture,
                    unshaded: element.shade === false
                });
            }
        }
    }
    return out;
}

// Fast dynamic 0.25-block (4-texel) 3D occupancy grid for soft sun shadow marching & point-light discovery
// Scales automatically from 1x (4×3×4) alcoves up to 4x (16×10×16) grand biome vistas!
function buildSubVoxelLightingField(instances, textures, pbrMaps) {
    const STEP = 4;
    let minBX = 0, maxBX = 4, minBY = 0, maxBY = 4, minBZ = 0, maxBZ = 4;
    for (const {pos} of instances) {
        if (pos[0] < minBX) minBX = pos[0];
        if (pos[0] + 1 > maxBX) maxBX = pos[0] + 1;
        if (pos[1] < minBY) minBY = pos[1];
        if (pos[1] + 1 > maxBY) maxBY = pos[1] + 1;
        if (pos[2] < minBZ) minBZ = pos[2];
        if (pos[2] + 1 > maxBZ) maxBZ = pos[2] + 1;
    }
    const OX = Math.floor(minBX * 16) - 16;
    const OY = Math.floor(minBY * 16) - 16;
    const OZ = Math.floor(minBZ * 16) - 16;
    const GX = Math.min(96, Math.max(24, Math.ceil(((maxBX * 16 + 16) - OX) / STEP)));
    const GY = Math.min(64, Math.max(20, Math.ceil(((maxBY * 16 + 16) - OY) / STEP)));
    const GZ = Math.min(96, Math.max(24, Math.ceil(((maxBZ * 16 + 16) - OZ) / STEP)));
    const grid = new Uint8Array(GX * GY * GZ);
    const pointLights = [];
    const shadowAlphaCache = new Map();

    const cellIdx = (ix, iy, iz) => (iy * GZ + iz) * GX + ix;

    for (const {elements, pos} of instances) {
        let emitterR = 0, emitterG = 0, emitterB = 0, emitterWeight = 0;

        for (const el of elements) {
            const sampleTexKey = Object.values(el.faces || {})[0]?.texture;
            const diffTex = sampleTexKey ? textures.get(sampleTexKey) : null;
            const specTex = sampleTexKey ? pbrMaps.get(sampleTexKey)?.specular : null;

            let castsShadow = true;
            if (diffTex && sampleTexKey) {
                if (shadowAlphaCache.has(sampleTexKey)) {
                    castsShadow = shadowAlphaCache.get(sampleTexKey);
                } else {
                    let opaqueCount = 0;
                    const total = (diffTex.width * diffTex.height) || 1;
                    for (let i = 0; i < diffTex.data.length; i += 4) {
                        if (diffTex.data[i + 3] > 220) opaqueCount++;
                    }
                    castsShadow = opaqueCount / total >= 0.48;
                    shadowAlphaCache.set(sampleTexKey, castsShadow);
                }
            }

            const isHeuristicEmitter = /(fire|flame|torch|lantern|glow|lava|ember|soul|portal|beacon|bulb|candle|shroomlight|froglight|amethyst|sculk|magma|laser|screen|holo|flux|fluix|core)/i.test(sampleTexKey || '');
            if (specTex && diffTex) {
                const len = Math.min(diffTex.data.length, specTex.data.length);
                for (let i = 0; i < len; i += 4) {
                    if (diffTex.data[i + 3] < 40) continue;
                    const sA = specTex.data[i + 3];
                    if (sA < 252) {
                        const em = sA / 254;
                        emitterR += srgbToLinear(diffTex.data[i]) * em;
                        emitterG += srgbToLinear(diffTex.data[i + 1]) * em;
                        emitterB += srgbToLinear(diffTex.data[i + 2]) * em;
                        emitterWeight += em;
                    }
                }
            } else if (el.shade === false && isHeuristicEmitter && diffTex) {
                for (let i = 0; i < diffTex.data.length; i += 4) {
                    if (diffTex.data[i + 3] < 40) continue;
                    const lum = (diffTex.data[i] + diffTex.data[i + 1] + diffTex.data[i + 2]) / (3 * 255);
                    if (lum > 0.55) {
                        emitterR += srgbToLinear(diffTex.data[i]);
                        emitterG += srgbToLinear(diffTex.data[i + 1]);
                        emitterB += srgbToLinear(diffTex.data[i + 2]);
                        emitterWeight += 0.6;
                    }
                }
            }

            if (castsShadow && !el.rotation?.angle) {
                const c0 = transformVertex(el.from, null, 0, el.apply, pos).world;
                const c1 = transformVertex(el.to, null, 0, el.apply, pos).world;
                const x0 = Math.max(0, Math.floor((Math.min(c0[0], c1[0]) - OX) / STEP));
                const x1 = Math.min(GX - 1, Math.floor((Math.max(c0[0], c1[0]) - 0.1 - OX) / STEP));
                const y0 = Math.max(0, Math.floor((Math.min(c0[1], c1[1]) - OY) / STEP));
                const y1 = Math.min(GY - 1, Math.floor((Math.max(c0[1], c1[1]) - 0.1 - OY) / STEP));
                const z0 = Math.max(0, Math.floor((Math.min(c0[2], c1[2]) - OZ) / STEP));
                const z1 = Math.min(GZ - 1, Math.floor((Math.max(c0[2], c1[2]) - 0.1 - OZ) / STEP));
                for (let iy = y0; iy <= y1; iy++) {
                    for (let iz = z0; iz <= z1; iz++) {
                        for (let ix = x0; ix <= x1; ix++) {
                            grid[cellIdx(ix, iy, iz)] = 1;
                        }
                    }
                }
            }
        }

        if (emitterWeight > 4 && pointLights.length < 24) {
            const cr = emitterR / emitterWeight;
            const cg = emitterG / emitterWeight;
            const cb = emitterB / emitterWeight;
            const peak = Math.max(cr, cg, cb, 0.01);
            pointLights.push({
                pos: [pos[0] * 16 + 8, pos[1] * 16 + 9, pos[2] * 16 + 8],
                color: [(cr / peak) * 1.15, (cg / peak) * 1.15, (cb / peak) * 1.15],
                strength: clamp(emitterWeight / 42, 0.35, 1.45)
            });
        }
    }

    const maxSteps = Math.min(26, Math.max(11, Math.ceil(Math.max(GX, GZ) * 0.45)));
    function traceSunVisibility(wx, wy, wz, sunDir) {
        let vis = 1.0;
        for (let step = 1; step <= maxSteps; step++) {
            const dist = 3.2 + step * 3.8;
            const sx = wx + sunDir[0] * dist;
            const sy = wy + sunDir[1] * dist;
            const sz = wz + sunDir[2] * dist;
            const ix = Math.floor((sx - OX) / STEP);
            const iy = Math.floor((sy - OY) / STEP);
            const iz = Math.floor((sz - OZ) / STEP);
            if (ix < 0 || ix >= GX || iy < 0 || iy >= GY || iz < 0 || iz >= GZ) break;
            if (grid[cellIdx(ix, iy, iz)]) {
                vis -= 0.38;
                if (vis <= 0.24) return 0.24;
            }
        }
        return Math.max(0.24, vis);
    }

    return {traceSunVisibility, pointLights};
}

// Render an isometric 3D scene using the Bliss Shader + LabPBR 1.3 material & atmospheric pipeline
export function renderBlissScene(instances, textures, pitch = 0.48, size = 360, {
    pbrMaps = new Map(),
    exposure = 1.08
} = {}) {
    const span = size * 2;
    const hdr = new Float32Array(span * span * 3);
    const emissiveMask = new Float32Array(span * span * 3);
    const depth = new Float64Array(span * span).fill(-Infinity);

    // Bliss twilight-horizon atmospheric backdrop gradient
    for (let y = 0; y < span; y++) {
        const t = y / span;
        const br = 0.018 + 0.022 * (1 - t);
        const bg = 0.026 + 0.036 * (1 - t);
        const bb = 0.048 + 0.056 * (1 - t);
        for (let x = 0; x < span; x++) {
            const o = (y * span + x) * 3;
            hdr[o] = br;
            hdr[o + 1] = bg;
            hdr[o + 2] = bb;
        }
    }

    const faces = buildBlissFaces(instances, pitch);
    const bounds = [[Infinity, -Infinity], [Infinity, -Infinity]];
    for (const face of faces) {
        for (const p of face.points) {
            for (let i = 0; i < 2; i++) {
                bounds[i][0] = Math.min(bounds[i][0], p[i]);
                bounds[i][1] = Math.max(bounds[i][1], p[i]);
            }
        }
    }
    const scale = (span * 0.92) / Math.max(...bounds.map(([lo, hi]) => hi - lo), 1);

    // Bliss Golden-Hour directional sun (shining into the open (-x, -z) corner pocket) & camera view vector
    const sunDir = normalize3([-0.52, 0.74, -0.44]);
    const viewDir = normalize3([
        -Math.sin(YAW) * Math.cos(pitch),
        Math.sin(pitch),
        -Math.cos(YAW) * Math.cos(pitch)
    ]);
    const halfVec = normalize3([sunDir[0] + viewDir[0], sunDir[1] + viewDir[1], sunDir[2] + viewDir[2]]);

    const sunColor = [1.48, 1.24, 0.98];   // Warm golden sun
    const skyColor = [0.24, 0.34, 0.52];   // Cool atmospheric sky dome
    const bounceColor = [0.16, 0.13, 0.11]; // Warm ground bounce

    const {traceSunVisibility, pointLights} = buildSubVoxelLightingField(instances, textures, pbrMaps);

    const sampleTexelOffset = (uv, axis, length, u, v) => {
        const start = uv[0][axis];
        const coord = start + u * (uv[1][axis] - start) + v * (uv[3][axis] - start);
        return Math.max(0, Math.min(length - 1, Math.floor((coord * length) / 16)));
    };

    for (const face of faces) {
        for (const p of face.points) {
            for (let i = 0; i < 2; i++) {
                p[i] = span / 2 + (p[i] - (bounds[i][0] + bounds[i][1]) / 2) * scale;
            }
        }
        const [a, b, , d] = face.points;
        const dx = b[0] - a[0], dy = b[1] - a[1], ex = d[0] - a[0], ey = d[1] - a[1];
        const det = dx * ey - dy * ex;
        if (det >= -1e-9) continue;

        const diffTex = textures.get(face.texture);
        if (!diffTex) continue;
        const pbr = pbrMaps.get(face.texture) || null;
        const normTex = pbr?.normal || null;
        const specTex = pbr?.specular || null;

        const xs = face.points.map(p => p[0]);
        const ys = face.points.map(p => p[1]);
        const left = Math.max(0, Math.floor(Math.min(...xs)));
        const right = Math.min(span, Math.ceil(Math.max(...xs)));
        const top = Math.max(0, Math.floor(Math.min(...ys)));
        const bottom = Math.min(span, Math.ceil(Math.max(...ys)));

        const [w0, w1, , w3] = face.worldCorners;

        for (let py = top; py < bottom; py++) {
            for (let px = left; px < right; px++) {
                const spx = px + 0.5 - a[0];
                const spy = py + 0.5 - a[1];
                const u = (ey * spx - ex * spy) / det;
                const v = (dx * spy - dy * spx) / det;
                if (u < 0 || v < 0 || u > 1 || v > 1) continue;

                const z = a[2] + u * (b[2] - a[2]) + v * (d[2] - a[2]);
                const pixIdx = py * span + px;
                if (z <= depth[pixIdx]) continue;

                const tx = sampleTexelOffset(face.uv, 0, diffTex.width, u, v);
                const ty = sampleTexelOffset(face.uv, 1, diffTex.height, u, v);
                const tOff = 4 * (ty * diffTex.width + tx);
                if (diffTex.data[tOff + 3] < 26) continue;
                depth[pixIdx] = z;

                const albR = srgbToLinear(diffTex.data[tOff]);
                const albG = srgbToLinear(diffTex.data[tOff + 1]);
                const albB = srgbToLinear(diffTex.data[tOff + 2]);

                // World coordinates at this sample
                const wx = w0[0] + u * (w1[0] - w0[0]) + v * (w3[0] - w0[0]);
                const wy = w0[1] + u * (w1[1] - w0[1]) + v * (w3[1] - w0[1]);
                const wz = w0[2] + u * (w1[2] - w0[2]) + v * (w3[2] - w0[2]);

                // 1. Decode LabPBR 1.3 normal & AO (_n.png)
                let N = face.N;
                let texAo = 1.0;
                if (normTex && normTex.width === diffTex.width && normTex.height === diffTex.height) {
                    const tnx = (normTex.data[tOff] / 255) * 2 - 1;
                    const tny = (normTex.data[tOff + 1] / 255) * 2 - 1;
                    const tnz = Math.sqrt(Math.max(0.05, 1 - tnx * tnx - tny * tny));
                    texAo = 0.42 + 0.58 * (normTex.data[tOff + 2] / 255);
                    N = normalize3([
                        face.T[0] * tnx * 1.25 + face.B[0] * tny * 1.25 + face.N[0] * tnz,
                        face.T[1] * tnx * 1.25 + face.B[1] * tny * 1.25 + face.N[1] * tnz,
                        face.T[2] * tnx * 1.25 + face.B[2] * tny * 1.25 + face.N[2] * tnz
                    ]);
                }

                // 2. Decode LabPBR 1.3 specular (_s.png)
                const isEmitterTex = /(fire|flame|torch|lantern|glow|lava|ember|soul|portal|beacon|bulb|candle|shroomlight|froglight|amethyst|sculk|magma|laser|screen|holo|flux|fluix|core)/i.test(face.texture || '');
                let smoothness = 0.08;
                let isMetal = false;
                let dielectricF0 = 0.04;
                let sss = face.unshaded && !isEmitterTex ? 0.45 : 0.0;
                let emissive = (face.unshaded && isEmitterTex) ? 0.72 : 0.0;
                if (specTex && specTex.width === diffTex.width && specTex.height === diffTex.height) {
                    smoothness = specTex.data[tOff] / 255;
                    const sG = specTex.data[tOff + 1];
                    const sB = specTex.data[tOff + 2];
                    const sA = specTex.data[tOff + 3];
                    isMetal = sG >= 230;
                    dielectricF0 = isMetal ? 0.9 : clamp(0.03 + (sG / 255) * 0.22, 0.03, 0.24);
                    if (sB >= 65) sss = Math.max(sss, (sB - 64) / 191);
                    if (sA < 255) emissive = Math.max(emissive, Math.pow(sA / 254, 0.8));
                }

                // 3. Sun directional + soft 3D shadow + SSS wrap + hemisphere sky/bounce
                const ndotlRaw = dot3(N, sunDir);
                const ndotl = Math.max(0, ndotlRaw);
                const wrapDiffuse = sss > 0 ? Math.max(0, (ndotlRaw + 0.45 * sss) / (1 + 0.45 * sss)) * sss * 0.42 : 0;
                const shadow = ndotl > 0.01 || wrapDiffuse > 0.01
                    ? traceSunVisibility(wx + face.N[0] * 0.8, wy + face.N[1] * 0.8, wz + face.N[2] * 0.8, sunDir)
                    : 0.22;

                const skyWeight = (N[1] * 0.5 + 0.5) * texAo;
                const bounceWeight = (0.5 - N[1] * 0.5) * texAo;
                const diffuseScale = isMetal ? 0.28 : 1.0;

                let outR = albR * diffuseScale * ((ndotl + wrapDiffuse) * shadow * sunColor[0] + skyWeight * skyColor[0] + bounceWeight * bounceColor[0]);
                let outG = albG * diffuseScale * ((ndotl + wrapDiffuse) * shadow * sunColor[1] + skyWeight * skyColor[1] + bounceWeight * bounceColor[1]);
                let outB = albB * diffuseScale * ((ndotl + wrapDiffuse) * shadow * sunColor[2] + skyWeight * skyColor[2] + bounceWeight * bounceColor[2]);

                // Metallic sky reflection environment fill so metals read lustrous even in shaded pockets
                if (isMetal) {
                    const envBoost = (0.45 + 0.55 * smoothness) * texAo;
                    outR += albR * (skyColor[0] * 0.95 + 0.16) * envBoost;
                    outG += albG * (skyColor[1] * 0.95 + 0.15) * envBoost;
                    outB += albB * (skyColor[2] * 0.95 + 0.14) * envBoost;
                }

                // 4. Specular reflection (Blinn-Phong / Fresnel)
                if (smoothness > 0.12 || isMetal) {
                    const ndoth = Math.max(0, dot3(N, halfVec));
                    const ndotv = Math.max(0.05, dot3(N, viewDir));
                    const shininess = 6 + Math.pow(smoothness, 2.4) * 180;
                    const fresnel = dielectricF0 + (1 - dielectricF0) * Math.pow(1 - ndotv, 5);
                    const specLobe = Math.pow(ndoth, shininess) * (0.25 + 1.45 * smoothness) * shadow * fresnel;
                    const specTintR = isMetal ? albR * 1.25 + 0.08 : 1.0;
                    const specTintG = isMetal ? albG * 1.25 + 0.08 : 0.96;
                    const specTintB = isMetal ? albB * 1.25 + 0.08 : 0.90;
                    outR += specLobe * sunColor[0] * specTintR;
                    outG += specLobe * sunColor[1] * specTintG;
                    outB += specLobe * sunColor[2] * specTintB;
                }

                // 5. Local emissive point-light bounce from lanterns / smelters / controllers / beacons
                for (let li = 0; li < pointLights.length; li++) {
                    const pl = pointLights[li];
                    const ldx = pl.pos[0] - wx;
                    const ldy = pl.pos[1] - wy;
                    const ldz = pl.pos[2] - wz;
                    const distSq = ldx * ldx + ldy * ldy + ldz * ldz;
                    if (distSq > 2600 || distSq < 1) continue;
                    const dist = Math.sqrt(distSq);
                    const ldotn = Math.max(0.15, (ldx * N[0] + ldy * N[1] + ldz * N[2]) / dist);
                    const atten = (pl.strength * 220 * ldotn) / (distSq + 68);
                    outR += albR * pl.color[0] * atten;
                    outG += albG * pl.color[1] * atten;
                    outB += albB * pl.color[2] * atten;
                }

                // 6. Self-emissive LabPBR glow + bloom seed
                if (emissive > 0.01) {
                    const emGain = 1.65 * emissive;
                    const er = albR * emGain;
                    const eg = albG * emGain;
                    const eb = albB * emGain;
                    outR += er;
                    outG += eg;
                    outB += eb;
                    const hOff = pixIdx * 3;
                    emissiveMask[hOff] = er;
                    emissiveMask[hOff + 1] = eg;
                    emissiveMask[hOff + 2] = eb;
                } else {
                    const hOff = pixIdx * 3;
                    emissiveMask[hOff] = 0;
                    emissiveMask[hOff + 1] = 0;
                    emissiveMask[hOff + 2] = 0;
                }

                const hOff = pixIdx * 3;
                hdr[hOff] = outR;
                hdr[hOff + 1] = outG;
                hdr[hOff + 2] = outB;
            }
        }
    }

    if (!depth.some(Number.isFinite)) throw new Error('No visible faces');

    // 7. Screen-space depth crease Ambient Occlusion + downsample HDR to size × size
    const downHdr = new Float32Array(size * size * 3);
    const bloomSrc = new Float32Array(size * size * 3);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const p00 = (y * 2) * span + (x * 2);
            const p10 = p00 + 1;
            const p01 = p00 + span;
            const p11 = p01 + 1;

            // Subtle depth-discontinuity crease AO
            let ssao = 1.0;
            const zc = depth[p00];
            if (Number.isFinite(zc) && x > 1 && y > 1 && x < size - 2 && y < size - 2) {
                let occluders = 0;
                for (const [ox, oy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2]]) {
                    const zn = depth[(y * 2 + oy) * span + (x * 2 + ox)];
                    if (Number.isFinite(zn) && zn - zc > 1.8 && zn - zc < 22) occluders++;
                }
                ssao = 1.0 - occluders * 0.042;
            }

            const dst = (y * size + x) * 3;
            for (let c = 0; c < 3; c++) {
                const avg = (hdr[p00 * 3 + c] + hdr[p10 * 3 + c] + hdr[p01 * 3 + c] + hdr[p11 * 3 + c]) * 0.25 * ssao;
                downHdr[dst + c] = avg;
                const emAvg = (emissiveMask[p00 * 3 + c] + emissiveMask[p10 * 3 + c] + emissiveMask[p01 * 3 + c] + emissiveMask[p11 * 3 + c]) * 0.25;
                bloomSrc[dst + c] = emAvg + Math.max(0, avg - 0.95) * 0.5;
            }
        }
    }

    // 8. Separable wide Bliss Emissive Bloom blur (radius 9)
    const blurTmp = new Float32Array(size * size * 3);
    const radius = 9;
    const weights = [];
    let wSum = 0;
    for (let r = -radius; r <= radius; r++) {
        const w = Math.exp(-(r * r) / 22);
        weights.push(w);
        wSum += w;
    }
    for (let i = 0; i < weights.length; i++) weights[i] /= wSum;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let accR = 0, accG = 0, accB = 0;
            for (let r = -radius; r <= radius; r++) {
                const sx = clamp(x + r, 0, size - 1);
                const w = weights[r + radius];
                const o = (y * size + sx) * 3;
                accR += bloomSrc[o] * w;
                accG += bloomSrc[o + 1] * w;
                accB += bloomSrc[o + 2] * w;
            }
            const dst = (y * size + x) * 3;
            blurTmp[dst] = accR;
            blurTmp[dst + 1] = accG;
            blurTmp[dst + 2] = accB;
        }
    }

    const tile = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let bloomR = 0, bloomG = 0, bloomB = 0;
            for (let r = -radius; r <= radius; r++) {
                const sy = clamp(y + r, 0, size - 1);
                const w = weights[r + radius];
                const o = (sy * size + x) * 3;
                bloomR += blurTmp[o] * w;
                bloomG += blurTmp[o + 1] * w;
                bloomB += blurTmp[o + 2] * w;
            }

            const src = (y * size + x) * 3;
            let r = (downHdr[src] + bloomR * 0.52) * exposure;
            let g = (downHdr[src + 1] + bloomG * 0.52) * exposure;
            let b = (downHdr[src + 2] + bloomB * 0.52) * exposure;

            // Subtle Bliss warm-highlight / cool-shadow split-toning before ACES filmic roll-off
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const shadowMask = clamp(1 - lum * 2.4, 0, 1) * 0.018;
            const hiMask = clamp((lum - 0.35) * 1.2, 0, 1) * 0.04;
            r = r - shadowMask * 0.3 + hiMask * 1.1;
            g = g + shadowMask * 0.1 + hiMask * 0.55;
            b = b + shadowMask * 1.25 - hiMask * 0.35;

            const outOff = (y * size + x) * 4;
            tile[outOff] = linearToSrgbByte(acesTonemap(r));
            tile[outOff + 1] = linearToSrgbByte(acesTonemap(g));
            tile[outOff + 2] = linearToSrgbByte(acesTonemap(b));
            tile[outOff + 3] = 255;
        }
    }

    return {width: size, height: size, data: tile};
}
