// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Stories, passages, subjects and lore. Every save is a revision that never changes, and a line keeps its ID for good.
import {randomInt} from 'node:crypto';
import {sha256} from '../asset-files.mjs';
import {DOCUMENT_KINDS} from '../domain.js';
import {EVENTS, FACTS, TELLS, check, fromText, loreIn, withhold} from '../story.js';

export const MAX_DOCUMENT_BYTES = 1024 * 1024;
const requireValue = (ok, message) => { if (!ok) throw new Error(message); };
const hash = value => sha256(Buffer.from(JSON.stringify(value)));

// ---- What each kind may hold. An unknown field is an error, because dropping it would lose somebody's work.
const text = (max, min = 0) => (v, at) => requireValue(typeof v === 'string' && v.length >= min && v.length <= max, `${at} must be ${min}–${max} characters of text`);
const match = (pattern, what) => (v, at) => requireValue(typeof v === 'string' && pattern.test(v), `${at} must be ${what}`);
const oneOf = values => (v, at) => requireValue(values.includes(v), `${at} must be one of ${values.join(', ')}`);
const bool = (v, at) => requireValue(typeof v === 'boolean', `${at} must be true or false`);
const number = (min, max, whole) => (v, at) => requireValue(Number.isFinite(v) && v >= min && v <= max && (!whole || Number.isInteger(v)), `${at} must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}`);
const list = (rule, max) => (v, at) => {
    requireValue(Array.isArray(v) && v.length <= max, `${at} must be a list of at most ${max}`);
    v.forEach((x, i) => rule(x, `${at}[${i}]`));
};
const object = (required, optional = {}) => (v, at) => {
    requireValue(v && typeof v === 'object' && !Array.isArray(v), `${at} must be an object`);
    for (const key of Object.keys(required)) requireValue(Object.hasOwn(v, key), `${at}.${key} is missing`);
    for (const [key, x] of Object.entries(v)) {
        const rule = Object.hasOwn(required, key) ? required[key] : Object.hasOwn(optional, key) ? optional[key] : null;
        requireValue(rule, `${at}.${key} is not a known field`);
        rule(x, `${at}.${key}`);
    }
};
const name = match(/^[a-z0-9][a-z0-9_]{0,63}$/, 'the name of a document');
const lineId = match(/^[a-z0-9]{2,16}$/, 'an ID of 2–16 small letters and digits');
// Typed, a line is one row and its direction ends at the bracket.
const line = object({text: match(/^[^\r\n]{0,2000}$/, 'one row of at most 2000 characters')}, {id: lineId, by: match(/^[^\r\n:]{1,40}$/, 'a name of at most 40 characters'),
    pause: number(0, 60), direction: match(/^[^\r\n)]{0,500}$/, 'one row without a closing bracket'), group: number(1, 10000, true)});
const condition = (v, at) => {
    object({fact: oneOf(Object.keys(FACTS))}, {of: name})(v, at);
    requireValue((v.fact === 'night') === (v.of === undefined), `${at} ${v.fact === 'night' ? 'takes no "of"' : 'needs an "of"'}`);
};
const block = (v, at) => {
    object({when: object({event: oneOf(Object.keys(EVENTS)), to: name})}, {id: lineId, if: list(condition, 32),
        tells: list(object({lore: name, how: oneOf(Object.keys(TELLS))}), 64), lines: list(line, 1000), typed: text(100000)})(v, at);
    requireValue((v.lines === undefined) !== (v.typed === undefined), `${at} needs either lines or typed`);
};
const SHAPES = {
    story: object({title: text(200)}, {note: text(20000), passages: list(name, 1000)}),
    subject: object({kind: oneOf(['character', 'item', 'place', 'group', 'event']), name: text(120, 1)}, {voice: text(4000), note: text(20000), at: name}),
    lore: object({title: text(200), truth: text(50000)}, {secret: bool, found: oneOf(['player', 'world', 'never']), about: list(name, 200), known_by: list(name, 200)}),
    passage: object({kind: oneOf(['script', 'book', 'messages']), title: text(200)}, {note: text(20000), blocks: list(block, 1000)}),
};
const DEFAULTS = {story: {passages: []}, subject: {}, lore: {secret: false, found: 'player', about: [], known_by: []}, passage: {blocks: []}};

