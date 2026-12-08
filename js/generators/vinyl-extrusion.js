import * as THREE from 'three';
import { defaultZProfile, triangulateCells, relaxContourBoundaries } from './contour-geometry.js';

/**
 * Technique 4: Smooth Vinyl (Contour-Relaxed + Seamless Welded Rim).
 * Relaxes boundary vertices along the continuous silhouette contour to eliminate
 * jagged grid stair-step serrations, resulting in a smooth molded designer toy.
 */
export function buildSmoothVinylMesh(data, options = {}) {
  const depthScale = typeof options === 'number' ? options : (options?.depthScale ?? 0.32);
  const { res, inside, dist, gradX, gradY } = data;
  const positions = [];
  const uvs = [];
  const indices = [];

  const frontMap = new Int32Array(res * res).fill(-1);
  const backMap = new Int32Array(res * res).fill(-1);
  const isBoundary = new Uint8Array(res * res);

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const idx = y * res + x;
      if (!inside[idx]) continue;
      const onEdge = (
        x === 0 || x === res - 1 || y === 0 || y === res - 1 ||
        !inside[idx - 1] || !inside[idx + 1] || !inside[idx - res] || !inside[idx + res]
      );
      if (onEdge) isBoundary[idx] = 1;
    }
  }

  const { smoothX, smoothY } = relaxContourBoundaries(res, inside, isBoundary);

  const addVert = (gx, gy, z) => {
    const idx = positions.length / 3;
    const gridIdx = Math.round(gy) * res + Math.round(gx);
    const d = dist[gridIdx] || 0;

    let u = gx / (res - 1);
    let v = 1 - gy / (res - 1);

    if (d < 2.0 && gridIdx >= 0 && gridIdx < res * res) {
      const nudge = ((2.0 - d) / 2.0) * (1.2 / (res - 1));
      u += gradX[gridIdx] * nudge;
      v -= gradY[gridIdx] * nudge;
    }

    positions.push(
      ((gx / (res - 1)) - 0.5) * 3,
      (0.5 - (gy / (res - 1))) * 3,
      z
    );
    uvs.push(u, v);
    return idx;
  };

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i]) {
        const posX = isBoundary[i] ? smoothX[i] : x;
        const posY = isBoundary[i] ? smoothY[i] : y;

        if (isBoundary[i]) {
          const vIdx = addVert(posX, posY, 0.0);
          frontMap[i] = vIdx;
          backMap[i] = vIdx;
        } else {
          const [zFront, zBack] = defaultZProfile(x, y, data, 0.0, depthScale);
          frontMap[i] = addVert(posX, posY, zFront);
          backMap[i] = addVert(posX, posY, zBack);
        }
      }
    }
  }

  triangulateCells(
    res,
    inside,
    (a, b, c) => indices.push(frontMap[a], frontMap[b], frontMap[c]),
    (a, b, c) => indices.push(backMap[a], backMap[b], backMap[c]),
    null
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.addGroup(0, indices.length, 0);
  geo.computeVertexNormals();

  // Smooth outward equator normals
  const normals = geo.attributes.normal.array;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i] && isBoundary[i]) {
        const vIdx = frontMap[i];
        const n3 = vIdx * 3;
        const nx = -gradX[i];
        const ny = gradY[i];
        const len = Math.hypot(nx, ny) || 1;
        normals[n3] = nx / len;
        normals[n3 + 1] = ny / len;
        normals[n3 + 2] = 0.0;
      }
    }
  }
  geo.attributes.normal.needsUpdate = true;

  return geo;
}

/**
 * Technique 5: Molded Edge Band.
 * Keeps a defined side wall, but samples the exact emoji rim color for each side vertex
 * using per-vertex colors and dilated textures, giving a crisp molded side band.
 */
