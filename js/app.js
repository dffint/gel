import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { extractEmojiData, calculateAutoscaleDepth } from './emoji-extractor.js';
import {
  buildOriginalMesh,
  buildUVInsetMesh,
  buildSeamlessWeldedMesh,
  buildSmoothVinylMesh,
  buildMoldedBandMesh
} from './mesh-builder.js';
import { createVinylMaterials } from './vinyl-material.js';

// --- Scene Setup ---
const canvas = document.getElementById('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x18181f);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 5.5);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.05;

// Studio Lighting for Vinyl Toys
scene.add(new THREE.AmbientLight(0xffffff, 0.9));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
keyLight.position.set(3, 5, 6);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffeedd, 0.8);
fillLight.position.set(-3, 2, 4);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x88bbff, 1.4);
rimLight.position.set(-4, -3, -5);
scene.add(rimLight);

const rearLight = new THREE.DirectionalLight(0xffffff, 1.0);
rearLight.position.set(2, 4, -6);
scene.add(rearLight);

// --- Application State ---
let currentObject = null;
let currentEmoji = '1f419'; // Default to Inky (octopus)
let currentTechnique = 'smooth-vinyl';
let currentMaterialStyle = 'classic';
let isWireframe = false;
let isAnimating = true;
let isAutoRotating = false;
let currentDepthScale = 0.28;
let isAutoscale = true;

// Cached data
const emojiCache = {};

// Technique Descriptions
const TECHNIQUE_INFO = {
  'original': {
    title: '1. Original (demo.html baseline)',
    badge: 'White Seam Bug',
    badgeClass: 'badge-bug',
    desc: 'White canvas padding bleeds into boundary pixels under planar UV projection, producing white profile bands and jagged grid sawteeth.'
  },
  'uv-inset': {
    title: '2. Dilated Texture + UV Inset',
    badge: 'Quick Color Fix',
    badgeClass: 'badge-fix',
    desc: 'Dilates perimeter RGB outward into transparent padding and clamps UVs inward along distance gradient. White seam is completely eliminated.'
  },
  'seamless-welded': {
    title: '3. Seamless Welded Rim',
    badge: 'Rotomolded Shell',
    badgeClass: 'badge-fix',
    desc: 'Front and back surfaces meet at Z=0. Side quads are removed. Normals are averaged radially outward, forming a ballooned inflatable vinyl shell.'
  },
  'smooth-vinyl': {
    title: '4. Smooth Vinyl (Contour-Relaxed)',
    badge: 'Recommended Designer Toy',
    badgeClass: 'badge-recommended',
    desc: 'Boundary vertices are relaxed along the continuous distance-field contour, eliminating jagged grid staircases into smooth, injection-molded curves.'
  },
  'molded-band': {
    title: '5. Molded Edge Band',
    badge: 'Beveled Profile',
    badgeClass: 'badge-fix',
    desc: 'Preserves a clean 3D thickness with dedicated per-vertex rim colors sampled from the emoji edge, creating a solid figurine edge band.'
  }
};

async function getOrExtractData(code, dilate) {
  const key = `${code}_${dilate ? 'dilated' : 'raw'}`;
  if (!emojiCache[key]) {
    emojiCache[key] = await extractEmojiData(code, 120, { dilate });
  }
  return emojiCache[key];
}

