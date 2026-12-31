// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {parseForgeRef} from '../scripts/domain.js';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {DocumentStore, OpenDocuments} from '../scripts/workspace/documents.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

const sample = JSON.parse(readFileSync(new URL('../docs/writing-journey/story.json', import.meta.url)));
const writer = {id: randomUUID(), name: 'Writer', role: 'author'};

function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'forge-documents-'));
    mkdirSync(join(root, 'packs/low-crossing'), {recursive: true});
    writeFileSync(join(root, 'packs/low-crossing/content-pack.json'), JSON.stringify({schema: 1, kind: 'mod', id: 'low_crossing', name: 'The Low Crossing',
        namespaces: ['low_crossing'], resources: 'resources', sources: 'source', requests: 'requests'}));
    let store = new WorkspaceStore({repoRoot: root}), documents = new DocumentStore(store);
    t.after(() => { store.close(); rmSync(root, {recursive: true, force: true}); });
    const save = (ref, content, expectedRevision = null, requestId = randomUUID(), author = writer) =>
        documents.save({ref: parseForgeRef(ref), content, expectedRevision, requestId, author});
    return {root, save, get store() { return store; }, get documents() { return documents; },
        inspect: ref => documents.inspect(parseForgeRef(ref)),
        reopen() { store.close(); store = new WorkspaceStore({repoRoot: root}); documents = new DocumentStore(store); },
        fill() {
            for (const [id, s] of Object.entries(sample.subjects)) save(`subject:low_crossing/${id}`, s);
            for (const [id, l] of Object.entries(sample.lore)) save(`lore:low_crossing/${id}`, l);
            for (const {id, ...p} of sample.passages) save(`passage:low_crossing/${id}`, p);
            save('story:low_crossing/main', {title: sample.title, passages: sample.passages.map(p => p.id)});
        }};
}
const F = 'passage:low_crossing/ferryman';
const typed = (...blocks) => ({kind: 'script', title: 'The Ferryman', blocks: blocks.map(([id, text]) => ({...(id && {id}), when: {event: 'talk', to: 'ferryman'}, typed: text}))});
const lines = doc => doc.content.blocks.map(b => b.lines.map(l => l.id));

test('a story is stored, read back and checked as it was written', t => {
    const f = fixture(t); f.fill(); f.reopen();
    const story = f.documents.assemble('low_crossing');
    assert.deepEqual(story.passages, sample.passages);
    assert.deepEqual({...story.lore}, sample.lore);
    assert.deepEqual({...story.subjects}, sample.subjects);
    // Item texts belong to the tables, which come later, so what they hint at is missing here.
    const issues = f.documents.check('low_crossing');
    assert.ok(issues.some(i => i.document === 'lore:low_crossing/7qd2' && /can never find out/.test(i.text)));
    assert.ok(issues.some(i => i.document === F && i.block === 'f4' && /can never be heard/.test(i.text)));
    f.save('story:low_crossing/other', {title: 'Other', passages: ['nowhere']});
    assert.ok(f.documents.check('low_crossing').some(i => i.document === 'story:low_crossing/other' && /"nowhere", which does not exist/.test(i.text)));
    assert.ok(f.inspect('subject:low_crossing/ferryman').links.some(([how, uri]) => how === 'named-by' && uri === 'forge:lore/low_crossing/7qd2'));
});

