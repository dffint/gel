import * as THREE from 'three';

/**
 * Computes bounding box, triangle-area-weighted true center of gravity,
 * child mesh references, and caches base vertex positions for deformation.
 *
 * @param {THREE.Object3D} root - The loaded GLTF scene root.
 * @returns {{ size: THREE.Vector3, centerOfGravity: THREE.Vector3, simpleCentroid: THREE.Vector3, meshes: THREE.Mesh[] }}
 */
export function computeModelMetrics(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  // Offset root children so pivot is bottom-center (feet at Y = 0)
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);

  const meshes = [];
  let totalArea = 0;
  const weightedCentroid = new THREE.Vector3(0, 0, 0);
  const simpleCentroid = new THREE.Vector3(0, 0, 0);
  let totalVerts = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const triCentroid = new THREE.Vector3();

  root.traverse((child) => {
    if (child.isMesh && child.geometry && child.geometry.attributes.position) {
      let pos = child.geometry.attributes.position;

      // De-interleave and dequantize to standard Float32BufferAttribute if needed
      // (ensures meshopt/quantized vertex buffers can be cleanly animated and deformed)
      if (pos.isInterleavedBufferAttribute || pos.array.constructor !== Float32Array || pos.normalized) {
        const floatPositions = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          floatPositions[i * 3] = pos.getX(i);
          floatPositions[i * 3 + 1] = pos.getY(i);
          floatPositions[i * 3 + 2] = pos.getZ(i);
        }
        pos = new THREE.BufferAttribute(floatPositions, 3);
        child.geometry.setAttribute('position', pos);
      }

      child.geometry.computeBoundingBox();
      // Cache pristine original vertex positions for deformation animations
      child.userData.basePositions = new Float32Array(pos.array);
      child.userData.boundingBox = child.geometry.boundingBox.clone();
      meshes.push(child);

      const index = child.geometry.index;

      // 1. Simple vertex average
      for (let i = 0; i < pos.count; i++) {
        vA.fromBufferAttribute(pos, i);
        child.localToWorld(vA);
        simpleCentroid.add(vA);
        totalVerts++;
      }

      // 2. Triangle-area-weighted centroid (true physical center of mass of the surface shell)
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          vA.fromBufferAttribute(pos, index.getX(i));
          vB.fromBufferAttribute(pos, index.getX(i + 1));
          vC.fromBufferAttribute(pos, index.getX(i + 2));
          child.localToWorld(vA);
          child.localToWorld(vB);
          child.localToWorld(vC);

          cb.subVectors(vC, vB);
          ab.subVectors(vA, vB);
          cb.cross(ab);
          const area = cb.length() * 0.5;

          triCentroid.set(
            (vA.x + vB.x + vC.x) / 3,
            (vA.y + vB.y + vC.y) / 3,
            (vA.z + vB.z + vC.z) / 3
          );
          weightedCentroid.addScaledVector(triCentroid, area);
          totalArea += area;
        }
      }
    }
  });

  if (totalVerts > 0) simpleCentroid.divideScalar(totalVerts);
  const cog = (totalArea > 0.0001) ? weightedCentroid.divideScalar(totalArea) : simpleCentroid.clone();

  return {
    size,
    centerOfGravity: cog,
    simpleCentroid,
    meshes
  };
}