async function rebuildMesh() {
  const isOriginal = currentTechnique === 'original';
  const data = await getOrExtractData(currentEmoji, !isOriginal);

  if (isAutoscale) {
    currentDepthScale = calculateAutoscaleDepth(data);
  }

  const sliderEl = document.getElementById('slider-depth');
  const depthValEl = document.getElementById('depth-val');
  if (sliderEl) sliderEl.value = currentDepthScale;
  if (depthValEl) depthValEl.textContent = currentDepthScale.toFixed(2);

  if (currentObject) {
    scene.remove(currentObject);
    if (currentObject.geometry) currentObject.geometry.dispose();
  }

  let geo;
  switch (currentTechnique) {
    case 'original':
      geo = buildOriginalMesh(data, { depthScale: currentDepthScale });
      break;
    case 'uv-inset':
      geo = buildUVInsetMesh(data, 1.2, { depthScale: currentDepthScale });
      break;
    case 'seamless-welded':
      geo = buildSeamlessWeldedMesh(data, { depthScale: currentDepthScale });
      break;
    case 'smooth-vinyl':
      geo = buildSmoothVinylMesh(data, { depthScale: currentDepthScale });
      break;
    case 'molded-band':
      geo = buildMoldedBandMesh(data, { depthScale: currentDepthScale });
      break;
    default:
      geo = buildSmoothVinylMesh(data, { depthScale: currentDepthScale });
  }

  const matStyle = currentTechnique === 'molded-band' ? 'molded-band' : currentMaterialStyle;
  const materials = createVinylMaterials(data.texture, matStyle, { wireframe: isWireframe });
  const meshMat = (currentTechnique === 'seamless-welded' || currentTechnique === 'smooth-vinyl') ? materials[0] : materials;

  currentObject = new THREE.Mesh(geo, meshMat);

  // Store base positions for deformation animation
  const pos = geo.attributes.position;
  const basePositions = new Float32Array(pos.array);

  // Animation state (Rayman bounce/waddle)
  let jumpY = 0;
  let jumpVel = 0;
  let squash = 0;
  let squashVel = 0;
  let lastTime = null;

  currentObject.userData.triggerBounce = () => {
    jumpVel = 5.2;
    squashVel = -7.5;
  };

  currentObject.userData.update = (t) => {
    if (!isAnimating) {
      // Reset to rest pose
      pos.array.set(basePositions);
      pos.needsUpdate = true;
      return;
    }

    const dt = lastTime === null ? 0.016 : Math.min(t - lastTime, 0.05);
    lastTime = t;

    if (jumpY > 0 || jumpVel > 0) {
      jumpY += jumpVel * dt;
      jumpVel -= 15.0 * dt;
      squash += (jumpVel * 0.08 - squash) * 10 * dt;
      if (jumpY <= 0) {
        jumpY = 0;
        jumpVel = 0;
        squash = -0.32;
        squashVel = 3.5;
      }
    } else {
      const stiffness = 140;
      const damping = 10;
      const idleTarget = Math.sin(t * 5.0) * 0.05;
      const force = (idleTarget - squash) * stiffness - squashVel * damping;
      squashVel += force * dt;
      squash += squashVel * dt;
    }

    const scaleY = THREE.MathUtils.clamp(1 + squash, 0.62, 1.45);
    const scaleXZ = 1 / Math.sqrt(scaleY);
    const walkPhase = t * 4.5;

    for (let i = 0; i < pos.count; i++) {
      const bx = basePositions[i * 3];
      const by = basePositions[i * 3 + 1];
      const bz = basePositions[i * 3 + 2];

      const h = THREE.MathUtils.clamp((by + 1.5) / 3.0, 0, 1);
      const footWeight = Math.pow(1 - h, 2.2);
      const headWeight = Math.pow(h, 1.5);

      const sideSign = bx < 0 ? 1 : -1;
      const stepCycle = Math.sin(walkPhase + (sideSign > 0 ? 0 : Math.PI));
      const liftY = Math.max(0, stepCycle) * 0.14 * footWeight;
      const strideScale = Math.min(1.2, Math.max(0.3, currentDepthScale / 0.32));
      const strideZ = Math.cos(walkPhase + (sideSign > 0 ? 0 : Math.PI)) * (0.18 * strideScale) * footWeight;
      const swayX = Math.sin(walkPhase) * 0.12 * headWeight;

      const anchoredY = (by + 1.5) * scaleY - 1.5;

      pos.setXYZ(
        i,
        (bx + swayX) * scaleXZ,
        anchoredY + liftY + jumpY,
        (bz + strideZ) * scaleXZ
      );
    }
    pos.needsUpdate = true;
  };

  scene.add(currentObject);

  // Update info panel
  const info = TECHNIQUE_INFO[currentTechnique];
  document.getElementById('info-title').textContent = info.title;
  const badgeEl = document.getElementById('info-badge');
  badgeEl.textContent = info.badge;
  badgeEl.className = `badge ${info.badgeClass}`;
  document.getElementById('info-desc').textContent = info.desc;
}

// --- Interaction / Controls ---
let pointerDownPos = { x: 0, y: 0 };
canvas.addEventListener('pointerdown', (e) => { pointerDownPos = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dist < 6 && currentObject?.userData.triggerBounce) {
    currentObject.userData.triggerBounce();
  }
});

// UI Event Listeners
document.querySelectorAll('#emoji-buttons button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#emoji-buttons button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentEmoji = btn.dataset.code;
    rebuildMesh();
  });
});

document.querySelectorAll('#technique-buttons button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#technique-buttons button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTechnique = btn.dataset.technique;
    rebuildMesh();
  });
});

document.getElementById('btn-wireframe').addEventListener('click', (e) => {
  isWireframe = !isWireframe;
  e.target.classList.toggle('active', isWireframe);
  if (currentObject) {
    const mats = Array.isArray(currentObject.material) ? currentObject.material : [currentObject.material];
    mats.forEach(m => { m.wireframe = isWireframe; });
  }
});