test('history keeps every save, and a stale one never replaces the current text', t => {
    const f = fixture(t), ref = 'lore:low_crossing/mill', lore = truth => ({title: 'The mill', truth});
    const first = f.save(ref, lore('One.')), request = randomUUID();
    const second = f.save(ref, lore('Two.'), first.revision, request);
    assert.deepEqual(f.save(ref, lore('Two.'), first.revision, request), second, 'a repeated request has one effect');
    assert.throws(() => f.save(ref, lore('Else.'), first.revision, request), /different content/);
    assert.equal(f.save(ref, lore('Two.'), second.revision).status, 'unchanged');
    const stale = f.save(ref, lore('Three.'), first.revision), blind = f.save(ref, lore('Four.'));
    assert.deepEqual([stale.status, blind.status, stale.head], ['conflict', 'conflict', second.revision]);
    f.reopen();
    const doc = f.inspect(ref);
    assert.equal(doc.content.truth, 'Two.');
    assert.deepEqual(doc.history.map(h => [h.revision, Boolean(h.conflict)]), [[blind.revision, true], [stale.revision, true], [second.revision, false], [first.revision, false]]);
    assert.equal(f.inspect(`${ref}@${stale.revision}`).content.truth, 'Three.');
    const gone = f.save(ref, null, second.revision);
    assert.equal(f.inspect(ref).removed, true);
    assert.deepEqual(f.documents.list({pack: 'low_crossing'}), []);
    f.save(ref, lore('Back.'), gone.revision);
    assert.equal(f.inspect(ref).content.truth, 'Back.');
    f.save(F, typed([null, 'One.']));
    for (const sql of ["UPDATE document_revisions SET content = '{}'", 'DELETE FROM document_revisions', 'DELETE FROM document_lines'])
        assert.throws(() => f.store.db.exec(sql), /immutable/);
});

test('a line keeps its ID however the script is typed', async t => {
    const A = 'The Ferryman: The ferry is not running.', B = 'You did not see a boot, did you?', C = 'Small one.';
    const cases = {
        'nothing changes': [[['x', `${A}\n${B}\n${C}`]], r => r('a b c')],
        'a line is edited': [[['x', `${A}\n${B}\nSmall ones.`]], r => r('a b c')],
        'a line is added': [[['x', `${A}\nIt is late.\n${B}\n${C}`]], r => r('a new b c')],
        'a line moves within a scene': [[['x', `The Ferryman: ${C}\nThe ferry is not running.\n${B}`]], r => r('c a b')],
        'a line moves to a later scene': [[['x', `${A}\n${B}`], [null, `The Ferryman: ${C}`]], r => r('a b', 'c')],
        'a line moves to an earlier scene': [[[null, `The Ferryman: ${C}`], ['x', `${A}\n${B}`]], r => r('c', 'a b')],
        'a line is typed twice': [[['x', `${A}\n${B}\n${C}`], [null, `The Ferryman: ${C}`]], r => r('a b c', 'new')],
    };
    for (const [name, [blocks, expect]] of Object.entries(cases)) await t.test(name, t => {
        const f = fixture(t);
        f.save('subject:low_crossing/ferryman', sample.subjects.ferryman);
        const first = f.save(F, typed([null, `${A}\n${B}\n${C}`])), [[a, b, c]] = lines(first), scene = first.content.blocks[0].id;
        assert.equal(first.content.blocks[0].lines[2].by, 'ferryman');
        const next = f.save(F, typed(...blocks.map(([id, text]) => [id && scene, text])), first.revision);
        expect((...want) => assert.deepEqual(lines(next).map(ids => ids.map(id => ({[a]: 'a', [b]: 'b', [c]: 'c'})[id] ?? 'new').join(' ')), want));
    });
    await t.test('a line comes back after a save without it', t => {
        const f = fixture(t), first = f.save(F, typed([null, `${B}\n${C}`])), scene = first.content.blocks[0].id;
        const less = f.save(F, typed([scene, C]), first.revision);
        assert.deepEqual(lines(f.save(F, typed([scene, `${B}\n${C}`]), less.revision)), lines(first));
    });
});

test('an ID belongs to one document, even after its line is gone', t => {
    const f = fixture(t), passage = id => ({kind: 'messages', title: 'Notices', blocks: [{when: {event: 'read', to: 'sign'}, lines: [{...(id && {id}), text: 'Closed.'}]}]});
    const first = f.save('passage:low_crossing/one', passage('k3f9'));
    f.save('passage:low_crossing/one', {kind: 'messages', title: 'Notices'}, first.revision);
    assert.throws(() => f.save('passage:low_crossing/two', passage('k3f9')), /belongs to another document/);
    assert.throws(() => f.inspect('passage:low_crossing/two'), /Unknown document/, 'a refused save leaves nothing behind');
    const double = passage('aa11'); double.blocks.push(double.blocks[0]);
    assert.throws(() => f.save('passage:low_crossing/two', double), /same ID/);
});

