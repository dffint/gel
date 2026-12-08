import fs from 'node:fs';
import * as THREE from 'three';
globalThis.self = globalThis;
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { computeModelMetrics } from '../js/engine/geometry-utils.js';

const models = [
  { id: 'inky', path: 'glb/inky_min.glb', scale: [1, 1, 1] },
  { id: 'mrmeow', path: 'glb/mrmeow_min.glb', scale: [0.88, 0.88, 0.88] },
  { id: 'mrsmeow', path: 'glb/mrsmeow_min.glb', scale: [0.92, 0.92, 0.92] },
  { id: 'ellie', path: 'glb/ellie_min.glb', scale: [1.12, 1.12, 1.12] },
  { id: 'bunny', path: 'glb/bunny_min.glb', scale: [1.12, 1.12, 1.12] },
  { id: 'eagle', path: 'glb/eagle_min.glb', scale: [1.12, 1.12, 1.12] }
];

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

for (const m of models) {
  const buf = fs.readFileSync(m.path);
  loader.parse(buf.buffer, '', (gltf) => {
    const root = gltf.scene;
    const metrics = computeModelMetrics(root);
    const sx = m.scale[0];
    const sy = m.scale[1];
    const sz = m.scale[2];

    const scaledW = metrics.size.x * sx;
    const scaledH = metrics.size.y * sy;
    const scaledD = metrics.size.z * sz;

    console.log(`\nHero [${m.id}]:`);
    console.log(`  Raw Size: [${metrics.size.x.toFixed(3)}, ${metrics.size.y.toFixed(3)}, ${metrics.size.z.toFixed(3)}]`);
    console.log(`  Scaled Size: [${scaledW.toFixed(3)}, ${scaledH.toFixed(3)}, ${scaledD.toFixed(3)}]`);
    console.log(`  Half-Width: ${(scaledW * 0.5).toFixed(3)}`);
  });
}
