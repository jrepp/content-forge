// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Retain each placement's transform and UVs. Share geometry only when every
// element is identical, including orientation, texture references and tint.
export function packCornerGeometry(cohort) {
    const table = [], indices = new Map();
    const entries = cohort.entries.map(entry => {
        if (entry.kind !== 'corner') return entry;
        const views = entry.views.map(view => ({
            ...view,
            models: view.models.map(({elements, ...model}) => {
                const key = JSON.stringify(elements);
                if (!indices.has(key)) {
                    indices.set(key, table.length);
                    table.push(elements);
                }
                return {...model, geometryIndex: indices.get(key)};
            })
        }));
        return {...entry, views};
    });
    return table.length ? {...cohort, entries, cornerGeometry: table} : cohort;
}

export function restoreCornerGeometry(cohort) {
    if (!cohort.cornerGeometry) return cohort;
    for (const entry of cohort.entries) {
        if (entry.kind !== 'corner') continue;
        for (const view of entry.views) for (const model of view.models) {
            model.elements = cohort.cornerGeometry[model.geometryIndex];
            delete model.geometryIndex;
        }
    }
    delete cohort.cornerGeometry;
    return cohort;
}