export function buildMoldedBandMesh(data, options = {}) {
  const depthScale = typeof options === 'number' ? options : (options?.depthScale ?? 0.32);
  const rimDepth = Math.min(0.04, depthScale * 0.2);
  const { res, inside, colorData, dist, gradX, gradY } = data;
  const positions = [];
  const uvs = [];
  const colors = [];
  const frontIndices = [];
  const sideIndices = [];

  const frontMap = new Int32Array(res * res).fill(-1);
  const backMap = new Int32Array(res * res).fill(-1);

  const addVert = (gx, gy, z) => {
    const idx = positions.length / 3;
    const gridIdx = gy * res + gx;
    const d = dist[gridIdx];

    let u = gx / (res - 1);
    let v = 1 - gy / (res - 1);

    if (d < 2.0) {
      const nudge = ((2.0 - d) / 2.0) * (1.2 / (res - 1));
      u += gradX[gridIdx] * nudge;
      v -= gradY[gridIdx] * nudge;
    }

    positions.push(
      ((gx / (res - 1)) - 0.5) * 3,
      (0.5 - (gy / (res - 1))) * 3,
      z
    );
    uvs.push(u, v);

    const cIdx = gridIdx * 4;
    colors.push(
      (colorData[cIdx] || 255) / 255,
      (colorData[cIdx + 1] || 255) / 255,
      (colorData[cIdx + 2] || 255) / 255
    );

    return idx;
  };

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i]) {
        const [zFront, zBack] = defaultZProfile(x, y, data, rimDepth, depthScale);
        frontMap[i] = addVert(x, y, zFront);
        backMap[i] = addVert(x, y, zBack);
      }
    }
  }

  triangulateCells(
    res,
    inside,
    (a, b, c) => frontIndices.push(frontMap[a], frontMap[b], frontMap[c]),
    (a, b, c) => frontIndices.push(backMap[a], backMap[b], backMap[c]),
    (a, b) => {
      sideIndices.push(
        frontMap[a], backMap[a], frontMap[b],
        frontMap[b], backMap[a], backMap[b]
      );
    }
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex([...frontIndices, ...sideIndices]);
  geo.addGroup(0, frontIndices.length, 0);
  geo.addGroup(frontIndices.length, sideIndices.length, 1);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Technique 3: Seamless Welded Rim.
 */
export function buildSeamlessWeldedMesh(data, options = {}) {
  const depthScale = typeof options === 'number' ? options : (options?.depthScale ?? 0.32);
  const { res, inside, gradX, gradY } = data;
  const positions = [];
  const uvs = [];
  const indices = [];

  const frontMap = new Int32Array(res * res).fill(-1);
  const backMap = new Int32Array(res * res).fill(-1);
  const isBoundary = new Uint8Array(res * res);

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const idx = y * res + x;
      if (!inside[idx]) continue;
      const onEdge = (
        x === 0 || x === res - 1 || y === 0 || y === res - 1 ||
        !inside[idx - 1] || !inside[idx + 1] || !inside[idx - res] || !inside[idx + res]
      );
      if (onEdge) isBoundary[idx] = 1;
    }
  }

  const addVert = (gx, gy, z) => {
    const idx = positions.length / 3;
    positions.push(
      ((gx / (res - 1)) - 0.5) * 3,
      (0.5 - (gy / (res - 1))) * 3,
      z
    );
    uvs.push(gx / (res - 1), 1 - gy / (res - 1));
    return idx;
  };

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i]) {
        if (isBoundary[i]) {
          const vIdx = addVert(x, y, 0.0);
          frontMap[i] = vIdx;
          backMap[i] = vIdx;
        } else {
          const [zFront, zBack] = defaultZProfile(x, y, data, 0.0, depthScale);
          frontMap[i] = addVert(x, y, zFront);
          backMap[i] = addVert(x, y, zBack);
        }
      }
    }
  }

  triangulateCells(
    res,
    inside,
    (a, b, c) => indices.push(frontMap[a], frontMap[b], frontMap[c]),
    (a, b, c) => indices.push(backMap[a], backMap[b], backMap[c]),
    null
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.addGroup(0, indices.length, 0);
  geo.computeVertexNormals();

  const normals = geo.attributes.normal.array;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i] && isBoundary[i]) {
        const vIdx = frontMap[i];
        const n3 = vIdx * 3;
        const nx = -gradX[i];
        const ny = gradY[i];
        const len = Math.hypot(nx, ny) || 1;
        normals[n3] = nx / len;
        normals[n3 + 1] = ny / len;
        normals[n3 + 2] = 0.0;
      }
    }
  }
  geo.attributes.normal.needsUpdate = true;

  return geo;
}

/**
 * Technique 1 & 2: Original and UV Inset Meshes (for comparison/fallback).
 */
