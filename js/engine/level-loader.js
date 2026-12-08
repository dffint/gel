import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { computeModelMetrics } from './geometry-utils.js';
import { KineticSeesaw } from './kinetic-seesaw.js';

export class LevelLoader {
  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@latest/examples/jsm/libs/draco/');

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.modelCache = new Map();
  }

  async loadJSON(url) {
    let finalUrl = url;
    if (finalUrl && !finalUrl.startsWith('http') && !finalUrl.startsWith('/') && !finalUrl.startsWith('./')) {
      if (finalUrl.endsWith('.sidecar.json') && !finalUrl.startsWith('sidecar/')) {
        finalUrl = 'sidecar/' + finalUrl;
      }
    }
    try {
      const res = await fetch(finalUrl);
      if (res.ok) return await res.json();
    } catch (_) {}

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}: ${res.statusText}`);
    return res.json();
  }

  async loadGLB(url) {
    if (this.modelCache.has(url)) {
      const cached = this.modelCache.get(url);
      const cloned = cached.clone(true);
      const clonedMeshes = [];
      cloned.traverse((child) => {
        if (child.isMesh && child.geometry) {
          child.geometry = child.geometry.clone();
          child.userData.basePositions = new Float32Array(child.geometry.attributes.position.array);
          child.userData.boundingBox = child.geometry.boundingBox?.clone() || new THREE.Box3().setFromBufferAttribute(child.geometry.attributes.position);
          clonedMeshes.push(child);
        }
      });
      cloned.userData.meshes = clonedMeshes;
      cloned.userData.centerOfGravity = cached.userData.centerOfGravity?.clone();
      cloned.userData.originalSize = cached.userData.originalSize?.clone();
      return cloned;
    }

    return new Promise((resolve, reject) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          const root = gltf.scene;

          // Normalize model: Center X/Z, feet at Y = 0, calculate true center of gravity, and cache basePositions
          const metrics = computeModelMetrics(root);

          // Enable shadows and vinyl material tune
          root.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
              if (child.material) {
                child.material.roughness = 0.18;
                child.material.metalness = 0.05;
              }
            }
          });

          // Wrap in an entity group
          const wrapper = new THREE.Group();
          wrapper.add(root);
          wrapper.userData.originalSize = metrics.size;
          wrapper.userData.centerOfGravity = metrics.centerOfGravity;
          wrapper.userData.meshes = metrics.meshes;

          this.modelCache.set(url, wrapper);

          const cloned = wrapper.clone(true);
          const clonedMeshes = [];
          cloned.traverse((child) => {
            if (child.isMesh && child.geometry) {
              child.geometry = child.geometry.clone();
              child.userData.basePositions = new Float32Array(child.geometry.attributes.position.array);
              child.userData.boundingBox = child.geometry.boundingBox?.clone() || new THREE.Box3().setFromBufferAttribute(child.geometry.attributes.position);
              clonedMeshes.push(child);
            }
          });
          cloned.userData.meshes = clonedMeshes;
          cloned.userData.centerOfGravity = metrics.centerOfGravity.clone();
          cloned.userData.originalSize = metrics.size.clone();
          resolve(cloned);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  createPlatformMesh(config) {
    const [w, h, d] = config.size || [4, 1, 2];
    const group = new THREE.Group();

    // Main platform body
    const bodyGeo = new THREE.BoxGeometry(w, h, d);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: config.color || 0x2d2d3a,
      roughness: 0.25,
      metalness: 0.05
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Decorative top rim / grass cap (Mario style)
    if (config.topColor) {
      const topH = 0.08;
      const topGeo = new THREE.BoxGeometry(w + 0.06, topH, d + 0.06);
      const topMat = new THREE.MeshStandardMaterial({
        color: config.topColor,
        roughness: 0.18,
        metalness: 0.02
      });
      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.position.y = (h * 0.5) - (topH * 0.5) + 0.01;
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      group.add(topMesh);
    }

    group.position.set(config.position[0], config.position[1], config.position[2] || 0);

    return {
      mesh: group,
      collider: {
        id: config.id,
        x: config.position[0],
        y: config.position[1],
        width: w,
        height: h,
        depth: d
      }
    };
  }

  createSceneryMesh(config) {
    const [w, h, d] = config.size || [4, 3, 0.2];
    const geo = new THREE.CylinderGeometry(w * 0.5, w * 0.6, h, 16);
    geo.rotateZ(Math.PI);
    const mat = new THREE.MeshStandardMaterial({
      color: config.color || 0x1e1e2c,
      roughness: 0.6,
      metalness: 0.0
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(config.position[0], config.position[1], config.position[2] || -3);
    mesh.scale.set(1, 1, 0.2);
    return mesh;
  }

  async loadLevel(levelUrl = 'level.json') {
    const levelData = await this.loadJSON(levelUrl);

    const result = {
      levelData,
      platforms: [],
      platformMeshes: [],
      seesaws: [],
      entities: [],
      player: null,
      npcs: [],
      scenery: []
    };

    // Load Heroes roster
    result.heroes = [];
    const heroesConfig = levelData.heroes || [];
    for (const h of heroesConfig) {
      let heroSidecar = null;
      if (h.sidecar) {
        try {
          heroSidecar = await this.loadJSON(h.sidecar);
        } catch (e) {
          console.warn(`Could not load sidecar for hero ${h.id}:`, e);
        }
      }
      const sourceGlb = h.source || heroSidecar?.glb || 'glb/inky_min.glb';
      const model = await this.loadGLB(sourceGlb);
      if (h.scale) {
        model.scale.set(...h.scale);
        model.userData.baseScale = new THREE.Vector3(...h.scale);
      } else {
        model.userData.baseScale = new THREE.Vector3(1, 1, 1);
      }
      result.heroes.push({
        id: h.id,
        key: h.key || String(result.heroes.length + 1),
        name: h.name,
        icon: h.icon || '🧸',
        config: h,
        sidecar: heroSidecar,
        mesh: model
      });
    }

    // Load Sidecar if player has one
    let sidecarData = null;
    const playerConfig = levelData.entities.find((e) => e.role === 'player');
    if (playerConfig?.sidecar) {
      try {
        sidecarData = await this.loadJSON(playerConfig.sidecar);
      } catch (e) {
        console.warn('Could not load sidecar config:', e);
      }
    }

    if (result.heroes.length > 0) {
      result.player = result.heroes[0];
      if (playerConfig) {
        result.player.startPosition = playerConfig.position;
      }
    }

    // Build all entities from level.json
    for (const ent of levelData.entities) {
      if (ent.role === 'seesaw' || ent.type === 'seesaw' || ent.behavior === 'seesaw') {
        const seesaw = new KineticSeesaw(ent);
        const mesh = seesaw.createVisualMesh();
        result.seesaws.push(seesaw);
        result.platforms.push(seesaw.collider);
        result.platformMeshes.push(mesh);
      } else if (ent.role === 'platform') {
        const plat = this.createPlatformMesh(ent);
        result.platforms.push(plat.collider);
        result.platformMeshes.push(plat.mesh);
      } else if (ent.role === 'player') {
        if (result.heroes.length > 0) {
          result.player = result.heroes[0];
          result.player.startPosition = ent.position;
          result.player.config = Object.assign({}, ent, result.player.config);
        }
      } else if (ent.role === 'npc' || ent.role === 'prop' || ent.role === 'entity') {
        if (ent.source) {
          const model = await this.loadGLB(ent.source);
          model.position.set(ent.position[0], ent.position[1], ent.position[2] || 0);
          if (ent.scale) {
            model.scale.set(...ent.scale);
            model.userData.baseScale = new THREE.Vector3(...ent.scale);
          } else {
            model.userData.baseScale = new THREE.Vector3(1, 1, 1);
          }
          if (ent.rotation) model.rotation.set(...ent.rotation);

          Object.assign(model.userData, {
            role: ent.role,
            id: ent.id,
            config: ent,
            behavior: ent.behavior || 'idle_bob',
            baseY: ent.position[1],
            phaseOffset: Math.random() * Math.PI * 2
          });

          result.npcs.push(model);
          result.entities.push(model);
        }
      } else if (ent.role === 'scenery') {
        const mesh = this.createSceneryMesh(ent);
        result.scenery.push(mesh);
      }
    }

    return result;
  }
}
