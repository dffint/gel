import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * Flip Move: Acrobatic Somersault Flip / Backflip rotating about the true center of gravity.
 */
export class FlipMove extends BaseMove {
  constructor(options = {}) {
    super('flip', options);
    this.flipAngle = 0;
    this.flipTarget = Math.PI * 2;
    this.flipSpeed = Math.PI * 4.4;
    this.flipDirection = 1;
    this.pivot = new THREE.Vector3(0, 0.52, 0);
  }

  trigger(physics, context = {}) {
    const opts = physics.options;
    const maxSpeed = opts.moveSpeed || 4.8;
    const speedRatio = Math.min(1.0, Math.abs(physics.vx) / maxSpeed);
    const runBoost = 1.0 + speedRatio * (opts.runJumpBoost ?? 0.22);

    physics.vy = (opts.jumpVelocity || 7.0) * 1.22 * runBoost;
    physics.squashVel = -9.0 - speedRatio * 2.0;
    physics.isGrounded = false;
    physics.currentPlatform = null;

    this.flipAngle = 0;
    this.flipDirection = physics.facing > 0 ? -1 : 1;
    if (Math.abs(physics.vx) > 0.4) {
      physics.vx *= 1.35;
    }
    this.isActive = true;

    // Resolve true center of gravity pivot
    const mesh = context.mesh || physics._activeMesh;
    let cog = null;
    if (physics.options?.centerOfGravity) {
      const c = physics.options.centerOfGravity;
      cog = Array.isArray(c) ? new THREE.Vector3(c[0], c[1], c[2] || 0) : c;
    } else if (mesh?.userData?.centerOfGravity) {
      cog = mesh.userData.centerOfGravity;
    } else if (physics._activeMesh?.userData?.centerOfGravity) {
      cog = physics._activeMesh.userData.centerOfGravity;
    } else if (physics.options?.collider?.offset) {
      const off = physics.options.collider.offset;
      cog = new THREE.Vector3(off[0], off[1], off[2] || 0);
    }

    if (!cog) {
      const halfH = (physics.options.colliderHeight || 1.05) * 0.5;
      cog = new THREE.Vector3(0, halfH, 0);
    }

    const sx = physics.baseScale?.[0] ?? mesh?.userData?.baseScale?.x ?? 1;
    const sy = physics.baseScale?.[1] ?? mesh?.userData?.baseScale?.y ?? 1;
    const sz = physics.baseScale?.[2] ?? mesh?.userData?.baseScale?.z ?? 1;

    this.pivot = new THREE.Vector3(cog.x * sx, cog.y * sy, (cog.z || 0) * sz);

    const label = Math.abs(physics.vx) > 0.5
      ? (speedRatio > 0.7 ? '🤸 Sprint Somersault!' : '🤸 Somersault!')
      : '✨ Backflip!';
    if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', label);
  }

  update(dt, physics) {
    if (!this.isActive) return null;

    this.flipAngle += this.flipSpeed * dt;
    if (this.flipAngle >= this.flipTarget || (physics.isGrounded && this.flipAngle > Math.PI * 0.5)) {
      this.flipAngle = 0;
      this.isActive = false;
      return null;
    }

    const currentAngle = this.flipAngle * this.flipDirection;

    // Calculate rotation offset around the true center of gravity.
    // By determining the displacement between the unrotated and rotated pivot in world space,
    // we translate the mesh origin so that the true physical center of gravity stays invariant.
    const facingRotY = physics.currentRotationY || 0;
    const eulerInit = new THREE.Euler(0, facingRotY, 0, 'XYZ');
    const pInit = this.pivot.clone().applyEuler(eulerInit);

    const eulerRot = new THREE.Euler(0, facingRotY, currentAngle, 'XYZ');
    const pRot = this.pivot.clone().applyEuler(eulerRot);

    const offsetX = pInit.x - pRot.x;
    const offsetY = pInit.y - pRot.y;

    return {
      offsetX,
      offsetY,
      rotZOffset: currentAngle
    };
  }

  reset() {
    this.flipAngle = 0;
    this.isActive = false;
  }
}
