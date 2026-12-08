import * as THREE from 'three';

/**
 * Creates vinyl toy physical materials.
 */
export function createVinylMaterials(texture, style = 'classic', options = {}) {
  const { wireframe = false } = options;

  if (style === 'sofubi') {
    // Japanese Sofubi style: waxy, soft sheen, gentle diffuse falloff
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: texture,
      roughness: 0.35,
      metalness: 0.01,
      clearcoat: 0.85,
      clearcoatRoughness: 0.22,
      sheen: 0.4,
      sheenColor: new THREE.Color(0xffffff),
      wireframe
    });

    const sideMat = new THREE.MeshPhysicalMaterial({
      map: texture,
      roughness: 0.45,
      metalness: 0.01,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      wireframe
    });

    return [frontMat, sideMat];
  }

  if (style === 'molded-band') {
    // Front uses the texture, side uses vertex colors sampled from emoji rim
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: texture,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      wireframe
    });

    const sideMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.02,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      wireframe
    });

    return [frontMat, sideMat];
  }

  // Classic high-gloss designer art toy
  const vinylMat = new THREE.MeshPhysicalMaterial({
    map: texture,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    wireframe
  });

  const sideMat = new THREE.MeshPhysicalMaterial({
    map: texture,
    roughness: 0.35,
    metalness: 0.02,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    wireframe
  });

  return [vinylMat, sideMat];
}
