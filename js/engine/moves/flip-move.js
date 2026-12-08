import { BaseMove } from './base-move.js';

/**
 * Flip Move: Acrobatic Somersault Flip / Backflip.
 */
export class FlipMove extends BaseMove {
  constructor(options = {}) {
    super('flip', options);
    this.flipAngle = 0;
    this.flipTarget = Math.PI * 2;
    this.flipSpeed = Math.PI * 4.4;
    this.flipDirection = 1;
  }

  trigger(physics) {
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

    const label = Math.abs(physics.vx) > 0.5
      ? (speedRatio > 0.7 ? '🤸 Sprint Somersault!' : '🤸 Somersault!')
      : '✨ Backflip!';
    if (physics.onAcrobaticAction) physics.onAcrobaticAction('flip', label);
  }

  update(dt, physics) {
    if (!this.isActive) return null;

    this.flipAngle += this.flipSpeed * dt;
    if (this.flipAngle >= this.flipTarget || physics.isGrounded) {
      this.flipAngle = 0;
      this.isActive = false;
      return null;
    }

    const halfH = (physics.options.colliderHeight || 1.05) * 0.5;
    const currentAngle = this.flipAngle * this.flipDirection;
    const offsetX = Math.sin(currentAngle) * halfH;
    const offsetY = (1 - Math.cos(currentAngle)) * halfH;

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
