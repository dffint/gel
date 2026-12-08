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
    this.flipSpeed = Math.PI * 4.6;
    this.flipDirection = 1;
    this.isDouble = false;
    this.pivot = new THREE.Vector3(0, 0.52, 0);
  }

  trigger(physics, context = {}) {
    const opts = physics.options || {};
    const baseJump = opts.jumpVelocity || 7.0;
    const maxSpeed = opts.moveSpeed || 4.8;
    const speedRatio = Math.min(1.0, Math.abs(physics.vx) / maxSpeed);
    const runBoost = 1.0 + speedRatio * (opts.runJumpBoost ?? 0.22);
    const input = context.input || physics._lastInput || {};
    const facing = physics.facing || 1;

    // 1. Double Somersault Chain (triggered when already in mid-flip)
    if (this.isActive && this.flipAngle >= Math.PI * 0.75 && this.flipAngle < this.flipTarget) {
      this.flipTarget = Math.PI * 4; // 720° rotation
      this.flipSpeed = Math.PI * 5.4;
      physics.vy = Math.max(physics.vy + 4.2, 5.8);
      physics.squashVel = -7.0;
      this.isDouble = true;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', '✨🤸 Double Somersault!');
      return;
    }

    // Reset base settings for fresh flip
    this.flipAngle = 0;
    this.flipTarget = Math.PI * 2;
    this.flipSpeed = Math.PI * 4.6;
    this.isDouble = false;
    this.isActive = true;

    // 2. Check for Corkscrew Combo (if already spinning)
    const wasSpinning = physics.repertoire?.spin?.isActive;

    // 3. Determine Flip Type: Backflip vs Sprint Front vs Standing Front vs Aerial
    const isReverseInput = (facing > 0 && (input.left || input.x < -0.2)) ||
                           (facing < 0 && (input.right || input.x > 0.2)) ||
                           (input.down && !input.up);
    const isMovingForward = (facing > 0 && (physics.vx > 0.4 || input.right || input.x > 0.2)) ||
                            (facing < 0 && (physics.vx < -0.4 || input.left || input.x < -0.2));
    const forceType = context.type; // 'front' | 'back' | 'auto'

    let isBackflip = false;
    if (forceType === 'back') {
      isBackflip = true;
    } else if (forceType === 'front') {
      isBackflip = false;
    } else {
      isBackflip = isReverseInput;
    }

    if (wasSpinning) {
      // Corkscrew Twist combo!
      this.flipDirection = facing > 0 ? -1 : 1;
      physics.vy = Math.max(physics.vy + 3.0, 5.2);
      physics.squashVel = -7.5;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', '🌀🤸 Corkscrew Twist Combo!');
    } else if (isBackflip) {
      // HIGH BACKFLIP (Head rotates backwards, high vertical launch arc, slight backward drift)
      this.flipDirection = facing > 0 ? 1 : -1;
      physics.vy = baseJump * 1.34;
      physics.squashVel = -11.0;
      physics.vx = -facing * (Math.abs(physics.vx) > 0.3 ? 1.6 : 0.8);
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', '✨ High Backflip!');
    } else if (!physics.isGrounded) {
      // AERIAL SOMERSAULT (Triggered in mid-air from jump or ledge)
      this.flipDirection = facing > 0 ? -1 : 1;
      physics.vy = Math.max(physics.vy + 3.2, 4.6);
      physics.squashVel = -8.0;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', '🤸 Aerial Somersault!');
    } else if (isMovingForward) {
      // SPRINT FRONT FLIP (forward tuck along run direction, momentum boost)
      this.flipDirection = facing > 0 ? -1 : 1;
      physics.vy = baseJump * 1.20 * runBoost;
      physics.vx *= 1.35;
      physics.squashVel = -9.0 - speedRatio * 2.0;
      const label = speedRatio > 0.6 ? '🤸 Sprint Somersault!' : '🤸 Front Somersault!';
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', label);
    } else {
      // STANDING FRONT FLIP (clean vertical leap, 360 forward tuck, landing in place)
      this.flipDirection = facing > 0 ? -1 : 1;
      physics.vy = baseJump * 1.25;
      physics.vx = 0;
      physics.squashVel = -9.5;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', '🤸 Standing Front Flip!');
    }

    physics.isGrounded = false;
    physics.currentPlatform = null;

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


  }

  update(dt, physics) {
    if (!this.isActive) return null;

    this.flipAngle += this.flipSpeed * dt;
    if (this.flipAngle >= this.flipTarget || (physics.isGrounded && this.flipAngle > Math.PI * 0.5)) {
      this.reset();
      return null;
    }

    const currentAngle = this.flipAngle * this.flipDirection;

    // Calculate rotation offset around the true center of gravity.
    // By determining the displacement between the unrotated and rotated pivot in world space,
    // we translate the mesh origin so that the true physical center of gravity stays invariant.
    const facingRotY = physics.currentRotationY || 0;
    const eulerInit = new THREE.Euler(0, facingRotY, 0, 'ZYX');
    const pInit = this.pivot.clone().applyEuler(eulerInit);

    const eulerRot = new THREE.Euler(0, facingRotY, currentAngle, 'ZYX');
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
    this.flipTarget = Math.PI * 2;
    this.flipSpeed = Math.PI * 4.6;
    this.isDouble = false;
    this.isActive = false;
  }
}
