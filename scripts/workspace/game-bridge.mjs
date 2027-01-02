// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The Content Forge half of docs/game-contract.md. A game server sends reports and asks for
// answers, the board and released content. A report becomes an item of the one work queue
// (agent_directives). What a player sent stays here, in rows that can be deleted, and is never
// copied into the item's permanent history, into exports or onto the board.
import {randomBytes, randomUUID, createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {sha256} from '../asset-files.mjs';

export const GAME_CONTRACT = 1;
export const REPORT_BODY_LIMIT = 256 * 1024;
export const PICTURE_LIMIT = 8 * 1024 * 1024;
const PICTURE_PIXELS = 4096 * 4096;
const KINDS = {visual: ['generation', 'visual-defect'], behavior: ['testing', 'behavior-defect'], missing: ['generation', 'missing-replacement'],
    text: ['integration', 'text-defect'], idea: ['audit', 'player-idea']};
const SUBJECT_TYPES = ['block', 'item', 'entity', 'none'];
const ACTIVE = ['open', 'claimed', 'candidate-ready'];
const resourceId = /^[a-z0-9_.-]{1,64}:[a-z0-9_.\/-]{1,128}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), {status}); };
const need = (ok, message) => { if (!ok) fail(message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const numbers = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite);
const text = (value, limit, what) => { need(typeof value === 'string' && value.length <= limit, `${what} has at most ${limit} characters`); return value; };

// The status a game server hears. It follows from the item and nothing else.
export function reportStatus(item, reporters) {
    if (item.status === 'verified') return 'fixed';
    if (item.status === 'dismissed') return 'declined';
    if (item.status === 'claimed' || item.status === 'candidate-ready') return 'accepted';
    return reporters > 1 ? 'confirmed' : 'open';
}

function checkPosition(value, what) { need(numbers(value, 3), `${what} is three numbers`); }
function checkScene(scene) {
    need(plain(scene), 'scene is an object');
    const {player, world, target, blocks, entities, client} = scene;
    need(plain(player), 'scene.player is missing');
    need(resourceId.test(player.dimension ?? ''), 'scene.player.dimension is an id');
    checkPosition(player.position, 'scene.player.position'); checkPosition(player.eye, 'scene.player.eye');
    need(Number.isFinite(player.yaw) && Number.isFinite(player.pitch), 'scene.player needs yaw and pitch');
    for (const key of ['pose', 'mode']) if (player[key] !== undefined) text(player[key], 32, 'scene.player.' + key);
    if (world !== undefined) {
        need(plain(world), 'scene.world is an object');
        if (world.time !== undefined) need(Number.isFinite(world.time), 'scene.world.time is a number');
        if (world.weather !== undefined) text(world.weather, 32, 'scene.world.weather');
        if (world.biome !== undefined) need(resourceId.test(world.biome), 'scene.world.biome is an id');
    }
    if (target !== undefined) {
        need(plain(target) && SUBJECT_TYPES.slice(0, 3).includes(target.type) && resourceId.test(target.id ?? ''), 'scene.target needs a type and an id');
        for (const key of ['position', 'hit', 'velocity']) if (target[key] !== undefined) checkPosition(target[key], 'scene.target.' + key);
        if (target.state !== undefined) checkState(target.state, 'scene.target.state');
        if (target.nbt !== undefined) text(target.nbt, 16384, 'scene.target.nbt');
        if (target.face !== undefined) text(target.face, 16, 'scene.target.face');
        if (target.pose !== undefined) text(target.pose, 32, 'scene.target.pose');
    }
    if (blocks !== undefined) {
        need(plain(blocks) && numbers(blocks.from, 3) && numbers(blocks.size, 3), 'scene.blocks needs from and size');
        const count = blocks.size[0] * blocks.size[1] * blocks.size[2];
        need(blocks.size.every(n => Number.isInteger(n) && n >= 1 && n <= 9), 'scene.blocks is at most 9 × 9 × 9');
        need(Array.isArray(blocks.palette) && blocks.palette.length >= 1 && blocks.palette.length <= count
            && blocks.palette.every(entry => typeof entry === 'string' && entry.length <= 512), 'scene.blocks.palette is a list of block states');
        need(Array.isArray(blocks.data) && blocks.data.length === count
            && blocks.data.every(i => Number.isInteger(i) && i >= 0 && i < blocks.palette.length), 'scene.blocks.data has one palette index for each block');
    }
    if (entities !== undefined) {
        need(Array.isArray(entities) && entities.length <= 32, 'scene.entities has at most 32 entries');
        for (const entity of entities) {
            need(plain(entity) && resourceId.test(entity.id ?? ''), 'scene.entities need an id');
            need(entity.id !== 'minecraft:player', 'scene.entities never include players');
            checkPosition(entity.position, 'An entity position');
        }
    }
    if (client !== undefined) {
        need(plain(client), 'scene.client is an object');
        for (const key of ['name', 'version']) if (client[key] !== undefined) text(client[key], 64, 'scene.client.' + key);
    }
}
function checkState(state, what) {
    need(plain(state) && Object.keys(state).length <= 32, `${what} has at most 32 properties`);
    for (const [key, value] of Object.entries(state)) need(/^[a-z0-9_]{1,32}$/.test(key) && typeof value === 'string' && value.length <= 32, `${what} holds block properties only`);
}

// Size from the header first, so that a small file cannot ask for a huge picture.
export function inspectPicture(bytes, type) {
    need(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= PICTURE_LIMIT, 'A picture has at most 8 MiB');
    let width, height;
    if (type === 'image/png') {
        need(bytes.length > 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('latin1', 12, 16) === 'IHDR', 'Not a PNG');
        width = bytes.readUInt32BE(16); height = bytes.readUInt32BE(20);
        const depth = bytes[24], channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[bytes[25]];
        need(width > 0 && height > 0 && width * height <= PICTURE_PIXELS, 'The picture is too large');
        need(channels && [1, 2, 4, 8, 16].includes(depth) && bytes[28] === 0, 'Unsupported PNG');
        const data = [];
        let offset = 8, ended = false;
        while (offset + 12 <= bytes.length && !ended) {
            const length = bytes.readUInt32BE(offset), name = bytes.toString('latin1', offset + 4, offset + 8);
            need(offset + 12 + length <= bytes.length, 'The PNG is cut off');
            if (name === 'IDAT') data.push(bytes.subarray(offset + 8, offset + 8 + length));
            ended = name === 'IEND';
            offset += 12 + length;
        }
        need(ended && data.length, 'The PNG is cut off');
        const row = Math.ceil(width * channels * depth / 8) + 1;
        let pixels;
        try { pixels = inflateSync(Buffer.concat(data), {maxOutputLength: row * height + 1}); } catch { fail('The PNG cannot be read'); }
        need(pixels.length === row * height, 'The PNG cannot be read');
    } else if (type === 'image/jpeg') {
        // Walk the segments to the frame header and on to the end marker. The scan data itself is not decoded.
        need(bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8, 'Not a JPEG');
        let offset = 2, scan = false;
        while (offset + 4 <= bytes.length && !scan) {
            need(bytes[offset] === 0xff, 'The JPEG cannot be read');
            const marker = bytes[offset + 1], length = bytes.readUInt16BE(offset + 2);
            need(length >= 2 && offset + 2 + length <= bytes.length, 'The JPEG is cut off');
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                need(length >= 8, 'The JPEG cannot be read');
                height = bytes.readUInt16BE(offset + 5); width = bytes.readUInt16BE(offset + 7);
            }
            scan = marker === 0xda;
            offset += 2 + length;
        }
        need(scan && width > 0 && height > 0, 'The JPEG cannot be read');
        need(width * height <= PICTURE_PIXELS, 'The picture is too large');
        need(bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9, 'The JPEG is cut off');
    } else fail('A picture is image/png or image/jpeg', 415);
    return {width, height};
}

