import fs from 'node:fs';
import * as THREE from 'three';
globalThis.self = globalThis;
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const buf = fs.readFileSync('glb/ellie_min.glb');
loader.parse(buf.buffer, '', (gltf) => {
  const root = gltf.scene;
  let minXVert = null, maxXVert = null;
  root.traverse((c) => {
    if (c.isMesh && c.geometry) {
      const pos = c.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        c.localToWorld(v);
        if (!minXVert || v.x < minXVert.x) minXVert = v.clone();
        if (!maxXVert || v.x > maxXVert.x) maxXVert = v.clone();
      }
    }
  });

  console.log(`Min X vertex: [${minXVert.x.toFixed(3)}, ${minXVert.y.toFixed(3)}, ${minXVert.z.toFixed(3)}]`);
  console.log(`Max X vertex: [${maxXVert.x.toFixed(3)}, ${maxXVert.y.toFixed(3)}, ${maxXVert.z.toFixed(3)}]`);
});
