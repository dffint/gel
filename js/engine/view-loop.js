import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BouncePhysicsController } from './physics.js';
import { LevelLoader } from './level-loader.js';
import { EntityManager } from './entity-physics.js';

export class ViewLoop {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14141d);

    // Camera
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 1.4, 6.2);

    // Orbit Controls (for inspection mode)
    this.orbitControls = new OrbitControls(this.camera, this.canvas);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.05;
    this.orbitControls.enabled = false; // Starts in 2.5D follow mode

    // Camera State
    this.cameraMode = '2.5d'; // '2.5d' or 'orbit'
    this.cameraSettings = {
      distanceZ: 6.2,
      offsetY: 1.4,
      lookAhead: 0.6,
      smoothing: 0.08,
      bounds: { minX: -2.0, maxX: 22.0, minY: -0.5, maxY: 6.0 }
    };

    // Physics & Level Loader & Dynamic Entities
    this.physics = new BouncePhysicsController();
    this.loader = new LevelLoader();
    this.entityManager = new EntityManager();
    this.level = null;
    this.heroes = [];
    this.activeHeroIndex = 0;

    // Input State
    this.input = {
      left: false,
      right: false,
      jump: false
    };

    // Clock
    this.clock = new THREE.Clock();
    this.isRunning = false;

    // Event hooks
    this.onModeChange = null;
    this.onHeroChange = null;
    this.onAcrobaticAction = null;

    // Camera Shake
    this.cameraShakeIntensity = 0;
    this.physics.onCameraShake = (intensity) => {
      this.cameraShakeIntensity = intensity;
    };
    this.physics.onAcrobaticAction = (type, label) => {
      if (this.onAcrobaticAction) this.onAcrobaticAction(type, label);
    };

    this.initLighting();
    this.initInputListeners();
    this.initResizeListener();
  }

  initLighting() {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.95);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(4, 7, 5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xffeedd, 0.8);
    this.fillLight.position.set(-3, 2, 4);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0x88bbff, 1.4);
    this.rimLight.position.set(-4, -2, -5);
    this.scene.add(this.rimLight);
  }

  initInputListeners() {
    // Keyboard Controls
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.input.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.input.right = true;
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.physics.triggerBounce();
      } else if (e.code === 'KeyC') {
        this.toggleCameraMode();
      } else if (e.code === 'KeyT') {
        this.physics.toggleAutoRotate();
      } else if (e.code === 'KeyM') {
        this.physics.toggleLocomotion();
      } else if (e.code === 'KeyV') {
        if (this.onReturnToStudio) this.onReturnToStudio();
      } else if (e.code === 'KeyP') {
        if (this.onToggleStageEditor) this.onToggleStageEditor();
      } else if (e.code === 'KeyR') {
        this.resetPlayerPosition();
      } else if (e.code === 'KeyE' || e.code === 'ArrowUp') {
        e.preventDefault();
        this.physics.triggerSpin({ input: this.input, mesh: this.level?.player?.mesh });
      } else if (e.code === 'KeyF' || e.code === 'KeyQ') {
        e.preventDefault();
        const flipType = e.shiftKey ? 'back' : 'auto';
        this.physics.triggerFlip({ input: this.input, type: flipType, mesh: this.level?.player?.mesh });
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        this.physics.triggerFlip({ input: this.input, type: 'back', mesh: this.level?.player?.mesh });
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown' || e.code === 'KeyX') {
        e.preventDefault();
        this.physics.triggerSlam({ input: this.input, mesh: this.level?.player?.mesh });
      } else if (e.code === 'KeyZ' || e.code === 'KeyK') {
        e.preventDefault();
        this.physics.triggerStand({ input: this.input, mesh: this.level?.player?.mesh });
      }

      // Hero Switch via Number Keys (1, 2, 3, ...)
      const num = parseInt(e.key, 10);
      if (!isNaN(num) && num >= 1 && num <= 9) {
        this.switchHero(num - 1);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.input.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.input.right = false;
      }
    });

    // Pointer Click to Bounce
    let downPos = { x: 0, y: 0 };
    this.canvas.addEventListener('pointerdown', (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist < 6) {
        this.physics.triggerBounce();
      }
    });
  }

  initResizeListener() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  toggleCameraMode() {
    this.cameraMode = this.cameraMode === '2.5d' ? 'orbit' : '2.5d';
    if (this.cameraMode === 'orbit') {
      this.orbitControls.enabled = true;
      if (this.level?.player?.mesh) {
        this.orbitControls.target.copy(this.level.player.mesh.position);
      }
    } else {
      this.orbitControls.enabled = false;
    }
    if (this.onModeChange) this.onModeChange(this.cameraMode);
  }

  resetPlayerPosition() {
    this.physics.x = 0;
    this.physics.y = 0.5;
    this.physics.vx = 0;
    this.physics.vy = 0;
    this.physics.triggerBounce();
  }

  switchHero(index) {
    if (!this.heroes || this.heroes.length === 0) return;
    if (index < 0 || index >= this.heroes.length) return;
    if (index === this.activeHeroIndex && this.level?.player?.mesh?.parent === this.scene) return;

    const oldHero = this.heroes[this.activeHeroIndex];
    const newHero = this.heroes[index];

    // 1. Leave the old hero in the world as a solid interactive companion entity
    let oldEntity = null;
    let oldHalfW = 1.1;
    if (oldHero?.mesh) {
      const oldHeroId = `hero_${oldHero.id}`;
      this.entityManager.removeEntity(oldHeroId);

      const origSize = oldHero.mesh.userData?.originalSize || (oldHero.mesh.children?.[0]?.userData?.originalSize) || new THREE.Vector3(2.2, 2.35, 0.6);
      const scale = oldHero.mesh.scale || new THREE.Vector3(1, 1, 1);
      const geomW = origSize.x * Math.abs(scale.x) * 0.98;
      const geomH = origSize.y * Math.abs(scale.y) * 0.98;

      let oldWidth = oldHero.sidecar?.collider?.size?.[0] ? oldHero.sidecar.collider.size[0] * Math.abs(scale.x) : null;
      let oldHeight = oldHero.sidecar?.collider?.size?.[1] ? oldHero.sidecar.collider.size[1] * Math.abs(scale.y) : null;

      if (!oldWidth || (origSize.x > 1.0 && oldWidth < geomW * 0.85)) {
        oldWidth = geomW;
      }
      if (!oldHeight || (origSize.y > 1.0 && oldHeight < geomH * 0.85)) {
        oldHeight = geomH;
      }
      oldHalfW = oldWidth * 0.5;

      const oldMass = oldHero.config?.mass || oldHero.sidecar?.physics?.mass || (oldHero.id === 'ellie' ? 3.4 : 1.0);

      oldEntity = this.entityManager.registerEntity({
        id: oldHeroId,
        name: oldHero.name,
        role: 'hero_companion',
        mass: oldMass,
        colliderWidth: oldWidth,
        colliderHeight: oldHeight,
        solid: true,
        pushable: true,
        position: [this.physics.x, this.physics.y, this.physics.z]
      }, oldHero.mesh);

      oldEntity.x = this.physics.x;
      oldEntity.y = this.physics.y;
      oldEntity.z = this.physics.z;
      oldEntity.prevX = this.physics.x;
      oldEntity.prevY = this.physics.y;
      oldEntity.vx = 0;
      oldEntity.vy = 0;
      oldEntity.isGrounded = this.physics.isGrounded;
      oldEntity.currentPlatform = this.physics.currentPlatform;
      oldEntity.applyTransform();

      if (oldHero.mesh.parent !== this.scene) {
        this.scene.add(oldHero.mesh);
      }
      oldHero.mesh.visible = true;
    }

    // 2. Prepare new hero
    this.activeHeroIndex = index;
    this.level.player = newHero;

    // Calculate new hero metrics
    const newOrig = newHero?.mesh?.userData?.originalSize || (newHero?.mesh?.children?.[0]?.userData?.originalSize) || new THREE.Vector3(2.2, 2.35, 0.6);
    const newScaleX = Math.abs(newHero?.config?.scale?.[0] || newHero?.mesh?.scale?.x || 1);
    const newHalfW = (newHero?.sidecar?.collider?.size?.[0] ? newHero.sidecar.collider.size[0] * newScaleX : newOrig.x * newScaleX * 0.98) * 0.5;

    // Check if new hero is already an active entity in the scene
    const newHeroId = `hero_${newHero.id}`;
    const existingEntity = this.entityManager.entities.find(
      (e) => e.id === newHeroId || e.mesh === newHero.mesh
    );

    if (existingEntity) {
      // Resume control where the hero was standing
      this.physics.x = existingEntity.x;
      this.physics.y = existingEntity.y;
      this.physics.z = existingEntity.z;
      this.physics.vx = existingEntity.vx;
      this.physics.vy = existingEntity.vy;
      this.physics.isGrounded = existingEntity.isGrounded;
      this.physics.currentPlatform = existingEntity.currentPlatform;
      this.physics.squash = -0.3;
      this.physics.squashVel = 4.0;
      this.entityManager.removeEntity(existingEntity.id);

      // Separate from old hero if overlapping
      if (oldEntity) {
        const curDist = Math.abs(this.physics.x - oldEntity.x);
        const minDist = oldHalfW + newHalfW + 0.15;
        if (curDist < minDist) {
          const shift = minDist - curDist;
          if (this.physics.x >= oldEntity.x) {
            this.physics.x += shift;
          } else {
            this.physics.x -= shift;
          }
        }
      }
    } else {
      // Spawn new hero right beside current position with adequate separation
      const separation = oldHalfW + newHalfW + 0.25;
      const facing = this.physics.facing || 1;
      let offset = facing * separation;

      // Safe wall check for spawn position
      const candidateX = this.physics.x + offset;
      let blocked = false;
      if (this.level?.platforms) {
        for (const plat of this.level.platforms) {
          if (plat.isEntity) continue;
          const pMinX = plat.x - plat.width * 0.5;
          const pMaxX = plat.x + plat.width * 0.5;
          const pTopY = plat.y + plat.height * 0.5;
          const pMinY = plat.y - plat.height * 0.5;
          if (this.physics.y < pTopY - 0.1 && (this.physics.y + 2.0) > pMinY + 0.1) {
            if (candidateX + newHalfW > pMinX && candidateX - newHalfW < pMaxX) {
              blocked = true;
              break;
            }
          }
        }
      }
      if (blocked) {
        offset = -facing * separation;
      }

      this.physics.x = this.physics.x + offset;
      // y, isGrounded, and currentPlatform stay at the current standing level
      this.physics.vx = 0;
      this.physics.vy = 0;
      this.physics.squash = -0.3;
      this.physics.squashVel = 4.0;
    }

    // Ensure new hero mesh is in the scene and visible
    if (newHero.mesh) {
      if (newHero.mesh.parent !== this.scene) {
        this.scene.add(newHero.mesh);
      }
      newHero.mesh.visible = true;
    }

    // Apply new hero sidecar physics & orientation configuration
    if (newHero.sidecar) {
      this.physics.applySidecarConfig(newHero.sidecar, newHero.config, newHero.mesh);
    } else if (newHero.config) {
      this.physics.applySidecarConfig(null, newHero.config, newHero.mesh);
    }
    if (newHero.mesh?.userData?.centerOfGravity) {
      this.physics.options.centerOfGravity = newHero.mesh.userData.centerOfGravity;
    }

    // Update mesh transforms and trigger swap squish pop
    this.physics.applyTransformToMesh(newHero.mesh);

    // Resolve any initial hero-to-hero contacts immediately
    this.entityManager.resolveEntityCollisions();
    this.entityManager.resolvePlayerCollisions(this.physics, 0.016);
    this.physics.applyTransformToMesh(newHero.mesh);

    if (this.onHeroChange) {
      this.onHeroChange(newHero, index);
    }
  }

  clearLevel() {
    if (!this.level) return;
    if (this.level.player?.mesh && this.level.player.mesh.parent === this.scene) {
      this.scene.remove(this.level.player.mesh);
    }
    if (this.heroes) {
      for (const h of this.heroes) {
        if (h.mesh && h.mesh.parent === this.scene) {
          this.scene.remove(h.mesh);
        }
      }
    }
    if (this.level.platformMeshes) {
      for (const mesh of this.level.platformMeshes) {
        if (mesh.parent === this.scene) this.scene.remove(mesh);
      }
    }
    if (this.level.npcs) {
      for (const npc of this.level.npcs) {
        if (npc.parent === this.scene) this.scene.remove(npc);
      }
    }
    if (this.level.scenery) {
      for (const scen of this.level.scenery) {
        if (scen.parent === this.scene) this.scene.remove(scen);
      }
    }
    this.entityManager.clear();
    this.seesaws = [];
    this.physics.vx = 0;
    this.physics.vy = 0;
    this.physics.squash = 0;
    this.physics.squashVel = 0;
    this.physics.currentPlatform = null;
    this.physics.isGrounded = false;
  }

  async loadLevel(levelUrl = 'level.json') {
    const newLevel = await this.loader.loadLevel(levelUrl);
    this.clearLevel();
    this.level = newLevel;
    this.seesaws = this.level.seesaws || [];

    // Apply level camera & environment
    if (this.level.levelData.camera) {
      Object.assign(this.cameraSettings, this.level.levelData.camera);
      if (this.cameraSettings.fov) {
        this.camera.fov = this.cameraSettings.fov;
        this.camera.updateProjectionMatrix();
      }
    }

    if (this.level.levelData.environment) {
      const env = this.level.levelData.environment;
      if (env.background) {
        this.scene.background = new THREE.Color(env.background);
      }
      if (env.fog?.enabled) {
        this.scene.fog = new THREE.Fog(env.fog.color || env.background, env.fog.near || 10, env.fog.far || 35);
      }
    }

    // Set up heroes roster
    this.heroes = this.level.heroes || [];
    this.activeHeroIndex = 0;

    // Apply player sidecar physics & orientation config
    if (this.level.player?.sidecar) {
      this.physics.applySidecarConfig(this.level.player.sidecar, this.level.player.config, this.level.player.mesh);
    } else if (this.level.player?.config) {
      this.physics.applySidecarConfig(null, this.level.player.config, this.level.player.mesh);
    }
    if (this.level.player?.mesh?.userData?.centerOfGravity) {
      this.physics.options.centerOfGravity = this.level.player.mesh.userData.centerOfGravity;
    }

    // Spawn player mesh
    if (this.level.player?.mesh) {
      this.scene.add(this.level.player.mesh);
      const startPos = this.level.player.startPosition || this.level.player.config?.position || [0, 0, 0];
      this.physics.x = startPos[0];
      this.physics.y = startPos[1];
      this.physics.z = startPos[2] || 0;
      this.physics.applyTransformToMesh(this.level.player.mesh);
    }

    // Clear & register dynamic entities for solid collision & physics
    this.entityManager.clear();
    for (const npc of this.level.npcs) {
      const cfg = npc.userData.config || {
        id: npc.userData.id,
        position: [npc.position.x, npc.position.y, npc.position.z]
      };
      this.entityManager.registerEntity(cfg, npc);
    }

    // Spawn platforms
    for (const mesh of this.level.platformMeshes) {
      this.scene.add(mesh);
    }

    // Spawn NPCs
    for (const npc of this.level.npcs) {
      this.scene.add(npc);
    }

    // Spawn Scenery
    for (const scen of this.level.scenery) {
      this.scene.add(scen);
    }

    return this.level;
  }

  updateCamera25D() {
    const s = this.cameraSettings;
    const targetX = this.physics.x + this.physics.facing * s.lookAhead;
    const clampedTargetX = THREE.MathUtils.clamp(targetX, s.bounds.minX, s.bounds.maxX);

    const targetY = this.physics.y + s.offsetY;
    const clampedTargetY = THREE.MathUtils.clamp(targetY, s.bounds.minY, s.bounds.maxY);

    // Smooth lerp follow
    this.camera.position.x += (clampedTargetX - this.camera.position.x) * s.smoothing;
    this.camera.position.y += (clampedTargetY - this.camera.position.y) * s.smoothing;
    this.camera.position.z = s.distanceZ;

    // Apply Camera Shake on impact
    if (this.cameraShakeIntensity > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShakeIntensity;
      this.cameraShakeIntensity *= 0.86;
    }

    this.camera.lookAt(this.camera.position.x, this.camera.position.y - 0.2, 0);
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.clock.start();

    const loop = () => {
      if (!this.isRunning) return;
      requestAnimationFrame(loop);

      const dt = Math.min(this.clock.getDelta(), 0.05);

      // 1. Combine static platforms and dynamic entity top surfaces for stacking
      const entitySurfaces = this.entityManager.getPlatformSurfaces();
      const allPlatforms = [...this.level.platforms, ...entitySurfaces];

      // 1b. Update Kinetic Seesaws (torque simulation, angle clamping, catapult impulses)
      if (this.seesaws && this.seesaws.length > 0) {
        for (const seesaw of this.seesaws) {
          seesaw.update(dt, this.physics, this.entityManager.entities);
        }
      }

      // 2. Update Dynamic Entities (gravity, platforms, stacking, squishy elasticity, sentry AI)
      this.entityManager.update(dt, this.level.platforms, this.physics);

      // 3. Update Player Physics & Squash
      if (this.level?.player?.mesh) {
        this.physics.update(dt, this.input, allPlatforms, { mesh: this.level.player.mesh });

        // 4. Resolve 2-way solid collisions (side pushing, momentum transfer, stacking follow)
        this.entityManager.resolvePlayerCollisions(this.physics, dt);

        this.physics.applyTransformToMesh(this.level.player.mesh);
      }

      // 3. Update Camera
      if (this.cameraMode === '2.5d') {
        this.updateCamera25D();
      } else {
        this.orbitControls.update();
      }

      // 4. Render
      this.renderer.render(this.scene, this.camera);
    };

    loop();
  }

  stop() {
    this.isRunning = false;
  }
}
