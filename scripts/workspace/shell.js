// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Panels stay mounted while hidden so tools retain input, selections and listeners.
ContentForge.register('shell', (api, {name}) => {
    const {root}=api;
    root.classList.add('forge-shell');
    const bar=api.find(':scope > [data-bar]');
    const slots=new Map([['stage',api.find(':scope > [data-stage]')],['bar',bar]]);
    const controls = root.querySelector(':scope > [data-bar] .dock-buttons');

    // Dockable-on-scroll sub-nav & grid density controls (for scrollable workspace apps)
    if (bar && controls && name !== 'paint') {
        const subnavKey = name + '.subnav';
        const densityKey = name + '.density';
        let docked = true;
        let dense = true;
        try {
            if (api.read(subnavKey) === 'float') docked = false;
            if (api.read(densityKey) === 'comfort') dense = false;
        } catch {}

        // Settings that are chosen once sit in a menu, so the bar keeps room for what the page is about.
        const menu = document.createElement('details');
        menu.className = 'dock-view';
        menu.innerHTML = '<summary>View</summary><div><label><input type="checkbox"> Keep the bar in sight</label><label><input type="checkbox"> Compact cards</label></div>';
        const [dockInput, denseInput] = menu.querySelectorAll('input');
        const applyDock = value => {
            docked = dockInput.checked = value;
            root.dataset.subnav = docked ? 'docked' : 'float';
        };
        applyDock(docked);
        api.listen(dockInput, 'change', () => {
            applyDock(dockInput.checked);
            syncScroll();
            try { api.write(subnavKey, docked ? 'docked' : 'float'); } catch {}
        });
        const applyDensity = value => {
            dense = denseInput.checked = value;
            root.dataset.density = dense ? 'dense' : 'comfort';
            api.emit('density:changed', {name, dense});
        };
        applyDensity(dense);
        api.listen(denseInput, 'change', () => {
            applyDensity(denseInput.checked);
            try { api.write(densityKey, dense ? 'dense' : 'comfort'); } catch {}
        });
        api.listen(document, 'click', event => { if (!menu.contains(event.target)) menu.open = false; });
        api.listen(menu, 'keydown', event => {
            if (event.key !== 'Escape' || !menu.open) return;
            menu.open = false;
            menu.querySelector('summary').focus();
        });

        const syncScroll = () => {
            bar.dataset.stuck = docked && window.scrollY > 36 ? 'true' : 'false';
        };
        syncScroll();
        api.listen(window, 'scroll', syncScroll, {passive: true});
        controls.append(menu);
        api.cleanup(() => menu.remove());
    }

    for (const panel of root.querySelectorAll(':scope > [data-dock]')) {
        const slot = panel.dataset.dock;
        slots.set(slot,panel);
        const key = name + '.' + slot;
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.textContent = panel.getAttribute('aria-label');
        panel.id ||= name + '.' === 'paint.' ? name + '-' + slot : (panel.id || name + '-' + slot);
        toggle.setAttribute('aria-controls', panel.id);
        function apply(hidden) {
            panel.hidden = hidden;
            toggle.setAttribute('aria-expanded', String(!hidden));
        }
        let hidden = panel.hasAttribute('data-default-closed');
        try {
            const saved = api.read(key);
            if (saved === 'closed') hidden = true;
            else if (saved === 'open') hidden = false;
        } catch {}
        if (name === 'assets' && ['#registry','#audit'].includes(location.hash)) hidden = false;
        apply(hidden);
        api.cleanup(()=>toggle.remove());
        api.listen(toggle,'click',() => {
            apply(!panel.hidden);
            try { api.write(key, panel.hidden ? 'closed' : 'open'); } catch {}
            api.emit('layout:changed',{name,slot,hidden:panel.hidden});
        });
        controls.append(toggle);
    }
    api.on('selection:changed', ({count})=>{
        const output=api.find('[data-selection]');
        if(output)output.textContent=count?count+' selected':'';
    });
    api.on('paint:open',asset=>api.navigate(api.paintURL(asset)));
    function attach(id,slot,props={}){
        if(!slots.get(slot))throw Error('Missing shell slot '+slot);
        return api.mount(id,slots.get(slot),{...props,shell:root});
    }
    return {mount:api.mount,attach};
});
