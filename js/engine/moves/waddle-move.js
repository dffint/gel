import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * Waddle Move: Rayman-style rhythmic stepping sway, lateral body tilt,
 * foot bobbing, and harmonic spring bounce.
 */
export class WaddleMove extends BaseMove {
  constructor(options = {}) {
    super('waddle', options);
    this.swayAmount = options.swayAmount ?? 0.14;
    this.bobAmount = options.bobAmount ?? 0.08;
    this.rollTiltAmount = options.rollTiltAmount ?? 0.12;
    this.speedMultiplier = options.speedMultiplier ?? 0.88;
  }

  update(dt, physics, input, context = {}) {
    let moveInput = 0;
    if (input.left) moveInput -= 1;
    if (input.right) moveInput += 1;

    const isMoving = moveInput !== 0 || Math.abs(physics.vx) > 0.1;
    const mesh = context.mesh;

    if (isMoving && physics.isGrounded) {
      this.isActive = true;
      const walkPhase = physics.walkPhase;

      // Transform-level waddle: rhythmic body roll and stepping bob
      const rollTilt = Math.sin(walkPhase) * this.rollTiltAmount;
      const stepBob = Math.abs(Math.sin(walkPhase * 2)) * this.bobAmount;
      const pitchNod = Math.cos(walkPhase) * 0.05;

      // Optional vertex-level deformation if base positions are cached
      if (mesh && mesh.geometry && mesh.userData?.basePositions) {
        this.applyVertexWaddle(mesh, walkPhase, physics.squash, dt);
      }

      return {
        tiltZ: rollTilt,
        offsetY: stepBob,
        rotX: pitchNod
      };
    } else {
      this.isActive = false;

      // Reset vertex deformation to rest pose if stopped
      if (mesh && mesh.geometry && mesh.userData?.basePositions && mesh.userData._wasWaddling) {
        mesh.geometry.attributes.position.array.set(mesh.userData.basePositions);
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.userData._wasWaddling = false;
      }

      return {
        tiltZ: 0,
        offsetY: 0,
        rotX: 0
      };
    }
  }

  applyVertexWaddle(mesh, walkPhase, squash, dt) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const base = mesh.userData.basePositions;
    mesh.userData._wasWaddling = true;

    const scaleY = THREE.MathUtils.clamp(1 + squash, 0.62, 1.45);
    const scaleXZ = 1 / Math.sqrt(scaleY);

    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];

      const h = THREE.MathUtils.clamp((by + 1.5) / 3.0, 0, 1);
      const footWeight = Math.pow(1 - h, 2.2);
      const headWeight = Math.pow(h, 1.5);

      const sideSign = bx < 0 ? 1 : -1;
      const stepCycle = Math.sin(walkPhase + (sideSign > 0 ? 0 : Math.PI));
      const liftY = Math.max(0, stepCycle) * 0.14 * footWeight;
      const strideZ = Math.cos(walkPhase + (sideSign > 0 ? 0 : Math.PI)) * 0.16 * footWeight;
      const swayX = Math.sin(walkPhase) * 0.12 * headWeight;

      const anchoredY = (by + 1.5) * scaleY - 1.5;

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
