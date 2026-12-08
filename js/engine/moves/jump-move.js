import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * Jump / Spring Bounce Move: Harmonic squash-and-stretch vertical impulse.
 */
export class JumpMove extends BaseMove {
  constructor(options = {}) {
    super('jump', options);
  }

  trigger(physics, context = {}) {
    const opts = physics.options;
    const maxSpeed = opts.moveSpeed || 4.8;
    const speedRatio = Math.min(1.0, Math.abs(physics.vx) / maxSpeed);
    const runBoost = 1.0 + speedRatio * (opts.runJumpBoost ?? 0.22);

    let jumpSpeed = (opts.jumpVelocity || 7.0) * runBoost;
    if (physics.currentPlatform?.isEntity && physics.currentPlatform.entity) {
      jumpSpeed *= 1.15;
      physics.currentPlatform.entity.squashVel = -5.0;
      physics.currentPlatform.entity.squash = -0.25;
    }
    if (physics.currentPlatform?.isSeesaw && physics.currentPlatform.seesaw) {
      const vBeam = physics.currentPlatform.seesaw.getSurfaceVelocityY(physics.x);
      if (vBeam > 0) {
        jumpSpeed += vBeam * 0.75;
      }
    }

    physics.vy = jumpSpeed;
    physics.squashVel = -6.5 - speedRatio * 2.0;
    physics.isGrounded = false;
    physics.currentPlatform = null;
    this.isActive = true;

    const label = speedRatio > 0.65 ? '🏃 Running Leap!' : (speedRatio > 0.25 ? '⬆️ Running Jump' : '⬆️ Bounce');
    if (physics.onAcrobaticAction) physics.onAcrobaticAction('bounce', label);
  }

  update(dt, physics) {
    if (physics.isGrounded) {
      this.isActive = false;
    }
    return null;
  }
}
