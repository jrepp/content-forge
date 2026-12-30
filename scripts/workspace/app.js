// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
};
const short = id => id.slice(0, 12);
let currentPerson = null, authRequired = false, editorBuild = null;
const selectedCandidates = new Set();
const editors = new Map();
window.addEventListener('message', event => {
    if (event.origin !== location.origin || !['forge:ready', 'forge:saved', 'forge:candidate'].includes(event.data?.type)) return;
    const editor = editors.get(event.data.session);
    if (!editor || event.source !== editor.window || (editor.instance && editor.instance !== event.data.instance)) return;
    editor.instance = event.data.instance;
    if (event.data.type !== 'forge:ready') load().catch(error => { document.querySelector('#loading').textContent = error.message; });
});
const api=ContentForge.request;
function paintLink(tool,pack,target){
    const a=el('a','Paint copy ↗');
    a.href=tool.paintURL({pack,target});
    return a;
}
async function identity() {
    const info = await ContentForge.auth.refresh();
    currentPerson = info.person; authRequired = info.authenticated; editorBuild = info.editor;
    const host = document.querySelector('#identity');
    const bar = document.querySelector('header .bar');
    const authStage = document.querySelector('#auth-stage');
    const shellEl = document.querySelector('[data-shell="assets"]');
    const ui = ContentForge.createUI();
    host.replaceChildren();
    if (currentPerson) {
        if (bar && host.parentElement !== bar) bar.append(host);
        host.className = 'cf-header-actions flex flex-wrap items-center gap-2';
        if (shellEl) shellEl.hidden = false;
        const devMode = Boolean(info.localDev?.enabled);
        const reloadAuth = async () => { browserTool = null; await identity(); await load(); };
        host.append(
            ui.badge({
                label: devMode ? `Local dev · ${currentPerson.name} · ${currentPerson.role}` : `${currentPerson.name} · ${currentPerson.role}`,
                tone: currentPerson.role === 'author' ? 'mint' : 'gold'
            }),
            ...((currentPerson.role === 'author' || devMode) ? [ui.button({
                size: 'sm',
                label: devMode ? 'Role & access' : 'Team & invites',
                onClick: () => ContentForge.auth.openTeamDialog({onAuthChange: reloadAuth})
            })] : []),
            ...(devMode ? [] : [ui.button({
                size: 'sm',
                label: 'Sign out',
                busyLabel: 'Signing out…',
                onClick: async () => {
                    await ContentForge.auth.logout();
                    await reloadAuth();
                }
            })])
        );
    } else if (authRequired) {
        if (authStage && host.parentElement !== authStage) authStage.append(host);
        host.className = 'block w-full';
        if (shellEl) shellEl.hidden = true;
        ContentForge.auth.renderSignInCard(host, {
            destination: '/assets' + location.hash,
            onSuccess: async () => {
                await identity();
                await load();
            }
        });
    } else {
        if (bar && host.parentElement !== bar) bar.append(host);
        host.className = 'cf-header-actions flex items-center gap-2';
        if (shellEl) shellEl.hidden = false;
    }
}
const shellReady=ContentForge.mount('shell',document.querySelector('[data-shell]'),{name:'assets'});
let browserTool;
async function load(notice = '') {
    const assetShell=await shellReady;
    if (authRequired && !currentPerson) { document.querySelector('#loading').textContent = 'Sign in to open your workspace.'; document.querySelector('#families').replaceChildren(); document.querySelector('#construction').replaceChildren(); return; }
    if(!browserTool){
        browserTool=assetShell.mount('library',document.querySelector('#asset-browser'));
        await browserTool;
        await assetShell.attach('palette-dock','right');
        assetShell.mount('cohort-reviews',document.querySelector('#cohorts'));
        assetShell.mount('enigmatica-explorer',document.querySelector('#enigmatica'));
        if(currentPerson)assetShell.mount('registry',document.querySelector('#registry'),{currentPerson});
        assetShell.mount('audit',document.querySelector('#mod-audit'),{currentPerson});
    }
    await assetShell.mount('construction',document.querySelector('#construction'));
    await assetShell.mount('families',document.querySelector('#families'),{notice,currentPerson,editorBuild,editors,selectedCandidates,load});
}
identity().then(() => load()).catch(error => { document.querySelector('#loading').textContent = error.message; });