// A window of one minute for each token. Enough for a busy server, and a flood stops at the door.
class Limiter {
    constructor(limits) { this.limits = limits; this.seen = new Map(); }
    take(key, kind, now = Date.now()) {
        const id = key + ' ' + kind, recent = (this.seen.get(id) ?? []).filter(at => at > now - 60000);
        if (recent.length >= this.limits[kind]) { this.seen.set(id, recent); fail('Too many requests. Try again in a minute.', 429); }
        recent.push(now); this.seen.set(id, recent);
    }
}

export class GameBridge {
    constructor(store, {workflow = null, events = null, limits = {}} = {}) {
        this.store = store; this.db = store.db; this.workflow = workflow; this.events = events;
        this.limiter = new Limiter({request: 240, report: 60, picture: 20, ...limits});
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS game_servers (id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS game_reports (server TEXT NOT NULL REFERENCES game_servers(id), id TEXT NOT NULL,
                directive_id TEXT NOT NULL REFERENCES agent_directives(id), subject_key TEXT NOT NULL, reporter TEXT NOT NULL,
                received_at TEXT NOT NULL, record TEXT NOT NULL, scene TEXT, picture_type TEXT, picture BLOB, PRIMARY KEY (server, id));
            CREATE INDEX IF NOT EXISTS idx_game_reports_item ON game_reports(directive_id);
            CREATE INDEX IF NOT EXISTS idx_game_reports_subject ON game_reports(subject_key);
            CREATE TABLE IF NOT EXISTS work_board (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
        `);
    }

    // Tokens. A game server runs for months, so its token lasts up to two years, opens only /api/game/* and can be revoked.
    mintServerToken({name, days = 365} = {}) {
        need(typeof name === 'string' && name.trim() && name.length <= 80, 'A server name is required');
        need(Number.isInteger(days) && days >= 1 && days <= 730, 'A game token lasts 1–730 days');
        const id = 'game-' + randomUUID(), token = 'cfg_' + randomBytes(32).toString('base64url'), expires = Date.now() + days * 86400000;
        this.db.prepare('INSERT INTO game_servers (id, name, hash, created_at, expires) VALUES (?, ?, ?, ?, ?)')
            .run(id, name.trim(), sha256(token), new Date().toISOString(), expires);
        return {id, name: name.trim(), token, authScheme: 'Bearer', scope: '/api/game/*', expiresAt: new Date(expires).toISOString()};
    }
    listServers() {
        return this.db.prepare('SELECT id, name, created_at, expires, revoked FROM game_servers ORDER BY created_at DESC').all()
            .map(row => ({id: row.id, name: row.name, createdAt: row.created_at, expiresAt: new Date(row.expires).toISOString(), revoked: Boolean(row.revoked),
                reports: this.db.prepare('SELECT count(*) AS n FROM game_reports WHERE server = ?').get(row.id).n}));
    }
    revokeServer(id) {
        need(this.db.prepare('UPDATE game_servers SET revoked = 1 WHERE id = ?').run(String(id)).changes === 1, 'Unknown game server');
        return {id, revoked: true};
    }
    authenticate(bearer, kind = 'request') {
        const row = bearer?.startsWith('cfg_') ? this.db.prepare('SELECT * FROM game_servers WHERE hash = ?').get(sha256(bearer)) : null;
        if (!row || row.revoked || row.expires <= Date.now()) fail('A game server token is required', 401);
        this.limiter.take(row.id, 'request');
        if (kind !== 'request') this.limiter.take(row.id, kind);
        return {id: row.id, name: row.name};
    }

    // Reports.
    #answer(server, id) {
        const row = this.db.prepare('SELECT directive_id FROM game_reports WHERE server = ? AND id = ?').get(server.id, id);
        if (!row) return null;
        const item = this.#item(row.directive_id);
        return {contract: GAME_CONTRACT, id, status: reportStatus(item, this.#reporters(item.id)), task: item.id};
    }
    #item(id) { return JSON.parse(this.db.prepare('SELECT record FROM agent_directives WHERE id = ?').get(id).record); }
    #reporters(item) { return this.db.prepare('SELECT count(DISTINCT reporter) AS n FROM game_reports WHERE directive_id = ?').get(item).n; }
    #note(item, at) {
        this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
            .run(item.id, item.version, 'Game server', at, JSON.stringify({action: 'report', by: 'game', reports: this.db.prepare('SELECT count(*) AS n FROM game_reports WHERE directive_id = ?').get(item.id).n}));
    }
    report(server, body) {
        need(plain(body) && body.contract === GAME_CONTRACT, 'Unknown contract');
        need(uuid.test(body.id ?? ''), 'id is a UUID');
        const known = this.#answer(server, body.id);
        if (known) return known;
        need(Object.hasOwn(KINDS, body.kind), 'kind is visual, behavior, missing, text or idea');
        const subject = body.subject;
        need(plain(subject) && SUBJECT_TYPES.includes(subject.type), 'subject.type is block, item, entity or none');
        need(subject.type === 'none' ? subject.id === undefined || subject.id === '' : resourceId.test(subject.id ?? ''), 'subject.id is an id such as forge_machinery:alloy_smelter');
        if (subject.state !== undefined) { need(subject.type === 'block', 'Only a block has a state'); checkState(subject.state, 'subject.state'); }
        const words = text(body.text ?? '', 500, 'text');
        need(typeof body.reporter === 'string' && /^[A-Za-z0-9_-]{12,43}$/.test(body.reporter), 'reporter is 12 to 43 characters of A-Z a-z 0-9 _ -');
        const created = new Date(body.created);
        need(typeof body.created === 'string' && !Number.isNaN(created.getTime()), 'created is a time');
        const game = {};
        if (body.game !== undefined) {
            need(plain(body.game), 'game is an object');
            if (body.game.minecraft !== undefined) game.minecraft = text(body.game.minecraft, 32, 'game.minecraft');
            if (body.game.mods !== undefined) {
                need(plain(body.game.mods) && Object.keys(body.game.mods).length <= 8, 'game.mods has at most 8 mods');
                game.mods = {};
                for (const [mod, version] of Object.entries(body.game.mods)) {
                    need(/^[a-z0-9_.-]{1,64}$/.test(mod) && typeof version === 'string' && version.length <= 64, 'game.mods maps a mod to its version');
                    game.mods[mod] = version;
                }
            }
        }
        if (body.scene !== undefined) checkScene(body.scene);
        let picture = null;
        if (body.picture !== undefined) {
            const p = body.picture;
            need(plain(p) && ['image/png', 'image/jpeg'].includes(p.type) && Number.isInteger(p.size) && p.size > 0 && p.size <= PICTURE_LIMIT
                && /^[0-9a-f]{64}$/.test(p.sha256 ?? ''), 'picture announces a type, a size of at most 8 MiB and a SHA-256');
            picture = {type: p.type, size: p.size, sha256: p.sha256};
        }
        const key = [body.kind, subject.type, subject.type === 'none' ? '' : subject.id].join('|');
        const record = {kind: body.kind, subject: {type: subject.type, ...(subject.type === 'none' ? {} : {id: subject.id}), ...(subject.state ? {state: subject.state} : {})},
            text: words, created: created.toISOString(), game, picture};
        const now = new Date().toISOString();
        const item = this.store.transaction(() => {
            // The same kind about the same thing joins the open item. A report about nothing, such as an idea or the sky, is its own.
            const open = subject.type === 'none' ? null : this.db.prepare(`SELECT d.record FROM game_reports r JOIN agent_directives d ON d.id = r.directive_id
                WHERE r.subject_key = ? AND d.status IN (${ACTIVE.map(() => '?').join(',')}) ORDER BY d.created_at LIMIT 1`).get(key, ...ACTIVE);
            const current = open ? JSON.parse(open.record) : this.#open(body.kind, subject, now);
            this.db.prepare('INSERT INTO game_reports (server, id, directive_id, subject_key, reporter, received_at, record, scene) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                .run(server.id, body.id, current.id, key, body.reporter, now, JSON.stringify(record), body.scene === undefined ? null : JSON.stringify(body.scene));
            this.#note(current, now);
            return current;
        });
        this.events?.emit('directive:updated', {action: 'report', directive: {id: item.id, pack: item.pack, status: item.status}});
        return this.#answer(server, body.id);
    }
    // The item a report opens. Its text is written here, from the kind and the id only: nothing a player typed.
    #open(kind, subject, now) {
        const [agentRole, finding] = KINDS[kind], id = 'dir-' + randomUUID().slice(0, 12);
        const namespace = subject.type === 'none' ? 'core' : subject.id.split(':')[0];
        const pack = namespace === 'minecraft' ? 'core' : namespace;
        const what = subject.type === 'none' ? 'the game' : `${subject.type} ${subject.id}`;
        const record = {
            schema: 1, id, pack, scope: subject.type === 'none' ? 'package' : 'asset',
            target: subject.type === 'none' ? pack : `${subject.type}:${subject.id}`,
            agentRole, priority: 'normal', status: 'open', finding, note: `Players report a ${kind} problem with ${what}. Their words and what they saw are with the reports.`,
            fingerprint: null, returnUrl: null, stack: null, author: 'Game server', assignee: null, resolutionNote: '', version: 1,
            createdAt: now, updatedAt: now, authority: 'task-orchestration-only',
            source: 'game', title: '', subject: subject.type === 'none' ? null : subject.id, focus: null, answer: '', messages: 0
        };
        this.db.prepare('INSERT INTO agent_directives VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(id, pack, record.scope, record.target, agentRole, 'normal', 'open', finding, 1, now, now, JSON.stringify(record));
        this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
            .run(id, 1, 'Game server', now, JSON.stringify({action: 'created', ...record}));
        return record;
    }
    picture(server, id, type, bytes) {
        need(uuid.test(id), 'id is a UUID');
        const row = this.db.prepare('SELECT record, picture FROM game_reports WHERE server = ? AND id = ?').get(server.id, id);
        if (!row) fail('Unknown report', 404);
        const announced = JSON.parse(row.record).picture;
        need(announced, 'This report announced no picture');
        need(type === announced.type, 'The picture is not of the announced type');
        need(bytes.length === announced.size && createHash('sha256').update(bytes).digest('hex') === announced.sha256, 'The picture differs from the one announced');
        if (!row.picture) {
            inspectPicture(bytes, type);
            this.db.prepare('UPDATE game_reports SET picture_type = ?, picture = ? WHERE server = ? AND id = ?').run(type, bytes, server.id, id);
        }
        return this.#answer(server, id);
    }
    // The cursor is "E" or "E:n": every report whose item last changed before event E was sent, and n of those that changed at E.
    updates(server, after) {
        const match = /^(\d{1,15})(?::(\d{1,6}))?$/.exec(after ?? '0');
        need(after === null || after === '' || match, 'after is a cursor from an earlier answer');
        const from = match ? Number(match[1]) : 0, skip = match?.[2] ? Number(match[2]) : 0;
        this.store.releaseExpiredClaims();
        const rows = this.db.prepare(`SELECT r.id, r.directive_id, (SELECT max(e.event_id) FROM agent_directive_events e WHERE e.directive_id = r.directive_id) AS latest
            FROM game_reports r WHERE r.server = ?`).all(server.id).filter(row => row.latest >= from)
            .sort((a, b) => a.latest - b.latest || a.id.localeCompare(b.id));
        // Those that changed at E sort first, and the first n of them were sent.
        const pending = rows.filter((row, index) => row.latest > from || index >= skip);
        const page = pending.slice(0, 100), items = new Map();
        const reports = page.map(row => {
            if (!items.has(row.directive_id)) {
                const item = this.#item(row.directive_id);
                items.set(row.directive_id, {item, status: reportStatus(item, this.#reporters(item.id))});
            }
            const {item, status} = items.get(row.directive_id);
            return {id: row.id, status, ...(['fixed', 'declined'].includes(status) && item.answer ? {note: item.answer} : {}), version: row.latest};
        });
        let cursor = skip ? `${from}:${skip}` : String(from);
        if (page.length) {
            const last = page.at(-1).latest, left = pending.slice(page.length).some(row => row.latest === last);
            const sent = page.filter(row => row.latest === last).length + (last === from ? skip : 0);
            cursor = left ? `${last}:${sent}` : String(last + 1);
        }
        return {contract: GAME_CONTRACT, cursor, reports};
    }

    // For people and agents who are signed in. Never for the game, the board or an export.
    reportsFor(directive) {
        return this.db.prepare('SELECT server, id, reporter, received_at, record, scene, picture IS NOT NULL AS pictured FROM game_reports WHERE directive_id = ? ORDER BY received_at').all(String(directive))
            .map(row => ({server: row.server, id: row.id, reporter: row.reporter, receivedAt: row.received_at, ...JSON.parse(row.record),
                scene: row.scene ? JSON.parse(row.scene) : null,
                pictureUrl: row.pictured ? `/api/game-reports/picture?server=${encodeURIComponent(row.server)}&id=${row.id}` : null}));
    }
    reportCounts() {
        return Object.fromEntries(this.db.prepare('SELECT directive_id, count(*) AS n FROM game_reports GROUP BY directive_id').all().map(row => [row.directive_id, row.n]));
    }
    storedPicture(server, id) {
        const row = this.db.prepare('SELECT picture_type, picture FROM game_reports WHERE server = ? AND id = ? AND picture IS NOT NULL').get(String(server), String(id));
        if (!row) fail('No picture', 404);
        return {type: row.picture_type, bytes: Buffer.from(row.picture)};
    }
    deleteReport(server, id) {
        need(this.db.prepare('DELETE FROM game_reports WHERE server = ? AND id = ?').run(String(server), String(id)).changes === 1, 'Unknown report');
        return {id, deleted: true};
    }

    // The board: a view of the queue, and one line of text.
    setMotd(value, actorName) {
        const motd = String(value ?? '').trim();
        need(motd.length <= 120, 'The message of the day has at most 120 characters');
        this.db.prepare(`INSERT INTO work_board (key, value, updated_at, updated_by) VALUES ('motd', ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
            .run(motd, new Date().toISOString(), String(actorName));
        return {motd};
    }
    board(at = new Date()) {
        this.store.releaseExpiredClaims(at);
        // Newest first, by the last thing that happened to an item.
        const items = this.db.prepare(`SELECT d.record FROM agent_directives d ORDER BY
            (SELECT max(e.event_id) FROM agent_directive_events e WHERE e.directive_id = d.id AND json_extract(e.record, '$.action') NOT IN ('message', 'report')) DESC`)
            .all().map(row => JSON.parse(row.record));
        const counts = this.reportCounts();
        // Only what players can already see: the id of a block, item, entity or mod. A title is shown when a person wrote one
        // for players; otherwise it is made from the id. Notes, messages and names never leave.
        const subjectOf = item => item.subject ?? (/^(block|item|entity):[a-z0-9_.-]+:[a-z0-9_.\/-]+$/.test(item.target) ? item.target.replace(/^\w+:/, '') : null);
        const nameOf = subject => { const [mod, path] = subject.split(':'); return path === '*' ? mod : path.split('/').at(-1); };
        const titleOf = (item, subject) => (item.title || nameOf(subject).replaceAll(/[_.-]+/g, ' ').replace(/^./, c => c.toUpperCase())).slice(0, 60);
        const visible = items.map(item => ({item, subject: subjectOf(item)})).filter(entry => entry.subject);
        return {
            contract: GAME_CONTRACT,
            motd: this.db.prepare("SELECT value FROM work_board WHERE key = 'motd'").get()?.value ?? '',
            focus: items.filter(item => item.focus && !['verified', 'dismissed'].includes(item.status) && item.focus.until > at.toISOString()).slice(0, 6)
                .map(item => ({id: 'f-' + item.id.slice(4), title: (item.title || titleOf(item, item.focus.subjects[0])).slice(0, 60), text: item.focus.text, until: item.focus.until, subjects: item.focus.subjects})),
            working: visible.filter(({item}) => item.status === 'claimed' || item.status === 'candidate-ready').slice(0, 8)
                .map(({item, subject}) => ({title: titleOf(item, subject), subject, by: item.assigneeKind === 'agent' ? 'agent' : 'person'})),
            changes: visible.filter(({item}) => item.status === 'verified').slice(0, 16)
                .map(({item, subject}) => ({title: titleOf(item, subject), subject, date: item.updatedAt.slice(0, 10), reports: counts[item.id] ?? 0}))
        };
    }

    // Content: only what a person released. A pack build exists only for candidates that a person approved on consumer evidence.
    content() {
        if (!this.workflow) return {contract: GAME_CONTRACT, packs: []};
        // A build holds a selection, so older ones stay listed while they have a family that no newer one has.
        const review = this.db.prepare('SELECT record FROM workspace_reviews WHERE candidate = ? ORDER BY rowid DESC LIMIT 1');
        const approved = id => { const row = review.get(id); return row && JSON.parse(row.record).decision === 'approved'; };
        const families = new Set(), packs = [];
        for (const row of this.db.prepare('SELECT id, record FROM workspace_pack_builds ORDER BY rowid DESC').iterate()) {
            const record = JSON.parse(row.record);
            if (!record.selected.every(s => approved(s.candidate)) || record.selected.every(s => families.has(s.family))) continue;
            for (const {family} of record.selected) families.add(family);
            packs.push({...row, record});
            if (packs.length === 64) break;
        }
        const read = this.db.prepare('SELECT archive FROM workspace_pack_builds WHERE id = ?');
        return {contract: GAME_CONTRACT, packs: packs.map(({id, record}, i) => {
            const archive = Buffer.from(read.get(id).archive), row = {id};
            return {id: i ? 'content_forge_' + id.slice(0, 12) : 'content_forge', type: 'resourcepack', version: row.id.slice(0, 12), sha256: record.archiveSha256,
                sha1: createHash('sha1').update(archive).digest('hex'), size: archive.length, url: `/api/game/content/${row.id}.zip`};
        })};
    }
    download(id) {
        if (!this.workflow) fail('Unknown content', 404);
        try { return this.workflow.pack(id).archive; } catch { fail('Unknown content', 404); }
    }
}

// The requests of the contract. Returns true when the path was one of them.
export async function handleGameRequest(bridge, {req, url, bearer, send}) {
    const path = url.pathname;
    if (!path.startsWith('/api/game/')) return false;
    const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};
    const body = async limit => {
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > limit) fail('The request is too large', 413); chunks.push(chunk); }
        return Buffer.concat(chunks);
    };
    try {
        const picture = path.match(/^\/api\/game\/reports\/([0-9a-f-]{36})\/picture$/);
        const download = path.match(/^\/api\/game\/content\/([a-f0-9]{64})\.zip$/);
        if (req.method === 'POST' && path === '/api/game/reports') {
            const server = bridge.authenticate(bearer, 'report');
            need(String(req.headers['content-type'] || '').split(';')[0].trim() === 'application/json', 'Send JSON');
            let json;
            try { json = JSON.parse((await body(REPORT_BODY_LIMIT)).toString('utf8')); } catch (error) { if (error.status) throw error; fail('Send JSON'); }
            return send(200, bridge.report(server, json), 'application/json', headers), true;
        }
        if (req.method === 'PUT' && picture) {
            const server = bridge.authenticate(bearer, 'picture');
            const type = String(req.headers['content-type'] || '').split(';')[0].trim();
            return send(200, bridge.picture(server, picture[1], type, await body(PICTURE_LIMIT)), 'application/json', headers), true;
        }
        if (req.method !== 'GET') fail('Unsupported method', 405);
        const server = bridge.authenticate(bearer);
        if (path === '/api/game/updates') return send(200, bridge.updates(server, url.searchParams.get('after')), 'application/json', headers), true;
        if (path === '/api/game/board') {
            const board = bridge.board(), etag = '"' + sha256(JSON.stringify(board)).slice(0, 32) + '"';
            if (req.headers['if-none-match'] === etag) return send(304, '', 'text/plain', {...headers, 'Cache-Control': 'no-cache', ETag: etag}), true;
            return send(200, board, 'application/json', {...headers, 'Cache-Control': 'no-cache', ETag: etag}), true;
        }
        if (path === '/api/game/content') return send(200, bridge.content(), 'application/json', headers), true;
        if (download) return send(200, bridge.download(download[1]), 'application/zip', headers), true;
        fail('Unknown request', 404);
    } catch (error) {
        // Say what is wrong with a report, and nothing about the inside of the workspace.
        const status = error.status ?? 500;
        send(status, {contract: GAME_CONTRACT, error: status === 500 ? 'Content Forge could not handle this request' : error.message}, 'application/json', headers);
        return true;
    }
}