test('what does not fit is refused, not dropped', async t => {
    const f = fixture(t), when = {event: 'talk', to: 'ferryman'}, script = block => ({kind: 'script', title: '', blocks: [block]});
    const cases = {
        'an unknown field': ['lore:low_crossing/a', {title: '', truth: '', hidden: true}, /lore\.hidden is not a known field/],
        'an inherited name as a field': ['lore:low_crossing/a', {title: '', truth: '', constructor: 1}, /not a known field/],
        'a missing field': ['lore:low_crossing/a', {title: ''}, /lore\.truth is missing/],
        'an unknown event': [F, script({when: {event: 'sneeze', to: 'x'}, lines: []}), /event must be one of/],
        'a condition without its lore': [F, script({when, if: [{fact: 'knows'}], lines: []}), /needs an "of"/],
        'lines and typed text at once': [F, script({when, lines: [], typed: ''}), /either lines or typed/],
        'two rows in one line': [F, script({when, lines: [{text: 'a\nb'}]}), /one row/],
        'a typed line that is too long': [F, script({when, typed: 'a'.repeat(2001)}), /one row of at most 2000/],
        'a revision as the target': [`lore:low_crossing/a@${'a'.repeat(64)}`, {title: '', truth: ''}, /not one of its revisions/],
        'too much': ['story:low_crossing/a', {title: 'a', note: 'a'.repeat(1024 * 1024)}, /exceeds 1 MiB/],
    };
    for (const [name, [ref, content, want]] of Object.entries(cases)) await t.test(name, () => assert.throws(() => f.save(ref, content), want));
    assert.throws(() => parseForgeRef('lore:low_crossing/../a'), /Expected forge:lore/);
    f.save(F, script({when: {event: 'talk', to: 'constructor'}, lines: []}));
    assert.ok(f.documents.check('low_crossing').some(i => /"constructor", which does not exist/.test(i.text)));
});

// The sample story, with everything a careless view could let slip.
function withSecrets(f) {
    f.fill();
    const edit = (ref, change) => { const doc = f.inspect(ref), content = structuredClone(doc.content); change(content); return f.save(ref, content, doc.revision); };
    edit(F, p => { p.note = 'Tam must never say his own name.'; p.blocks[2].tells = [{lore: '7qd2', how: 'reveals'}]; p.thoughts = ['Is the younger brother too obvious?']; });
    edit('subject:low_crossing/ferryman', s => { s.note = 'He is the younger brother.'; });
    edit('passage:low_crossing/notices', p => { p.blocks.push({when: {event: 'enter', to: 'landing'}, lines: [{text: 'The ferryman is Tam.'}]}); });
    f.save('story:low_crossing/main', {title: 'The Low Crossing', note: 'It turns on who drowned.', passages: ['ferryman', 'dry_step', 'ledger', 'notices']}, f.inspect('story:low_crossing/main').revision);
    // Open when it was written, secret since; and secret until it was removed, with a scene that still tells it.
    const bell = f.save('lore:low_crossing/bell', {title: 'The bell', truth: 'The clapper is in the well.'});
    f.save('lore:low_crossing/bell', {title: 'The bell', truth: 'The clapper is in the well.', secret: true}, bell.revision);
    const mill = f.save('lore:low_crossing/mill_debt', {title: 'The debt', truth: 'The miller owed him.', secret: true, about: ['landing']});
    f.save('lore:low_crossing/mill_debt', null, mill.revision);
    f.save('passage:low_crossing/letter', {kind: 'book', title: 'A Letter', blocks: [{when: {event: 'read', to: 'inn'}, tells: [{lore: 'mill_debt', how: 'reveals'}], lines: [{text: 'You still owe me for the mill.'}]}]});
    return {bell: bell.revision};
}
const SECRET = /7qd2|n9hx|x5mz|mill_debt|low_crossing.bell|The bell"|Tam must|Tam went|is Tam|Which of us came out|I said yes|oil in it|Room 3 is the landing|owe me|younger brother|who drowned|too quickly|sluice|clapper is/;

