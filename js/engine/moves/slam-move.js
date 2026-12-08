import { BaseMove } from './base-move.js';

/**
 * Slam Move: Ground Pound Impact with camera shake.
 */
export class SlamMove extends BaseMove {
  constructor(options = {}) {
    super('slam', options);
    this.slamState = 'none'; // 'none' | 'stall' | 'descending'
    this.slamTimer = 0;
  }

  trigger(physics) {
    if (!physics.isGrounded) {
      this.slamState = 'stall';
      this.slamTimer = 0.12;
      physics.vy = 0;
      physics.vx = 0;
      physics.squash = 0.45;
      this.isActive = true;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('slam', '💥 Ground Pound!');
    } else {
      physics.vy = (physics.options.jumpVelocity || 7.0) * 0.75;
      physics.isGrounded = false;
      this.slamState = 'stall';
      this.slamTimer = 0.18;
      this.isActive = true;
      if (physics.onAcrobaticAction) physics.onAcrobaticAction('slam', '💥 Super Slam!');
    }
  }

  update(dt, physics) {
    if (!this.isActive) return null;

    if (this.slamState === 'stall') {
      physics.vy = 0;
      physics.vx = 0;
      this.slamTimer -= dt;
      if (this.slamTimer <= 0) {
        this.slamState = 'descending';
        physics.vy = -26.0; // High speed downward slam
      }
    } else if (this.slamState === 'descending') {
      physics.vy -= 40.0 * dt;
      if (physics.isGrounded) {
        this.slamState = 'none';
        this.isActive = false;
        physics.squash = -0.58;
        physics.squashVel = 7.0;
        if (physics.onCameraShake) physics.onCameraShake(0.35);
      }
    }

    return null;
  }

  reset() {
    this.slamState = 'none';
    this.slamTimer = 0;
    this.isActive = false;
  }
}
