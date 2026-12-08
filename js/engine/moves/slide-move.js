import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * Slide Move: Smooth platformer acceleration, skidding, and horizontal velocity.
 */
export class SlideMove extends BaseMove {
  constructor(options = {}) {
    super('slide', options);
    this.acceleration = options.acceleration ?? 28.0;
    this.friction = options.friction ?? 18.0;
    this.maxSpeed = options.moveSpeed ?? 4.8;
  }

  update(dt, physics, input) {
    let moveInput = 0;
    if (input.left) moveInput -= 1;
    if (input.right) moveInput += 1;

    if (moveInput !== 0) {
      physics.facing = moveInput > 0 ? 1 : -1;
      physics.updateTargetRotation();
      physics.vx += moveInput * this.acceleration * dt;
      physics.vx = THREE.MathUtils.clamp(physics.vx, -this.maxSpeed, this.maxSpeed);
      physics.walkPhase += dt * 10.0;
      this.isActive = true;
    } else {
      if (physics.vx > 0) {
        physics.vx = Math.max(0, physics.vx - this.friction * dt);
      } else if (physics.vx < 0) {
        physics.vx = Math.min(0, physics.vx + this.friction * dt);
      }
      if (Math.abs(physics.vx) < 0.01) {
        physics.vx = 0;
        this.isActive = false;
      }
    }

    return null;
  }
}
