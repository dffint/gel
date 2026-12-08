import { BaseMove } from './base-move.js';

/**
 * Auto-Rotate Move: Turntable slow auto-rotation showcase.
 */
export class AutoRotateMove extends BaseMove {
  constructor(options = {}) {
    super('auto-rotate', options);
    this.speed = options.speed ?? 1.5;
    this.currentAngle = 0;
  }

  toggle() {
    this.isActive = !this.isActive;
    return this.isActive;
  }

  update(dt) {
    if (!this.isActive) return null;
    this.currentAngle += this.speed * dt;
    return {
      rotYOffset: this.currentAngle
    };
  }

  reset() {
    this.currentAngle = 0;
  }
}
