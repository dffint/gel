import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * Waddle Move: Rayman-style rhythmic stepping sway, lateral body tilt,
 * foot bobbing, harmonic spring bounce, and vertex deformation.
 */
export class WaddleMove extends BaseMove {
  constructor(options = {}) {
    super('waddle', options);
    this.swayAmount = options.swayAmount ?? 0.14;
    this.bobAmount = options.bobAmount ?? 0.09;
    this.rollTiltAmount = options.rollTiltAmount ?? 0.15;
    this.speedMultiplier = options.speedMultiplier ?? 0.88;
  }

  update(dt, physics, input = {}, context = {}) {
    let moveInput = 0;
    if (input.left) moveInput -= 1;
    if (input.right) moveInput += 1;

    const isMoving = moveInput !== 0 || Math.abs(physics.vx) > 0.1;
    const isShowcase = !!context.showcase;
    const mesh = context.mesh || physics._activeMesh;

    // 1. Studio Lab Showcase Mode OR Active Locomotion on Stage
    if (isShowcase || (isMoving && physics.isGrounded)) {
      this.isActive = true;

      // Advance walk phase smoothly
      const phaseSpeed = isShowcase ? 5.2 : 10.0;
      physics.walkPhase = (physics.walkPhase || 0) + dt * phaseSpeed;
      const walkPhase = physics.walkPhase;

      // Transform-level waddle: rhythmic body roll and stepping bob
      const rollTilt = Math.sin(walkPhase) * this.rollTiltAmount;
      const stepBob = Math.abs(Math.sin(walkPhase * 2)) * this.bobAmount;
      const pitchNod = Math.cos(walkPhase) * 0.04;

      // Vertex-level deformation across all child meshes
      this.applyVertexWaddle(mesh, walkPhase, physics.squash || 0, 1.0);

      return {
        tiltZ: rollTilt,
        offsetY: stepBob,
        rotX: pitchNod
      };
    } else if (physics.isGrounded) {
      // 2. Idle on stage with waddle locomotion enabled: gentle rhythmic breathing sway
      this.isActive = true;
      physics.walkPhase = (physics.walkPhase || 0) + dt * 3.0;
      const walkPhase = physics.walkPhase;

      const idleIntensity = 0.35;
      const rollTilt = Math.sin(walkPhase) * (this.rollTiltAmount * idleIntensity);
      const stepBob = Math.abs(Math.sin(walkPhase * 2)) * (this.bobAmount * idleIntensity);
      const pitchNod = Math.cos(walkPhase) * 0.02;

      this.applyVertexWaddle(mesh, walkPhase, physics.squash || 0, idleIntensity);

      return {
        tiltZ: rollTilt,
        offsetY: stepBob,
        rotX: pitchNod
      };
    } else {
      // 3. In mid-air (jumping / falling): gently return vertices to rest pose
      this.isActive = false;
      this.resetVertexWaddle(mesh);

      return {
        tiltZ: 0,
        offsetY: 0,
        rotX: 0
      };
    }
  }

  applyVertexWaddle(meshGroup, walkPhase, squash, intensity = 1.0) {
    if (!meshGroup) return;
    const meshes = meshGroup.userData?.meshes || (meshGroup.isMesh ? [meshGroup] : []);
    if (meshes.length === 0) {
      meshGroup.traverse((c) => {
        if (c.isMesh && c.geometry && c.userData?.basePositions) meshes.push(c);
      });
    }

    for (const mesh of meshes) {
      const geo = mesh.geometry;
      const pos = geo?.attributes?.position;
      const base = mesh.userData?.basePositions;
      if (!pos || !base) continue;

      mesh.userData._wasWaddling = true;

      const bbox = mesh.userData?.boundingBox || geo.boundingBox;
      const minY = bbox ? bbox.min.y : -1.0;
      const maxY = bbox ? bbox.max.y : 1.0;
      const heightRange = Math.max(0.01, maxY - minY);

      const scaleY = THREE.MathUtils.clamp(1 + squash * intensity, 0.62, 1.45);
      const scaleXZ = 1 / Math.sqrt(scaleY);

      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];

        // Normalized height fraction: 0 at feet, 1 at top of head
        const h = THREE.MathUtils.clamp((by - minY) / heightRange, 0, 1);
        const footWeight = Math.pow(1 - h, 2.0);
        const headWeight = Math.pow(h, 1.5);

        const sideSign = bx < 0 ? 1 : -1;
        const stepCycle = Math.sin(walkPhase + (sideSign > 0 ? 0 : Math.PI));
        const liftY = Math.max(0, stepCycle) * 0.12 * footWeight * intensity;
        const strideZ = Math.cos(walkPhase + (sideSign > 0 ? 0 : Math.PI)) * 0.15 * footWeight * intensity;
        const swayX = Math.sin(walkPhase) * 0.10 * headWeight * intensity;

        const anchoredY = (by - minY) * scaleY + minY;

        pos.setXYZ(
          i,
          (bx + swayX) * scaleXZ,
          anchoredY + liftY,
          (bz + strideZ) * scaleXZ
        );
      }
      pos.needsUpdate = true;
    }
  }

  resetVertexWaddle(meshGroup) {
    if (!meshGroup) return;
    const meshes = meshGroup.userData?.meshes || (meshGroup.isMesh ? [meshGroup] : []);
    if (meshes.length === 0) {
      meshGroup.traverse((c) => {
        if (c.isMesh && c.geometry && c.userData?._wasWaddling) meshes.push(c);
      });
    }

    for (const mesh of meshes) {
      if (mesh.geometry?.attributes?.position && mesh.userData?.basePositions && mesh.userData._wasWaddling) {
        mesh.geometry.attributes.position.array.set(mesh.userData.basePositions);
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.userData._wasWaddling = false;
      }
    }
  }

  reset() {
    this.isActive = false;
  }
}