test('without access a story is readable, and its secrets are only counted', t => {
    const f = fixture(t); withSecrets(f);
    const open = new OpenDocuments(f.store), read = ref => open.inspect(parseForgeRef(ref));
    const listed = open.list({pack: 'low_crossing'});
    const everything = JSON.stringify([listed, listed.map(d => read(d.document)), open.report('low_crossing')]);
    assert.equal(everything.match(SECRET)?.[0], undefined);
    assert.match(JSON.stringify(f.documents.list().map(d => f.inspect(d.document))), SECRET, 'a person still reads all of it');

    const ferryman = read(F), [f1, f2, f3, f4] = ferryman.content.blocks;
    assert.deepEqual(f1, sample.passages[0].blocks[0], 'an ordinary scene is untouched');
    assert.deepEqual([f2.lines.map(l => l.text), f2.tells, f2.withheld], [['That is a right boot.', 'It would not fit me.'], [], undefined], 'nothing shows that this is a lie');
    for (const b of [f3, f4]) assert.deepEqual([b.lines, b.tells, b.withheld], [[], [], true]);
    assert.deepEqual([f3.if, f4.if], [[{fact: 'night'}], []]);
    assert.deepEqual(ferryman.withheld, {secrets: 1, blocks: 2, notes: 3});
    assert.ok(open.list({pack: 'low_crossing', content: true}).every(d => d.content && !SECRET.test(JSON.stringify(d))), 'whole packs are no way around it');
    assert.deepEqual(read('subject:low_crossing/ferryman').withheld, {secrets: 1, blocks: 0, notes: 1});
    assert.equal(read('subject:low_crossing/ferryman').content.voice, sample.subjects.ferryman.voice);
    assert.equal(read('passage:low_crossing/notices').content.blocks[1].withheld, true, 'a line that repeats a secret needs no mark');
    assert.equal(read('passage:low_crossing/letter').content.blocks[0].withheld, true, 'a mark for removed lore still counts');
    assert.equal(read('lore:low_crossing/b4kt').content.truth, sample.lore.b4kt.truth);
    assert.deepEqual([open.secretCount(), open.secretCount({pack: 'low_crossing', kind: 'lore'}), open.secretCount({kind: 'passage'})], [4, 4, 0]);
    assert.ok(open.report('low_crossing').withheld > 0);
});

test('without access nothing can be found out by asking', t => {
    const f = fixture(t), {bell} = withSecrets(f), open = new OpenDocuments(f.store), read = ref => open.inspect(parseForgeRef(ref));
    const refusal = (kind, name, at = '') => { try { read(`${kind}:low_crossing/${name}${at}`); } catch (e) { return [e.code, e.message.replace(name, '*')]; } };
    const unknown = refusal('lore', 'nothing_like_it');
    assert.equal(unknown[0], 'FORBIDDEN');
    for (const [name, at] of [['7qd2'], ['mill_debt'], ['bell'], ['bell', `@${bell}`]]) assert.deepEqual(refusal('lore', name, at), unknown, name);
    // f3 had no mark in the first revision, so its lines would show there.
    const first = f.inspect(F).history.at(-1).revision;
    assert.throws(() => read(`${F}@${first}`), /older revision/);
    assert.equal(read(`${F}@${f.inspect(F).head}`).withheld.blocks, 2);
    for (const q of ['7qd2', 'is Tam', 'I said yes', 'owe me', 'too quickly', 'who drowned']) assert.deepEqual(open.list({q}), [], q);
    assert.equal(open.list({q: 'right boot'}).length, 1);
    assert.throws(() => open.save({}), /cannot be saved/);
});

