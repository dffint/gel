import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  extractEmojiData,
  calculateAutoscaleDepth,
  resolveSvgSource,
  loadSidecar
} from './emoji-extractor.js';
import {
  buildOriginalMesh,
  buildUVInsetMesh,
  buildSeamlessWeldedMesh,
  buildSmoothVinylMesh,
  buildMoldedBandMesh
} from './mesh-builder.js';
import { createVinylMaterials } from './vinyl-material.js';

let isHeadlessSetup = false;

/**
 * Ensures global polyfills exist for Three.js GLTFExporter when running
 * in headless Bun or Node.js environments. Safe no-op in the browser.
 */
export async function setupHeadlessEnvironment() {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    return;
  }
  if (isHeadlessSetup) return;

  const { createCanvas, Image, ImageData } = await import('@napi-rs/canvas');
  const dummyCanvas = createCanvas(1, 1);

  // Critical fix for Three.js GLTFExporter in headless environment:
  // Three.js checks `if (image.data !== undefined)` to differentiate THREE.DataTexture from HTMLCanvasElement.
  // @napi-rs/canvas defines a `data` method on Canvas.prototype. This causes GLTFExporter to treat
  // the canvas as a DataTexture pixel array, reading undefined for each pixel index and exporting
  // a transparent/zeroed image, which renders as solid black in 3D viewers.
  // Deleting `data` from Canvas.prototype allows GLTFExporter to take the HTMLCanvasElement branch
  // and correctly draw the SVG texture onto the export canvas.
  delete dummyCanvas.constructor.prototype.data;

  globalThis.HTMLCanvasElement = dummyCanvas.constructor;
  globalThis.HTMLImageElement = Image;
  globalThis.ImageData = ImageData;

  if (!globalThis.document) {
    globalThis.document = {
      createElement: (tag) => {
        if (tag === 'canvas') return createCanvas(1, 1);
        return {};
      }
    };
  } else if (!globalThis.document.createElement) {
    globalThis.document.createElement = (tag) => {
      if (tag === 'canvas') return createCanvas(1, 1);
      return {};
    };
  }

  if (!globalThis.FileReader) {
    class HeadlessFileReader {
      readAsArrayBuffer(blob) {
        if (blob && typeof blob.arrayBuffer === 'function') {
          blob.arrayBuffer().then((buf) => {
            this.result = buf;
            if (this.onloadend) this.onloadend();
          }).catch((err) => {
            if (this.onerror) this.onerror(err);
          });
        } else if (Buffer.isBuffer(blob)) {
          this.result = blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength);
          if (this.onloadend) this.onloadend();
        }
      }
    }
    globalThis.FileReader = HeadlessFileReader;
  }

  isHeadlessSetup = true;
}

/**
 * Builds BufferGeometry for the requested extrusion technique.
 */
export function buildToyGeometry(data, options = {}) {
  const technique = options.technique || 'smooth-vinyl';
  const depthScale = options.depthScale ?? 0.32;

  switch (technique) {
    case 'original':
      return buildOriginalMesh(data, { depthScale });
    case 'uv-inset':
      return buildUVInsetMesh(data, options.insetAmount ?? 1.2, { depthScale });
    case 'seamless-welded':
      return buildSeamlessWeldedMesh(data, { depthScale });
    case 'molded-band':
      return buildMoldedBandMesh(data, { depthScale });
    case 'smooth-vinyl':
    default:
      return buildSmoothVinylMesh(data, { depthScale });
  }
}

/**
 * Creates vinyl materials with optional sidecar / PBR overrides.
 */
export function buildToyMaterials(data, options = {}) {
  const technique = options.technique || 'smooth-vinyl';
  const style = technique === 'molded-band' ? 'molded-band' : (options.style || 'classic');
  const wireframe = options.wireframe ?? false;

  const materials = createVinylMaterials(data.texture, style, { wireframe });

  // Apply material overrides (e.g. from sidecar.material)
  const matOverrides = options.material || {};
  for (const mat of materials) {
    if (matOverrides.roughness !== undefined) mat.roughness = matOverrides.roughness;
    if (matOverrides.metalness !== undefined) mat.metalness = matOverrides.metalness;
    if (matOverrides.clearcoat !== undefined) mat.clearcoat = matOverrides.clearcoat;
    if (matOverrides.clearcoatRoughness !== undefined) mat.clearcoatRoughness = matOverrides.clearcoatRoughness;
  }

  return materials;
}