export function buildOriginalMesh(data, options = {}) {
  const depthScale = typeof options === 'number' ? options : (options?.depthScale ?? 0.32);
  const { res, inside } = data;
  const positions = [];
  const uvs = [];
  const frontIndices = [];
  const sideIndices = [];

  const frontMap = new Int32Array(res * res).fill(-1);
  const backMap = new Int32Array(res * res).fill(-1);

  const addVert = (gx, gy, z) => {
    const idx = positions.length / 3;
    positions.push(
      ((gx / (res - 1)) - 0.5) * 3,
      (0.5 - (gy / (res - 1))) * 3,
      z
    );
    uvs.push(gx / (res - 1), 1 - gy / (res - 1));
    return idx;
  };

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i]) {
        const [zFront, zBack] = defaultZProfile(x, y, data, 0.001, depthScale);
        frontMap[i] = addVert(x, y, zFront);
        backMap[i] = addVert(x, y, zBack);
      }
    }
  }

  for (let y = 0; y < res - 1; y++) {
    for (let x = 0; x < res - 1; x++) {
      const i00 = y * res + x;
      const i10 = i00 + 1;
      const i01 = i00 + res;
      const i11 = i01 + 1;

      if (inside[i00] && inside[i10] && inside[i01] && inside[i11]) {
        frontIndices.push(
          frontMap[i00], frontMap[i01], frontMap[i10],
          frontMap[i10], frontMap[i01], frontMap[i11]
        );
        frontIndices.push(
          backMap[i00], backMap[i10], backMap[i01],
          backMap[i10], backMap[i11], backMap[i01]
        );
      }

      const edges = [
        [i00, i10, y === 0 || !inside[i00 - res] || !inside[i10 - res]],
        [i10, i11, x === res - 2 || !inside[i10 + 1] || !inside[i11 + 1]],
        [i11, i01, y === res - 2 || !inside[i11 + res] || !inside[i01 + res]],
        [i01, i00, x === 0 || !inside[i01 - 1] || !inside[i00 - 1]],
      ];

      for (const [a, b, isBoundary] of edges) {
        if (inside[a] && inside[b] && isBoundary) {
          sideIndices.push(
            frontMap[a], backMap[a], frontMap[b],
            frontMap[b], backMap[a], backMap[b]
          );
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex([...frontIndices, ...sideIndices]);
  geo.addGroup(0, frontIndices.length, 0);
  geo.addGroup(frontIndices.length, sideIndices.length, 1);
  geo.computeVertexNormals();
  return geo;
}

export function buildUVInsetMesh(data, insetAmount = 1.2, options = {}) {
  const depthScale = typeof options === 'number' ? options : (options?.depthScale ?? 0.32);
  const { res, inside, dist, gradX, gradY } = data;
  const positions = [];
  const uvs = [];
  const frontIndices = [];
  const sideIndices = [];

  const frontMap = new Int32Array(res * res).fill(-1);
  const backMap = new Int32Array(res * res).fill(-1);

  const addVert = (gx, gy, z) => {
    const idx = positions.length / 3;
    const gridIdx = gy * res + gx;
    const d = dist[gridIdx];

    let u = gx / (res - 1);
    let v = 1 - gy / (res - 1);

    if (d < 2.0) {
      const nudge = ((2.0 - d) / 2.0) * (insetAmount / (res - 1));
      u += gradX[gridIdx] * nudge;
      v -= gradY[gridIdx] * nudge;
    }

    positions.push(
      ((gx / (res - 1)) - 0.5) * 3,
      (0.5 - (gy / (res - 1))) * 3,
      z
    );
    uvs.push(u, v);
    return idx;
  };

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      if (inside[i]) {
        const [zFront, zBack] = defaultZProfile(x, y, data, 0.001, depthScale);
        frontMap[i] = addVert(x, y, zFront);
        backMap[i] = addVert(x, y, zBack);
      }
    }
  }

  triangulateCells(
    res,
    inside,
    (a, b, c) => frontIndices.push(frontMap[a], frontMap[b], frontMap[c]),
    (a, b, c) => frontIndices.push(backMap[a], backMap[b], backMap[c]),
    (a, b) => {
      sideIndices.push(
        frontMap[a], backMap[a], frontMap[b],
        frontMap[b], backMap[a], backMap[b]
      );
    }
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex([...frontIndices, ...sideIndices]);
  geo.addGroup(0, frontIndices.length, 0);
  geo.addGroup(frontIndices.length, sideIndices.length, 1);
  geo.computeVertexNormals();
  return geo;
}