document.getElementById('btn-animate').addEventListener('click', (e) => {
  isAnimating = !isAnimating;
  e.target.classList.toggle('active', isAnimating);
});

document.getElementById('btn-autorotate').addEventListener('click', (e) => {
  isAutoRotating = !isAutoRotating;
  e.target.classList.toggle('active', isAutoRotating);
  controls.autoRotate = isAutoRotating;
  controls.autoRotateSpeed = 3.0;
});

// --- Depth / Thickness Controls ---
const sliderDepth = document.getElementById('slider-depth');
const btnAutoscale = document.getElementById('btn-autoscale');
const depthVal = document.getElementById('depth-val');

function updateAutoscaleUI() {
  if (!btnAutoscale) return;
  btnAutoscale.classList.toggle('active', isAutoscale);
  btnAutoscale.textContent = isAutoscale ? '✨ Autoscale: ON' : '✨ Autoscale: OFF';
}

if (sliderDepth) {
  sliderDepth.addEventListener('input', (e) => {
    currentDepthScale = parseFloat(e.target.value);
    isAutoscale = false;
    updateAutoscaleUI();
    if (depthVal) depthVal.textContent = currentDepthScale.toFixed(2);
    rebuildMesh();
  });
}

if (btnAutoscale) {
  btnAutoscale.addEventListener('click', () => {
    isAutoscale = !isAutoscale;
    updateAutoscaleUI();
    if (isAutoscale) {
      rebuildMesh();
    }
  });
}

const presetSlim = document.getElementById('btn-depth-slim');
const presetToy = document.getElementById('btn-depth-toy');
const presetPuffy = document.getElementById('btn-depth-puffy');

if (presetSlim) {
  presetSlim.addEventListener('click', () => {
    currentDepthScale = 0.18;
    isAutoscale = false;
    updateAutoscaleUI();
    if (sliderDepth) sliderDepth.value = 0.18;
    if (depthVal) depthVal.textContent = '0.18';
    rebuildMesh();
  });
}

if (presetToy) {
  presetToy.addEventListener('click', () => {
    currentDepthScale = 0.28;
    isAutoscale = false;
    updateAutoscaleUI();
    if (sliderDepth) sliderDepth.value = 0.28;
    if (depthVal) depthVal.textContent = '0.28';
    rebuildMesh();
  });
}

if (presetPuffy) {
  presetPuffy.addEventListener('click', () => {
    currentDepthScale = 0.45;
    isAutoscale = false;
    updateAutoscaleUI();
    if (sliderDepth) sliderDepth.value = 0.45;
    if (depthVal) depthVal.textContent = '0.45';
    rebuildMesh();
  });
}

// --- Export GLB ---
const btnExport = document.getElementById('btn-export-glb');
if (btnExport) {
  btnExport.addEventListener('click', () => {
    if (!currentObject) return;

    const originalText = btnExport.textContent;
    btnExport.textContent = '⏳ Exporting...';
    btnExport.disabled = true;

    const exporter = new GLTFExporter();
    exporter.parse(
      currentObject,
      (gltf) => {
        const blob = new Blob([gltf], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${currentEmoji}_${currentTechnique}_toy.glb`;
        a.click();
        URL.revokeObjectURL(url);
        btnExport.textContent = '✅ Exported!';
        setTimeout(() => {
          btnExport.textContent = originalText;
          btnExport.disabled = false;
        }, 1500);
      },
      (error) => {
        console.error('An error occurred during glTF export:', error);
        btnExport.textContent = '❌ Error';
        setTimeout(() => {
          btnExport.textContent = originalText;
          btnExport.disabled = false;
        }, 1500);
      },
      { binary: true }
    );
  });
}

// View Angle Presets
function setCameraPosition(x, y, z) {
  controls.reset();
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  controls.update();
}

document.getElementById('view-front').addEventListener('click', () => setCameraPosition(0, 0, 5.5));
document.getElementById('view-quarter').addEventListener('click', () => setCameraPosition(3.8, 1.2, 3.8));
document.getElementById('view-side').addEventListener('click', () => setCameraPosition(5.5, 0, 0));
document.getElementById('view-rear').addEventListener('click', () => setCameraPosition(0, 0, -5.5));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Initial Build
rebuildMesh();

// Render Loop
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();
  if (currentObject?.userData.update) {
    currentObject.userData.update(t);
  }
  controls.update();
  renderer.render(scene, camera);
}
animate();