/**
 * Assembles a complete Three.js Mesh with geometry and material assignment.
 */
export function buildToyMesh(data, options = {}) {
  const technique = options.technique || 'smooth-vinyl';
  const geo = buildToyGeometry(data, options);
  const materials = buildToyMaterials(data, options);

  const meshMat = (technique === 'seamless-welded' || technique === 'smooth-vinyl')
    ? materials[0]
    : materials;

  const mesh = new THREE.Mesh(geo, meshMat);
  mesh.name = options.name || data.source?.name || 'toy_mesh';
  mesh.userData = {
    technique,
    depthScale: options.depthScale,
    source: data.source,
    sidecar: data.sidecar
  };

  return { mesh, geometry: geo, materials };
}

/**
 * Higher-level pipeline: extracts data, resolves sidecar, and builds Mesh.
 */
export async function generateToyMesh(input, options = {}) {
  await setupHeadlessEnvironment();

  // If input is a local file path and no sidecar was specified, check for <name>.sidecar.json
  let sidecarOption = options.sidecar;
  if (!sidecarOption && typeof input === 'string') {
    const trimmed = input.trim();
    const candidateSidecar = trimmed.replace(/\.svg$/, '') + '.sidecar.json';
    try {
      if (typeof window === 'undefined') {
        const { existsSync } = await import('fs');
        if (existsSync(candidateSidecar)) {
          sidecarOption = candidateSidecar;
        }
      }
    } catch (_) {}
  }

  const mergedExtractionOptions = {
    ...options,
    sidecar: sidecarOption
  };

  const data = await extractEmojiData(input, options.resolution ?? options.res ?? 120, mergedExtractionOptions);

  const sidecar = data.sidecar;
  const technique = options.technique ?? options.t ?? sidecar?.extrusion?.technique ?? 'smooth-vinyl';

  let depthScale = options.depthScale ?? options.depth ?? options.d ?? sidecar?.extrusion?.depthScale;
  if (depthScale === undefined || depthScale === 'auto' || options.autoscale) {
    depthScale = calculateAutoscaleDepth(data);
  } else {
    depthScale = Number(depthScale);
  }

  const style = options.style ?? options.m ?? sidecar?.material?.style ?? 'classic';
  const matOverrides = {
    ...(sidecar?.material || {}),
    ...(options.material || {})
  };

  const buildOpts = {
    technique,
    depthScale,
    style,
    material: matOverrides,
    wireframe: options.wireframe ?? false,
    name: options.name || sidecar?.name || data.source?.name
  };

  const { mesh, geometry, materials } = buildToyMesh(data, buildOpts);

  return {
    mesh,
    geometry,
    materials,
    data,
    options: buildOpts
  };
}

/**
 * Serializes a Three.js Mesh or Object3D into a binary GLB Uint8Array buffer.
 */
export async function exportToyGLB(meshOrObject, exportOptions = {}) {
  await setupHeadlessEnvironment();

  const target = meshOrObject.mesh || meshOrObject;
  if (!target || !(target instanceof THREE.Object3D)) {
    throw new Error('exportToyGLB requires a THREE.Mesh or THREE.Object3D instance');
  }

  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      target,
      (gltf) => {
        // gltf is an ArrayBuffer
        resolve(new Uint8Array(gltf));
      },
      (err) => reject(err),
      { binary: true, ...exportOptions }
    );
  });
}

/**
 * Complete all-in-one generator: from SVG/emoji to binary GLB buffer.
 */
export async function generateToyGLB(input, options = {}) {
  const result = await generateToyMesh(input, options);
  const glbBuffer = await exportToyGLB(result.mesh, options);
  return {
    buffer: glbBuffer,
    mesh: result.mesh,
    geometry: result.geometry,
    materials: result.materials,
    data: result.data,
    options: result.options
  };
}
