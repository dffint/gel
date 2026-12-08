import fs from 'node:fs';
import * as THREE from 'three';
globalThis.self = globalThis;
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { computeModelMetrics } from '../js/engine/geometry-utils.js';

const models = ['glb/ellie_min.glb', 'glb/inky_min.glb', 'glb/mrmeow_min.glb'];

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

for (const path of models) {
  const buf = fs.readFileSync(path);
  loader.parse(buf.buffer, '', (gltf) => {
    const root = gltf.scene;
    const rawBox = new THREE.Box3().setFromObject(root);
    console.log(`\n=== Model: ${path} ===`);
    console.log(`Raw Box: min=[${rawBox.min.x.toFixed(3)}, ${rawBox.min.y.toFixed(3)}, ${rawBox.min.z.toFixed(3)}] max=[${rawBox.max.x.toFixed(3)}, ${rawBox.max.y.toFixed(3)}, ${rawBox.max.z.toFixed(3)}]`);
    console.log(`Raw Size: [${(rawBox.max.x - rawBox.min.x).toFixed(3)}, ${(rawBox.max.y - rawBox.min.y).toFixed(3)}, ${(rawBox.max.z - rawBox.min.z).toFixed(3)}]`);

    const metrics = computeModelMetrics(root);
    console.log(`Metrics Size: [${metrics.size.x.toFixed(3)}, ${metrics.size.y.toFixed(3)}, ${metrics.size.z.toFixed(3)}]`);
    console.log(`CoG: [${metrics.centerOfGravity.x.toFixed(3)}, ${metrics.centerOfGravity.y.toFixed(3)}, ${metrics.centerOfGravity.z.toFixed(3)}]`);

    const centeredBox = new THREE.Box3().setFromObject(root);
    console.log(`Centered Box: min=[${centeredBox.min.x.toFixed(3)}, ${centeredBox.min.y.toFixed(3)}, ${centeredBox.min.z.toFixed(3)}] max=[${centeredBox.max.x.toFixed(3)}, ${centeredBox.max.y.toFixed(3)}, ${centeredBox.max.z.toFixed(3)}]`);
  });
}
