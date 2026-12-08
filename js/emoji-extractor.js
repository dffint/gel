import * as THREE from 'three';
import { getCanvasBackend } from './core/canvas-backend.js';
import { emojiToHex, resolveSvgSource, loadSvgImage, loadSidecar } from './core/source-resolver.js';
import { dilateTextureRGB, computeDistanceField } from './core/distance-field.js';
import { calculateAutoscaleDepth } from './core/depth-calc.js';

export {
  getCanvasBackend,
  emojiToHex,
  resolveSvgSource,
  loadSvgImage,
  loadSidecar,
  dilateTextureRGB,
  computeDistanceField,
  calculateAutoscaleDepth
};

/**
 * Extracts and prepares emoji textures, silhouette masks, and distance fields.
 * Supports: Twemoji hex ('1f419'), Unicode emoji ('🐙'), local files ('inky.svg'),
 * web URLs ('https://...'), and raw inline SVGs.
 */
export async function extractEmojiData(input, res = 120, options = {}) {
  if (typeof res === 'object' && res !== null) {
    options = res;
    res = options.res ?? options.resolution ?? 120;
  }

  let sidecarData = null;
  if (options.sidecar) {
    sidecarData = await loadSidecar(options.sidecar);
  }

  const dilate = options.dilate ?? sidecarData?.extrusion?.dilate ?? true;
  const blurRadius = options.blurRadius ?? 0.4;
  const alphaThreshold = options.alphaThreshold ?? 110;
  const minClusterSize = options.minClusterSize ?? 8;
  const keepAllParts = options.keepAllParts ?? true;

  if (sidecarData?.extrusion?.resolution && res === 120 && options.res === undefined && options.resolution === undefined) {
    res = sidecarData.extrusion.resolution;
  }

  const source = resolveSvgSource(input);
  const backend = await getCanvasBackend();
  const img = await loadSvgImage(source, backend);

  const texSize = options.texSize ?? 512;
  const padding = options.padding ?? 52;

  // 1. High-resolution color texture canvas
  const faceCanvas = backend.createCanvas(texSize, texSize);
  const fCtx = faceCanvas.getContext('2d', { willReadFrequently: true });

  if (!dilate) {
    fCtx.fillStyle = '#ffffff';
    fCtx.fillRect(0, 0, texSize, texSize);
    fCtx.drawImage(img, padding, padding, texSize - padding * 2, texSize - padding * 2);
  } else {
    fCtx.clearRect(0, 0, texSize, texSize);
    fCtx.drawImage(img, padding, padding, texSize - padding * 2, texSize - padding * 2);
    dilateTextureRGB(fCtx, texSize, texSize, 24);
  }

  const texture = new THREE.CanvasTexture(faceCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;

  // 2. Low-res silhouette mask and luminance map
  const maskCanvas = backend.createCanvas(res, res);
  const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  const padSmall = (padding / texSize) * res;

  mCtx.clearRect(0, 0, res, res);
  mCtx.drawImage(img, padSmall, padSmall, res - padSmall * 2, res - padSmall * 2);
  dilateTextureRGB(mCtx, res, res, 12);
  const colorData = mCtx.getImageData(0, 0, res, res).data;
  const luma = new Float32Array(res * res);
  for (let i = 0; i < res * res; i++) {
    const r = colorData[i * 4] / 255;
    const g = colorData[i * 4 + 1] / 255;
    const b = colorData[i * 4 + 2] / 255;
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  // Silhouette mask
  mCtx.clearRect(0, 0, res, res);
  if (blurRadius > 0) {
    mCtx.filter = `blur(${blurRadius}px)`;
  } else {
    mCtx.filter = 'none';
  }
  mCtx.drawImage(img, padSmall, padSmall, res - padSmall * 2, res - padSmall * 2);
  const maskData = mCtx.getImageData(0, 0, res, res).data;

  const rawInside = new Uint8Array(res * res);
  for (let i = 0; i < res * res; i++) {
    rawInside[i] = maskData[i * 4 + 3] > alphaThreshold ? 1 : 0;
  }

  // Connected components
  const inside = new Uint8Array(res * res);
  const visited = new Uint8Array(res * res);
  const clusters = [];

  for (let i = 0; i < res * res; i++) {
    if (rawInside[i] && !visited[i]) {
      const cluster = [];
      const queue = [i];
      visited[i] = 1;
      while (queue.length) {
        const curr = queue.pop();
        cluster.push(curr);
        const cx = curr % res;
        const cy = (curr / res) | 0;
        if (cx > 0 && rawInside[curr - 1] && !visited[curr - 1]) { visited[curr - 1] = 1; queue.push(curr - 1); }
        if (cx < res - 1 && rawInside[curr + 1] && !visited[curr + 1]) { visited[curr + 1] = 1; queue.push(curr + 1); }
        if (cy > 0 && rawInside[curr - res] && !visited[curr - res]) { visited[curr - res] = 1; queue.push(curr - res); }
        if (cy < res - 1 && rawInside[curr + res] && !visited[curr + res]) { visited[curr + res] = 1; queue.push(curr + res); }
      }
      clusters.push(cluster);
    }
  }

  clusters.sort((a, b) => b.length - a.length);

  if (keepAllParts) {
    for (const cluster of clusters) {
      if (cluster.length >= minClusterSize) {
        for (const idx of cluster) inside[idx] = 1;
      }
    }
  } else if (clusters.length > 0) {
    for (const idx of clusters[0]) inside[idx] = 1;
  }

  const { dist, maxDist, gradX, gradY } = computeDistanceField(inside, res);

  // Bounds & area stats
  let minX = res, maxX = 0, minY = res, maxY = 0;
  let insideCount = 0;
  let distSum = 0;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const idx = y * res + x;
      if (inside[idx]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        insideCount++;
        distSum += dist[idx];
      }
    }
  }

  const spanX = maxX >= minX ? (maxX - minX + 1) : res;
  const spanY = maxY >= minY ? (maxY - minY + 1) : res;
  const fillRatio = insideCount > 0 ? insideCount / (spanX * spanY) : 0.5;
  const meanDist = insideCount > 0 ? distSum / insideCount : 1;

  return {
    res,
    inside,
    dist,
    maxDist,
    gradX,
    gradY,
    luma,
    texture,
    faceCanvas,
    img,
    colorData,
    padding,
    texSize,
    bounds: { minX, maxX, minY, maxY, spanX, spanY },
    spanX,
    spanY,
    fillRatio,
    meanDist,
    insideCount,
    source,
    sidecar: sidecarData
  };
}
