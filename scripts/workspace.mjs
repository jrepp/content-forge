// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {GameBridge} from './workspace/game-bridge.mjs';
import {execFileSync} from 'node:child_process';
import {repoRoot, loadConfig} from './config.mjs';
import {WorkspaceStore} from './workspace/store.mjs';
import {createWorkspaceServer} from './workspace/server.mjs';
import {readEditorBuild} from './workspace/editor-build.mjs';
import {WorkspaceSessions} from './workspace/sessions.mjs';
import {WorkspaceWorkflow} from './workspace/workflow.mjs';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';

const [command = 'serve', ...args] = process.argv.slice(2);
const flags = new Set();
const kvArgs = [];
for (let i = 0; i < args.length; i++) {
    if (['--dev-auth', '--token-auth'].includes(args[i])) flags.add(args[i]);
    else kvArgs.push(args[i]);
}
const option = (name, fallback) => {
    const i = kvArgs.indexOf(name);
    if (i < 0) return fallback;
    if (!kvArgs[i + 1] || kvArgs[i + 1].startsWith('--')) throw new Error(`Missing ${name} value`);
    return kvArgs[i + 1];
};
const allowed = new Set(['--port', '--author', '--role', '--person', '--mode', '--hours', '--name', '--days', '--server']);
for (let i = 0; i < kvArgs.length; i += 2) if (!allowed.has(kvArgs[i])) throw new Error(`Unknown option ${kvArgs[i]}`);
if (!['init', 'catalog', 'serve', 'invite', 'agent-token', 'renew', 'revoke-person', 'dev-access', 'game-token', 'game-servers', 'revoke-game-server'].includes(command)) {
    throw new Error('Usage: workspace.mjs init|catalog|serve|invite|agent-token|game-token|game-servers|revoke-game-server|renew|revoke-person|dev-access [--author NAME] [--role author|reviewer] [--hours N] [--name SERVER] [--days N] [--server ID] [--port N] [--dev-auth|--token-auth]');
}

const config = loadConfig();
const defaultAuthor = () => option('--author', null) || config.workspace.author ||
    execFileSync('git', ['config', 'user.name'], {cwd: repoRoot, encoding: 'utf8'}).trim() || 'Local Author';

if (command === 'dev-access') {
    const mode = option('--mode', 'status');
    if (!['enable', 'disable', 'status'].includes(mode)) throw new Error('Expected --mode enable|disable|status');
    if (mode !== 'status') {
        const next = {
            schema: 1,
            enabled: mode === 'enable',
            author: defaultAuthor(),
            role: ['author', 'reviewer'].includes(option('--role', config.workspace.role)) ? option('--role', config.workspace.role) : 'author',
            updatedAt: new Date().toISOString()
        };
        mkdirSync(dirname(config.workspace.overridePath), {recursive: true});
        writeFileSync(config.workspace.overridePath, JSON.stringify(next, null, 2) + '\n');
        console.log(JSON.stringify({overridePath: config.workspace.overridePath, ...next}, null, 2));
    } else {
        console.log(JSON.stringify(config.workspace, null, 2));
    }
    process.exit(0);
}

// FORGE_WORKSPACE_STORE names another store file, for tests and for trying things out.
const store = new WorkspaceStore({repoRoot, ...(process.env.FORGE_WORKSPACE_STORE ? {path: process.env.FORGE_WORKSPACE_STORE} : {})});
if (command === 'serve') {
    const port = Number(option('--port', '8767'));
    if (!Number.isInteger(port) || port < 1 || port > 65535) { store.close(); throw new Error('Invalid port'); }
    const editor = existsSync(join(repoRoot, '.forge-workspace/editor/current.json')) ? readEditorBuild() : null;
    const authorName = defaultAuthor();
    const devEnabled = flags.has('--dev-auth') ? true : flags.has('--token-auth') ? false : config.workspace.devAuth;
    const localDev = {
        enabled: devEnabled,
        author: authorName,
        role: ['author', 'reviewer'].includes(option('--role', config.workspace.role)) ? option('--role', config.workspace.role) : 'author',
        persistPath: config.workspace.overridePath
    };
    const sessions = new WorkspaceSessions(store, editor);
    const invitation = devEnabled ? null : sessions.invite({name: authorName, role: 'author'});
    if (devEnabled) sessions.localDevPerson({name: localDev.author, role: localDev.role});
    const workflow = new WorkspaceWorkflow(store, editor);
    const server = createWorkspaceServer(store, {editor, authenticated: true, workflow, localDev});
    server.on('error', error => { console.error(error.message); store.close(); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => {
        const authLine = devEnabled
            ? `Access: Passwordless local dev override ACTIVE (${localDev.author} · ${localDev.role})`
            : `Sign in with this one-time author token (15 minutes): ${invitation.token}`;
        console.log(`Content-forge workspace: http://127.0.0.1:${port}\n${authLine}\n${store.catalog().length} families. ${editor ? 'Pinned web editor ready.' : 'Run npm run workspace:editor-build to prepare Blockbench.'}`);
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { await server.shutdown(); store.close(); }));
} else {
    try {
        const sessions = new WorkspaceSessions(store, null);
        const result = command === 'catalog' ? store.catalog()
            : command === 'invite' ? sessions.invite({name: option('--author', ''), role: option('--role', 'reviewer')})
            : command === 'agent-token' ? sessions.mintAgentToken({
                name: option('--author', ''),
                role: option('--role', 'author'),
                expiresInHours: Number(option('--hours', '168'))
            })
            : command === 'game-token' ? new GameBridge(store).mintServerToken({name: option('--name', ''), days: Number(option('--days', '365'))})
            : command === 'game-servers' ? new GameBridge(store).listServers()
            : command === 'revoke-game-server' ? new GameBridge(store).revokeServer(option('--server', ''))
            : command === 'renew' ? sessions.renew(option('--person',''))
            : command === 'revoke-person' ? sessions.revokePerson(option('--person', ''))
            : store.initialize({author: defaultAuthor()});
        console.log(JSON.stringify(result, null, 2));
    } finally { store.close(); }
}
