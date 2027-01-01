// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

// Reuse the viewer's existing UV, tint, rotation and material code once per
// distinct block. Bake placements into indexed buffers to keep corner bounds
// accurate for camera framing and to avoid one draw call per relief face.
export function buildCornerBatches(THREE, models, buildModel) {
    const scene = new THREE.Group();
    const templates = new Map();
    const batches = new Map();
    for (const model of models) {
        if (!Array.isArray(model.offset) || model.layers?.length) {
            scene.add(buildModel(model));
            continue;
        }
        if (!templates.has(model.elements)) templates.set(model.elements, new Map());
        const variants = templates.get(model.elements);
        const key = JSON.stringify([model.x, model.y, model.cornerScale, model.previewTint]);
        if (!variants.has(key)) {
            const root = buildModel({...model, offset: [0, 0, 0]});
            root.updateMatrixWorld(true);
            const groups = new Map();
            root.traverse(mesh => {
                if (!mesh.isMesh) return;
                const material = mesh.material;
                if (!groups.has(material)) groups.set(material, []);
                groups.get(material).push(mesh.geometry.applyMatrix4(mesh.matrixWorld));
                if (!batches.has(material)) {
                    batches.set(material, {cast: mesh.castShadow, receive: mesh.receiveShadow,
                        placements: [], vertices: 0, indices: 0});
                }
            });
            variants.set(key, groups);
        }
        for (const [material, parts] of variants.get(key)) {
            const batch = batches.get(material);
            batch.placements.push({parts, offset: model.offset});
            for (const g of parts) {
                batch.vertices += g.attributes.position.count;
                batch.indices += g.index.count;
            }
        }
    }
    for (const [material, batch] of batches) {
        const positions = new Float32Array(batch.vertices * 3);
        const normals = new Float32Array(batch.vertices * 3);
        const uv = new Float32Array(batch.vertices * 2);
        const indices = batch.vertices < 65535 ? new Uint16Array(batch.indices) : new Uint32Array(batch.indices);
        let v = 0, i = 0;
        for (const {parts, offset} of batch.placements) {
            const [x, y, z] = offset.map(n => n * 16);
            for (const part of parts) {
                const a = part.attributes;
                const points = a.position.array;
                for (let j = 0; j < points.length; j += 3) {
                    positions[v*3+j] = points[j] + x;
                    positions[v*3+j+1] = points[j+1] + y;
                    positions[v*3+j+2] = points[j+2] + z;
                }
                normals.set(a.normal.array, v * 3);
                uv.set(a.uv.array, v * 2);
                for (const index of part.index.array) indices[i++] = v + index;
                v += a.position.count;
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        const coords = new THREE.BufferAttribute(uv, 2);
        geometry.setAttribute('uv', coords);
        geometry.setAttribute('uv2', coords);
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = batch.cast;
        mesh.receiveShadow = batch.receive;
        scene.add(mesh);
    }
    return scene;
}
