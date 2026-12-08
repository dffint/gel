import { BaseMove } from './base-move.js';

/**
 * Spin Move: 720° mid-air pirouette.
 */
export class SpinMove extends BaseMove {
  constructor(options = {}) {
    super('spin', options);
    this.spinAngle = 0;
    this.spinTarget = Math.PI * 4;
    this.spinSpeed = Math.PI * 7.5;
  }

  trigger(physics, context = {}) {
    const opts = physics.options || {};
    const maxSpeed = opts.moveSpeed || 4.8;
    const speedRatio = Math.min(1.0, Math.abs(physics.vx) / maxSpeed);
    const runBoost = 1.0 + speedRatio * (opts.runJumpBoost ?? 0.22) * 0.75;
    const wasFlipping = physics.repertoire?.flip?.isActive;

    if (wasFlipping) {
      // Corkscrew Twist combo! Fuses horizontal spin with active vertical flip
      physics.vy = Math.max(physics.vy + 2.8, 5.2);
      physics.squashVel = -6.5;
      this.spinAngle = 0;
      this.spinSpeed = Math.PI * 8.5;
      this.isActive = true;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('spin', '🌀🤸 Corkscrew Twist Combo!');
      return;
    }

    if (!physics.isGrounded) {
      // Mid-air spin recovery hop
      physics.vy = Math.max(physics.vy + 3.0, 4.4);
      physics.squashVel = -6.5;
    } else {
      physics.vy = (opts.jumpVelocity || 7.0) * 1.16 * runBoost;
      physics.squashVel = -8.0 - speedRatio * 1.5;
      physics.isGrounded = false;
      physics.currentPlatform = null;
    }

    this.spinAngle = 0;
    this.spinSpeed = Math.PI * 7.5;
    this.isActive = true;

    const label = speedRatio > 0.5 ? '🌀 Running Spin!' : '🌀 720° Spin!';
    if (physics.onAcrobaticAction) physics.onAcrobaticAction('spin', label);
  }

  update(dt, physics) {
    if (!this.isActive) return null;

    this.spinAngle += this.spinSpeed * dt;
    if (this.spinAngle >= this.spinTarget || physics.isGrounded) {
      this.spinAngle = 0;
      this.isActive = false;
    }

    return { rotYOffset: this.spinAngle };
  }

  reset() {
    this.spinAngle = 0;
    this.isActive = false;
  }
}
