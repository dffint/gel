import * as THREE from 'three';
import { BaseMove } from './base-move.js';

/**
 * StandMove: Pluggable acrobatic / expressive maneuver that lets the character
 * rear up onto its hind legs (like a curious cat or meerkat periscope stance).
 *
 * Provides:
 * - Dynamic vertical elongation (scaleYMultiplier) with slender volume conservation (scaleXZMultiplier)
 * - Arched back lean and curious head swivel look-around
 * - Quick-step 2-legged scamper waddle if moving horizontally while standing
 * - Ceiling clearance detection to prevent head clipping under low obstacles
 */
export class StandMove extends BaseMove {
  constructor(options = {}) {
    super('stand', options);
    this.standProgress = 0; // 0 = all fours / normal, 1 = fully upright on hind legs
    this.targetProgress = 0;
    this.standTime = 0;
    this.autoLowerTimer = 0;
    this.maxStandDuration = 3.6; // auto-lower after ~3.6s of standing idle
    this.scamperPhase = 0;
    this.headroomLimit = 1.0; // scale factor ceiling clamp
  }

  /**
   * Triggers or toggles the stand on hind legs stance.
   */
  trigger(physics, context = {}) {
    if (this.targetProgress > 0.5) {
      this.lower();
      if (physics?.onAcrobaticAction) {
        physics.onAcrobaticAction('stand', '🐾 Back on All Fours');
      }
    } else {
      this.standUp(physics, context);
      if (physics?.onAcrobaticAction) {
        physics.onAcrobaticAction('stand', '🐱 Curious Hind Legs!');
      }
    }
  }

  standUp(physics = null, context = {}) {
    this.isActive = true;
    this.targetProgress = 1.0;
    this.standTime = 0;
    this.autoLowerTimer = this.maxStandDuration;

    // Check ceiling clearance if physics and platforms provided
    if (physics) {
      this.checkCeilingHeadroom(physics, context.platforms || []);
    }
  }

  lower() {
    this.targetProgress = 0.0;
    this.autoLowerTimer = 0;
  }

  toggle(physics = null, context = {}) {
    this.trigger(physics, context);
  }

  checkCeilingHeadroom(physics, platforms = []) {
    this.headroomLimit = 1.0;
    const opts = physics.options || {};
    const baseH = opts.colliderHeight || 2.0;
    const maxStandScale = 1.36;
    const targetHeadY = physics.y + baseH * maxStandScale;

    for (const plat of platforms) {
      if (plat.isEntity) continue;
      const platMinX = plat.x - plat.width * 0.5;
      const platMaxX = plat.x + plat.width * 0.5;
      const platMinY = plat.y - plat.height * 0.5;

      const halfW = (opts.colliderWidth || 1.5) * 0.5;
      if (physics.x + halfW > platMinX && physics.x - halfW < platMaxX) {
        if (platMinY > physics.y + baseH * 0.8 && platMinY < targetHeadY) {
          // Low ceiling detected: limit progress so head touches but does not penetrate
          const availableH = Math.max(baseH, platMinY - physics.y - 0.05);
          const allowedRatio = availableH / baseH;
          const clampedScale = THREE.MathUtils.clamp(allowedRatio, 1.0, maxStandScale);
          this.headroomLimit = (clampedScale - 1.0) / (maxStandScale - 1.0);
        }
      }
    }
  }

  update(dt, physics, input = {}, context = {}) {
    // If airborne from a heavy fall or performing a flip/slam, smoothly lower
    if (!physics.isGrounded && Math.abs(physics.vy) > 4.5) {
      this.lower();
    }
    if (physics.repertoire?.flip?.isActive || physics.repertoire?.slam?.isActive) {
      this.lower();
    }

    // Auto-lower timer countdown if idle
    if (this.targetProgress > 0.5 && this.autoLowerTimer > 0) {
      this.autoLowerTimer -= dt;
      if (this.autoLowerTimer <= 0) {
        this.lower();
      }
    }

    // Smoothly transition standProgress toward targetProgress
    const speed = this.targetProgress > this.standProgress ? 5.2 : 6.0;
    this.standProgress += (this.targetProgress - this.standProgress) * Math.min(1.0, dt * speed);

    if (this.standProgress < 0.005 && this.targetProgress === 0) {
      this.standProgress = 0;
      this.isActive = false;
      return null;
    }

    this.isActive = true;
    this.standTime += dt;

    // Continuously check ceiling headroom against current platform surroundings
    if (context.platforms && context.platforms.length > 0) {
      this.checkCeilingHeadroom(physics, context.platforms);
    }

    // Apply headroom ceiling clamp
    const effectiveProgress = Math.min(this.standProgress, Math.max(0.0, this.headroomLimit));

    // 1. Vertical elongation: scaleY goes up to 1.36x
    const scaleYMultiplier = 1.0 + effectiveProgress * 0.36;
    // Slender torso volume preservation: scaleXZ narrows slightly (~0.86x)
    const scaleXZMultiplier = 1.0 / Math.sqrt(scaleYMultiplier);

    // 2. Arched back lean (slight negative rotX)
    const rotX = -0.07 * effectiveProgress;

    // 3. Curious head & body swivel (gazing left and right)
    const gazeSpeed = 2.8;
    const rotYOffset = Math.sin(this.standTime * gazeSpeed) * 0.16 * effectiveProgress;

    // 4. Two-legged scamper waddle if walking while standing
    let tiltZ = 0;
    let scamperHop = 0;
    const isMoving = Math.abs(physics.vx) > 0.35 || input.left || input.right;

    if (isMoving && effectiveProgress > 0.3) {
      this.scamperPhase += dt * 14.0;
      // High-frequency cute scamper tilt
      tiltZ = Math.sin(this.scamperPhase) * 0.08 * effectiveProgress;
      // Small foot-lifting scamper hop
      scamperHop = Math.abs(Math.sin(this.scamperPhase)) * 0.04 * effectiveProgress;
    } else {
      this.scamperPhase = 0;
    }

    return {
      scaleYMultiplier,
      scaleXZMultiplier,
      rotX,
      rotYOffset,
      tiltZ,
      offsetY: scamperHop
    };
  }

  reset() {
    this.isActive = false;
    this.standProgress = 0;
    this.targetProgress = 0;
    this.standTime = 0;
    this.autoLowerTimer = 0;
    this.headroomLimit = 1.0;
  }
}