export class DocumentStore {
    constructor(store) {
        this.store = store; this.db = store.db;
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS document_revisions (
                id TEXT PRIMARY KEY, document TEXT NOT NULL, parent TEXT REFERENCES document_revisions(id),
                record TEXT NOT NULL, content TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_document_revisions ON document_revisions(document);
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, pack TEXT NOT NULL, name TEXT NOT NULL,
                head TEXT REFERENCES document_revisions(id)
            );
            CREATE INDEX IF NOT EXISTS idx_documents_pack ON documents(pack, kind);
            CREATE TABLE IF NOT EXISTS document_saves (
                document TEXT NOT NULL REFERENCES documents(id), request_id TEXT NOT NULL,
                input_hash TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (document, request_id)
            );
            CREATE TABLE IF NOT EXISTS document_lines (
                pack TEXT NOT NULL, line TEXT NOT NULL, document TEXT NOT NULL REFERENCES documents(id), PRIMARY KEY (pack, line)
            );
        `);
        for (const table of ['document_revisions', 'document_lines']) for (const operation of ['UPDATE', 'DELETE'])
            this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation.toLowerCase()} BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT, 'Document history is immutable'); END;`);
    }
    head(id) { return this.db.prepare('SELECT head FROM documents WHERE id = ?').get(id)?.head ?? null; }
    revision(document, id) {
        const row = this.db.prepare('SELECT * FROM document_revisions WHERE document = ? AND id = ?').get(document, id);
        requireValue(row, `Unknown revision of ${document}`);
        const {id: recordId, ...identity} = JSON.parse(row.record);
        requireValue(recordId === id && hash(identity) === id && sha256(Buffer.from(row.content)) === identity.contentSha256, 'Document revision identity mismatch');
        return {record: {id, ...identity}, content: JSON.parse(row.content)};
    }
    // Content is null once a document is removed.
    save({ref, content, expectedRevision = null, requestId, author}) {
        const document = `${ref.kind}:${ref.id}`;
        requireValue(DOCUMENT_KINDS.includes(ref.kind) && !ref.revision, 'Save the document itself, not one of its revisions');
        requireValue(author?.id && author.name, 'An author is required');
        requireValue(typeof requestId === 'string' && /^[A-Za-z0-9-]{16,100}$/.test(requestId), 'A stable request ID is required');
        requireValue(Buffer.byteLength(JSON.stringify(content)) <= MAX_DOCUMENT_BYTES, 'Document exceeds 1 MiB');
        if (content) SHAPES[ref.kind](content, ref.kind);
        const inputHash = hash([expectedRevision, content, author.id]);
        return this.store.transaction(() => {
            const previous = this.db.prepare('SELECT * FROM document_saves WHERE document = ? AND request_id = ?').get(document, requestId);
            if (previous) {
                requireValue(previous.input_hash === inputHash, 'Request ID was already used for different content');
                const result = JSON.parse(previous.result);
                return {...result, content: this.revision(document, result.revision).content};
            }
            const head = this.head(document), base = expectedRevision && this.revision(document, expectedRevision);
            requireValue(content || base?.content, 'There is nothing to remove');
            this.db.prepare('INSERT OR IGNORE INTO documents VALUES (?, ?, ?, ?, NULL)').run(document, ref.kind, ref.pack, ref.name);
            const next = content && {...DEFAULTS[ref.kind], ...content};
            if (next && ref.kind === 'passage') {
                next.blocks = this.identify(document, ref.pack, next.blocks, base?.content?.blocks ?? []);
                SHAPES.passage(next, 'passage');
            }
            const bytes = JSON.stringify(next);
            let result;
            if (base && head === expectedRevision && bytes === JSON.stringify(base.content)) result = {status: 'unchanged', document, revision: head, head};
            else {
                const identity = {schema: 1, document, parent: expectedRevision, contentSha256: sha256(Buffer.from(bytes)),
                    author: {id: author.id, name: author.name}, createdAt: new Date().toISOString(), requestId};
                const id = hash(identity), saved = head === expectedRevision;
                this.db.prepare('INSERT INTO document_revisions VALUES (?, ?, ?, ?, ?)').run(id, document, expectedRevision, JSON.stringify({id, ...identity}), bytes);
                if (saved) this.db.prepare('UPDATE documents SET head = ? WHERE id = ?').run(id, document);
                result = {status: saved ? 'saved' : 'conflict', document, revision: id, head: saved ? id : head};
            }
            this.db.prepare('INSERT INTO document_saves VALUES (?, ?, ?, ?)').run(document, requestId, inputHash, JSON.stringify(result));
            return {...result, content: JSON.parse(bytes)};
        });
    }
    // Gives blocks and lines the IDs they had, or new ones, and records each so that no other document can use it.
    identify(document, pack, blocks, before) {
        const owner = this.db.prepare('SELECT document FROM document_lines WHERE pack = ? AND line = ?'), used = new Set();
        const ids = blocks.flatMap(b => [b.id, ...(b.lines ?? []).map(l => l.id)]).filter(Boolean);
        requireValue(new Set(ids).size === ids.length, 'Two blocks or lines have the same ID');
        for (const id of ids) {
            const other = owner.get(pack, id)?.document;
            requireValue(!other || other === document, `ID ${id} belongs to another document. Leave it out to get a new one`);
        }
        const newId = () => {
            for (;;) {
                const id = Array.from({length: 6}, () => 'abcdefghijkmnpqrstuvwxyz23456789'[randomInt(32)]).join('');
                if (!used.has(id) && !ids.includes(id) && !owner.get(pack, id)) { used.add(id); return id; }
            }
        };
        const typed = blocks.some(b => b.typed !== undefined) ? this.readTyped(document, pack, blocks, before, newId) : new Map();
        const result = blocks.map(b => ({id: b.id ?? newId(), when: b.when, if: b.if ?? [], tells: b.tells ?? [],
            lines: (typed.get(b) ?? b.lines).map(l => Object.fromEntries(['id', 'by', 'text', 'pause', 'direction', 'group']
                .map(k => [k, k === 'id' ? l.id ?? newId() : l[k]]).filter(([, v]) => v !== undefined)))}));
        const all = result.flatMap(b => [b.id, ...b.lines.map(l => l.id)]);
        requireValue(new Set(all).size === all.length, 'Two blocks or lines have the same ID');
        const keep = this.db.prepare('INSERT OR IGNORE INTO document_lines VALUES (?, ?, ?)');
        for (const id of all) keep.run(pack, id, document);
        return result;
    }
    // A typed block is matched with the lines it had. What left another block, or an earlier revision, can come back here.
    readTyped(document, pack, blocks, before, newId) {
        const story = this.assemble(pack), was = new Map(before.map(b => [b.id, b.lines]));
        const read = (b, gone, id) => fromText(story, b.typed, was.get(b.id) ?? [], gone, id);
        const kept = new Set();
        for (const b of blocks) for (const l of b.typed === undefined ? b.lines : read(b, [], () => null)) if (l.id) kept.add(l.id);
        const old = new Map(before.flatMap(b => b.lines).map(l => [l.id, l]));
        for (const {content} of this.revisions(document)) for (const l of content?.blocks?.flatMap(b => b.lines) ?? []) if (!old.has(l.id)) old.set(l.id, l);
        let gone = [...old.values()].filter(l => !kept.has(l.id));
        const result = new Map();
        for (const b of blocks) if (b.typed !== undefined) {
            const lines = read(b, [...gone], newId), taken = new Set(lines.map(l => l.id));
            gone = gone.filter(l => !taken.has(l.id));
            result.set(b, lines);
        }
        return result;
    }
    // Newest first.
    revisions(document) {
        return this.db.prepare('SELECT id FROM document_revisions WHERE document = ? ORDER BY rowid DESC').all(document).map(r => this.revision(document, r.id));
    }
    // One revision as this reader may see it.
    open(ref, document) {
        const head = this.head(document);
        requireValue(head, `Unknown document: ${document}`);
        return {head, ...this.revision(document, ref.revision ?? head)};
    }
    inspect(ref) {
        const document = `${ref.kind}:${ref.id}`, {head, record, content, withheld} = this.open(ref, document);
        const conflicts = new Set(this.db.prepare('SELECT result FROM document_saves WHERE document = ?').all(document)
            .map(r => JSON.parse(r.result)).filter(r => r.status === 'conflict').map(r => r.revision));
        const history = this.revisions(document).map(r => ({revision: r.record.id, parent: r.record.parent, author: r.record.author.name,
            createdAt: r.record.createdAt, ...(r.content ? {} : {removed: true}), ...(conflicts.has(r.record.id) ? {conflict: true} : {})}));
        return {document, title: content?.title || content?.name || ref.name, revision: record.id, head, removed: !content, content,
            author: record.author.name, createdAt: record.createdAt, history, links: this.links(ref, content), ...(withheld && {withheld})};
    }
    // Both directions: what this document names, and what names it.
    links(ref, content) {
        const names = (kind, c) => !c ? [] : kind === 'story' ? c.passages.map(p => ['passage', p])
            : kind === 'subject' ? (c.at ? [['subject', c.at]] : [])
            : kind === 'lore' ? [...c.about, ...c.known_by].map(s => ['subject', s])
            : c.blocks.flatMap(b => [['subject', b.when.to], ...b.lines.filter(l => l.by).map(l => ['subject', l.by]),
                ...b.tells.map(t => ['lore', t.lore]), ...b.if.filter(x => x.of).map(x => [x.fact === 'carries' ? 'subject' : 'lore', x.of])]);
        const mine = names(ref.kind, content).map(([kind, id]) => ['names', `forge:${kind}/${ref.pack}/${id}`]);
        const theirs = this.current(ref.pack).filter(d => names(d.kind, d.content).some(([kind, id]) => kind === ref.kind && id === ref.name))
            .map(d => ['named-by', `forge:${d.kind}/${ref.pack}/${d.name}`]);
        return [...mine, ...theirs];
    }
    current(pack) {
        return this.db.prepare('SELECT * FROM documents WHERE pack = ? AND head IS NOT NULL ORDER BY id').all(pack)
            .map(row => ({...row, ...this.revision(row.id, row.head)})).filter(d => d.content);
    }
    list({pack, kind, q} = {}) {
        const packs = pack ? [pack] : this.db.prepare('SELECT DISTINCT pack FROM documents ORDER BY pack').all().map(r => r.pack);
        const term = String(q ?? '').trim().toLowerCase();
        return packs.flatMap(p => this.current(p)).filter(d => (!kind || d.kind === kind) && (!term || JSON.stringify([d.name, d.content]).toLowerCase().includes(term)))
            .map(d => ({document: d.id, kind: d.kind, pack: d.pack, name: d.name, title: d.content.title ?? d.content.name,
                revision: d.head, author: d.record.author.name, updatedAt: d.record.createdAt}));
    }
    // A pack's documents as the one story that the rules in story.js read, in the order of its outlines.
    assemble(pack) {
        const all = this.current(pack), of = kind => all.filter(d => d.kind === kind);
        const outline = of('story').flatMap(d => d.content.passages), place = d => { const i = outline.indexOf(d.name); return i < 0 ? outline.length : i; };
        const named = kind => Object.assign(Object.create(null), Object.fromEntries(of(kind).map(d => [d.name, d.content])));
        return {pack, subjects: named('subject'), lore: named('lore'), items: [],
            passages: of('passage').sort((a, b) => place(a) - place(b)).map(d => ({id: d.name, ...d.content}))};
    }
    check(pack) {
        const story = this.assemble(pack), passages = new Set(story.passages.map(p => p.id));
        const holder = new Map(story.passages.flatMap(p => p.blocks.map(b => [b.id, p.id])));
        return [
            ...check(story).map(({text, view, id, phase}) => ({document: view === 'lore' ? `lore:${pack}/${id}` : `passage:${pack}/${holder.get(id)}`, ...(view === 'lore' ? {} : {block: id}), text, phase})),
            ...this.current(pack).filter(d => d.kind === 'story').flatMap(d => d.content.passages.filter(p => !passages.has(p))
                .map(p => ({document: d.id, text: `"${d.content.title}" lists the passage "${p}", which does not exist.`, phase: 'connect'}))),
        ];
    }
    // The problems in a pack, or only those of some of its documents.
    report(pack, wanted = null) {
        return {issues: this.check(pack).filter(i => !wanted || wanted.has(i.document)), withheld: 0};
    }
    secretCount() { return 0; }
}

