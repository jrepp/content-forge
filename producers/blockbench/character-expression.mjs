// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// A deliberately bounded subset of Molang. Never execute source as JavaScript.
export function expression(source) {
    source = String(source);
    if (source.length > 256) throw new Error('Character expression exceeds 256 characters');
    const tokens = source.toLowerCase().match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|query\.anim_time|math\.(?:sin|cos)|[()+*/-]|\S/g) || [];
    let index = 0;
    function atom(depth) {
        if (depth > 24) throw new Error('Character expression nesting exceeds 24');
        const token = tokens[index++];
        if (token === '-' || token === '+') { const value = atom(depth + 1); return t => (token === '-' ? -1 : 1) * value(t); }
        if (token === '(') { const value = sum(depth + 1); expect(')'); return value; }
        if (token === 'query.anim_time') return t => t;
        if (token === 'math.sin' || token === 'math.cos') {
            expect('('); const value = sum(depth + 1); expect(')');
            return t => Math[token.slice(5)](value(t) * Math.PI / 180);
        }
        if (token && Number.isFinite(Number(token))) return () => Number(token);
        throw new Error(`Unsupported character expression token: ${token}`);
    }
    function expect(token) { if (tokens[index++] !== token) throw new Error(`Expected ${token} in character expression`); }
    function product(depth) {
        let left = atom(depth);
        while (tokens[index] === '*' || tokens[index] === '/') {
            const op = tokens[index++], a = left, b = atom(depth);
            left = t => op === '*' ? a(t) * b(t) : a(t) / b(t);
        }
        return left;
    }
    function sum(depth) {
        let left = product(depth);
        while (tokens[index] === '+' || tokens[index] === '-') {
            const op = tokens[index++], a = left, b = product(depth);
            left = t => op === '+' ? a(t) + b(t) : a(t) - b(t);
        }
        return left;
    }
    const evaluate = sum(0);
    if (index !== tokens.length) throw new Error(`Unsupported character expression: ${source}`);
    return time => {
        const value = evaluate(time);
        if (!Number.isFinite(value) || Math.abs(value) > 10000) throw new Error('Character expression result is out of bounds');
        return value;
    };
}

// Row-major matrices acting on column vectors. Blockbench free uses ZYX Euler.
export const identity = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
export function multiply(a, b) {
    return Array.from({length: 16}, (_, n) => {
        const row = Math.floor(n / 4), col = n % 4;
        return a[row*4]*b[col] + a[row*4+1]*b[col+4] + a[row*4+2]*b[col+8] + a[row*4+3]*b[col+12];
    });
}
export function translation(v) { const m = identity(); m[3] = v[0]; m[7] = v[1]; m[11] = v[2]; return m; }
export function scaling(v) { const m = identity(); m[0] = v[0]; m[5] = v[1]; m[10] = v[2]; return m; }
export function rotation(v) {
    const [x,y,z] = v.map(n => n * Math.PI / 180), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    return [cz*cy, cz*sy*sx-sz*cx, cz*sy*cx+sz*sx, 0, sz*cy, sz*sy*sx+cz*cx, sz*sy*cx-cz*sx, 0, -sy, cy*sx, cy*cx, 0, 0,0,0,1];
}