test('over HTTP people read everything, and agents and passwordless access read it without the secrets', async t => {
    const f = fixture(t), sessions = new WorkspaceSessions(f.store, null);
    mkdirSync(join(f.root, 'out'));
    const server = createWorkspaceServer(f.store, {authenticated: true, assetOutDir: join(f.root, 'out'), localDev: {enabled: true, author: 'Local', role: 'author'}});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await server.shutdown(); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const signIn = role => ({Cookie: `forge_login=${sessions.login(sessions.invite({name: role, role}).token).secret}`});
    const author = signIn('author'), reviewer = signIn('reviewer');
    const call = async (headers, path, body) => {
        const res = await fetch(base + path, body ? {method: 'POST', headers: {...headers, Origin: base, 'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {headers});
        return [res.status, await res.json()];
    };
    const act = (headers, command, params = {}, ref = 'lore:low_crossing/7qd2') => call(headers, '/api/domain/act', {command, selection: [ref], params});

    const stream = await fetch(`${base}/api/events`, {headers: author}), events = stream.body.getReader();
    await events.read();
    const [status, saved] = await act(author, 'document.save', {content: sample.lore['7qd2']});
    assert.equal(status, 200);
    assert.equal(saved.result.status, 'saved');
    assert.ok(saved.result.issues.length);
    assert.equal((await act(author, 'document.save', {content: sample.lore['7qd2']}, 'lore:nowhere/7qd2'))[0], 400);
    const inspect = '/api/domain/inspect?ref=lore:low_crossing/7qd2', query = '/api/domain/query?domain=documents&pack=low_crossing';
    assert.equal((await call(reviewer, inspect))[1].summary.content.truth, sample.lore['7qd2'].truth);
    assert.deepEqual((await call(reviewer, query))[1].selection, ['forge:lore/low_crossing/7qd2']);
    assert.equal((await act(reviewer, 'document.check'))[1].result.ok, false);
    assert.equal((await act(reviewer, 'document.save', {content: sample.lore['7qd2']}))[0], 403);

    await act(author, 'document.save', {content: {...sample.passages[0], id: undefined}}, F);
    await act(author, 'document.save', {content: sample.lore.b4kt}, 'lore:low_crossing/b4kt');
    assert.ok((await call(author, `/api/domain/inspect?ref=${F}`))[1].applicableCommands.some(c => c.id === 'document.save'));
    const agent = {Authorization: `Bearer ${sessions.mintAgentToken({name: 'Agent', role: 'author'}).token}`};
    for (const [who, headers] of Object.entries({agent, passwordless: {}})) {
        const refused = [await call(headers, inspect), await act(headers, 'entity.inspect'), await act(headers, 'document.check')];
        for (const ref of ['lore:low_crossing/7qd2', F]) for (const c of ['document.save', 'document.remove']) refused.push(await act(headers, c, {content: sample.lore['7qd2']}, ref));
        for (const [code] of refused) assert.equal(code, 403, who);
        const [, found] = await call(headers, query);
        assert.deepEqual([found.selection, found.withheld], [['forge:lore/low_crossing/b4kt', 'forge:passage/low_crossing/ferryman'], 1], who);
        const [code, passage] = await call(headers, `/api/domain/inspect?ref=${F}`);
        assert.equal(code, 200);
        assert.equal(passage.summary.content.blocks[0].lines[0].text, 'The ferry is not running.');
        assert.deepEqual(passage.summary.withheld, {secrets: 1, blocks: 2, notes: 2});
        assert.ok(!passage.applicableCommands.some(c => c.id === 'document.save'), 'it is not offered what it may not do');
        const [, checked] = await act(headers, 'document.check', {}, 'pack:low_crossing');
        assert.equal(checked.result.ok, false); assert.ok(checked.result.withheld > 0);
        const [, batch] = await call(headers, '/api/domain/batch', {steps: [{op: 'query', domain: 'documents'}, {op: 'inspect', ref: 'lore:low_crossing/7qd2'}, {op: 'inspect', ref: F}], stopOnError: false});
        assert.deepEqual(batch.steps.map(s => s.ok), [true, false, true], who);
        for (const body of [found, passage, checked, batch]) assert.ok(!/is Tam|7qd2"|I said yes|Which of us|too quickly/.test(JSON.stringify(body).replaceAll('lore:low_crossing/7qd2', '')), who);
    }
    assert.equal(f.inspect('lore:low_crossing/7qd2').history.length, 1);
    // Every signed-in client hears events. None of what was done above may name a document.
    await act(author, 'directive.queue', {note: 'Read it'}, 'pack:low_crossing');
    let heard = '';
    while (!heard.includes('directive:updated')) heard += new TextDecoder().decode((await events.read()).value);
    assert.ok(!/7qd2|b4kt|ferryman/.test(heard));
    await events.cancel();
});