// The same documents for agents and passwordless access. Everything a reader gets is built from `current`, where the secrets
// have been taken out: links, searches and checks can only name what is still there.
export class OpenDocuments extends DocumentStore {
    constructor(store) { super(store); this.all = new DocumentStore(store); }
    save() { throw new Error('Documents opened without their secrets cannot be saved'); }
    current(pack) {
        const all = this.all.current(pack), lore = all.filter(d => d.kind === 'lore'), secrets = lore.filter(d => d.content.secret).map(d => d.content);
        // Lore that was removed or never written may be secret too, so only what is known to be open counts as open.
        const open = new Set(lore.filter(d => !d.content.secret).map(d => d.name)), see = id => open.has(id);
        return all.filter(d => d.kind !== 'lore' || see(d.name)).map(d => {
            const content = {...d.content}, withheld = {secrets: 0, blocks: 0, notes: 0};
            if (d.kind === 'story') withheld.secrets = secrets.length;
            if (d.kind === 'subject') withheld.secrets = secrets.filter(s => s.about.includes(d.name) || s.known_by.includes(d.name)).length;
            if (d.kind === 'passage') {
                withheld.secrets = new Set(d.content.blocks.flatMap(loreIn).filter(id => !see(id))).size;
                content.blocks = d.content.blocks.map(b => withhold(b, see, secrets));
                withheld.blocks = content.blocks.filter(b => b.withheld).length;
                withheld.notes = content.blocks.flatMap((b, i) => b.withheld ? [] : d.content.blocks[i].lines.filter((l, j) => l.direction && !b.lines[j].direction)).length;
            }
            // A note is written for the team, so one beside a secret is likely to be about it.
            if (content.note !== undefined && (withheld.secrets || withheld.blocks)) { delete content.note; withheld.notes++; }
            return {...d, content, withheld};
        });
    }
    // The same answer whether a document is secret or does not exist, or guessing names would find the secret ones.
    open(ref, document) {
        const refuse = message => { throw Object.assign(new Error(message), {code: 'FORBIDDEN'}); };
        const found = this.current(ref.pack).find(d => d.id === document);
        if (!found) refuse(`${document} does not exist or is withheld. Ask a person who writes this story`);
        // An older revision may be from before something was marked as secret.
        if (ref.revision && ref.revision !== found.head) refuse('Only a person who signed in with an invitation can open an older revision');
        return found;
    }
    report(pack, wanted = null) {
        const {issues} = super.report(pack, wanted), all = this.all.report(pack, wanted).issues;
        return {issues, withheld: Math.max(0, all.length - issues.length)};
    }
    secretCount({pack, kind} = {}) {
        if (kind && kind !== 'lore') return 0;
        return this.all.list({pack, kind: 'lore'}).filter(d => !this.current(d.pack).some(o => o.id === d.document)).length;
    }
}
