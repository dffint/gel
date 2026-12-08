import * as THREE from 'three';

/**
 * Common Z-profile function for Rayman/Puffy vinyl NPC.
 */
export function defaultZProfile(x, y, data, rimDepth = 0.0, depthScale = 0.32) {
  const idx = y * data.res + x;
  const d = data.dist[idx];
  if (d <= 1.1) return [rimDepth, -rimDepth];
  const norm = Math.min((d - 1.1) / (data.maxDist * 0.85), 1);
  const dome = Math.sqrt(1 - Math.pow(1 - norm, 2));
  const halfDepth = Math.max(rimDepth, dome * depthScale);
  return [halfDepth, -halfDepth];
}

/**
 * Triangulates grid cells so that boundary diagonal steps (3-corner cells)
 * are properly closed, eliminating all missing holes and black diamond sawteeth.
 */
export function triangulateCells(res, inside, onFrontTri, onBackTri, onSideQuad = null) {
  for (let y = 0; y < res - 1; y++) {
    for (let x = 0; x < res - 1; x++) {
      const i00 = y * res + x;
      const i10 = i00 + 1;
      const i01 = i00 + res;
      const i11 = i01 + 1;

      const c0 = inside[i00] ? 1 : 0;
      const c1 = inside[i10] ? 2 : 0;
      const c2 = inside[i11] ? 4 : 0;
      const c3 = inside[i01] ? 8 : 0;
      const mask = c0 | c1 | c2 | c3;

      if (mask === 15) {
        onFrontTri(i00, i01, i10);
        onFrontTri(i10, i01, i11);
        onBackTri(i00, i10, i01);
        onBackTri(i10, i11, i01);

        if (onSideQuad) {
          if (y === 0 || !inside[i00 - res] || !inside[i10 - res]) onSideQuad(i00, i10);
          if (x === res - 2 || !inside[i10 + 1] || !inside[i11 + 1]) onSideQuad(i10, i11);
          if (y === res - 2 || !inside[i11 + res] || !inside[i01 + res]) onSideQuad(i11, i01);
          if (x === 0 || !inside[i01 - 1] || !inside[i00 - 1]) onSideQuad(i01, i00);
        }
      } else if (mask === 11) {
        onFrontTri(i00, i01, i10);
        onBackTri(i00, i10, i01);
        if (onSideQuad) {
          if (y === 0 || !inside[i00 - res] || !inside[i10 - res]) onSideQuad(i00, i10);
          if (x === 0 || !inside[i01 - 1] || !inside[i00 - 1]) onSideQuad(i01, i00);
          onSideQuad(i10, i01);
        }
      } else if (mask === 14) {
        onFrontTri(i10, i01, i11);
        onBackTri(i10, i11, i01);
        if (onSideQuad) {
          if (x === res - 2 || !inside[i10 + 1] || !inside[i11 + 1]) onSideQuad(i10, i11);
          if (y === res - 2 || !inside[i11 + res] || !inside[i01 + res]) onSideQuad(i11, i01);
          onSideQuad(i01, i10);
        }
      } else if (mask === 7) {
        onFrontTri(i00, i11, i10);
        onBackTri(i00, i10, i11);
        if (onSideQuad) {
          if (y === 0 || !inside[i00 - res] || !inside[i10 - res]) onSideQuad(i00, i10);
          if (x === res - 2 || !inside[i10 + 1] || !inside[i11 + 1]) onSideQuad(i10, i11);
          onSideQuad(i11, i00);
        }
      } else if (mask === 13) {
        onFrontTri(i00, i01, i11);
        onBackTri(i00, i11, i01);
        if (onSideQuad) {
          if (x === 0 || !inside[i01 - 1] || !inside[i00 - 1]) onSideQuad(i01, i00);
          if (y === res - 2 || !inside[i11 + res] || !inside[i01 + res]) onSideQuad(i11, i01);
          onSideQuad(i00, i11);
        }
      }
    }
  }
}

/**
 * Computes 3-pass Laplacian tangential contour relaxation for boundary vertices.
 */
export function relaxContourBoundaries(res, inside, isBoundary) {
  const smoothX = new Float32Array(res * res);
  const smoothY = new Float32Array(res * res);
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const i = y * res + x;
      smoothX[i] = x;
      smoothY[i] = y;
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 1; y < res - 1; y++) {
      for (let x = 1; x < res - 1; x++) {
        const i = y * res + x;
        if (!isBoundary[i]) continue;

        let avgX = 0, avgY = 0, count = 0;
        const neighbors = [i - 1, i + 1, i - res, i + res, i - res - 1, i - res + 1, i + res - 1, i + res + 1];
        for (const n of neighbors) {
          if (isBoundary[n]) {
            avgX += smoothX[n];
            avgY += smoothY[n];
            count++;
          }
        }
        if (count >= 2) {
          smoothX[i] = smoothX[i] * 0.45 + (avgX / count) * 0.55;
          smoothY[i] = smoothY[i] * 0.45 + (avgY / count) * 0.55;
        }
      }
    }
  }

  return { smoothX, smoothY };
}
