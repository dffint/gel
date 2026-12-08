/**
 * Dilates RGB colors into transparent or white margin pixels so bilinear sampling
 * near boundaries never bleeds into background colors.
 */
export function dilateTextureRGB(ctx, width, height, iterations = 8) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const alphaMask = new Uint8Array(width * height);

  // Identify pixels that have solid color (alpha > 40)
  for (let i = 0; i < width * height; i++) {
    alphaMask[i] = data[i * 4 + 3] > 40 ? 1 : 0;
  }

  let currentMask = new Uint8Array(alphaMask);
  let nextMask = new Uint8Array(alphaMask);

  // Iteratively expand boundary RGB into transparent/padding neighbors
  for (let iter = 0; iter < iterations; iter++) {
    let changed = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (currentMask[idx] === 1) continue;

        // Check 4-connected neighbors
        const neighbors = [idx - 1, idx + 1, idx - width, idx + width];
        let r = 0, g = 0, b = 0, count = 0;

        for (const n of neighbors) {
          if (currentMask[n] === 1) {
            const n4 = n * 4;
            r += data[n4];
            g += data[n4 + 1];
            b += data[n4 + 2];
            count++;
          }
        }

        if (count > 0) {
          const i4 = idx * 4;
          data[i4] = (r / count) | 0;
          data[i4 + 1] = (g / count) | 0;
          data[i4 + 2] = (b / count) | 0;
          data[i4 + 3] = 255; // Keep dilated area fully visible for texture clamping
          nextMask[idx] = 1;
          changed++;
        }
      }
    }
    currentMask.set(nextMask);
    if (changed === 0) break;
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Computes 2D Euclidean Distance Field from an inside/outside binary mask.
 */
export function computeDistanceField(inside, res) {
  const dist = new Float32Array(res * res);
  const INF = 1e6;
  for (let i = 0; i < res * res; i++) {
    dist[i] = inside[i] ? INF : 0;
  }

  // Forward pass
  for (let y = 1; y < res - 1; y++) {
    for (let x = 1; x < res - 1; x++) {
      const idx = y * res + x;
      if (inside[idx]) {
        dist[idx] = Math.min(
          dist[idx],
          dist[idx - 1] + 1,
          dist[idx - res] + 1,
          dist[idx - res - 1] + 1.414,
          dist[idx - res + 1] + 1.414
        );
      }
    }
  }

  // Backward pass
  let maxDist = 1;
  for (let y = res - 2; y >= 1; y--) {
    for (let x = res - 2; x >= 1; x--) {
      const idx = y * res + x;
      if (inside[idx]) {
        dist[idx] = Math.min(
          dist[idx],
          dist[idx + 1] + 1,
          dist[idx + res] + 1,
          dist[idx + res + 1] + 1.414,
          dist[idx + res - 1] + 1.414
        );
        if (dist[idx] > maxDist) maxDist = dist[idx];
      }
    }
  }

  // Precompute normalized distance gradient vectors for smooth contour normals
  const gradX = new Float32Array(res * res);
  const gradY = new Float32Array(res * res);
  for (let y = 1; y < res - 1; y++) {
    for (let x = 1; x < res - 1; x++) {
      const idx = y * res + x;
      if (inside[idx]) {
        const dx = dist[idx + 1] - dist[idx - 1];
        const dy = dist[idx + res] - dist[idx - res];
        const len = Math.hypot(dx, dy) || 1;
        gradX[idx] = dx / len;
        gradY[idx] = dy / len;
      }
    }
  }

  return { dist, maxDist, gradX, gradY };
}
