import * as THREE from 'three';
import { MoveRepertoire } from './moves/move-repertoire.js';

/**
 * 2.5D Platformer & Squash-and-Stretch Vinyl Bounce Controller
 * Coordinates physics, platform collisions, harmonic springs, and pluggable MoveRepertoire.
 */
export class BouncePhysicsController {
  constructor(options = {}) {
    this.options = Object.assign({
      gravity: 18.0,
      jumpVelocity: 7.0,
      runJumpBoost: 0.22,
      moveSpeed: 4.8,
      acceleration: 28.0,
      friction: 18.0,
      bounceStiffness: 150,
      bounceDamping: 11,
      landingSquash: -0.38,
      landingSquashVel: 4.2,
      colliderWidth: 0.8,
      colliderHeight: 1.05
    }, options);

    // Position and movement
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 = right, -1 = left
    this.naturalFacing = 'right'; // 'right' or 'left' (from sidecar)
    this.targetRotationY = 0;
    this.currentRotationY = 0;

    // Squash & stretch harmonic spring state
    this.squash = 0;
    this.squashVel = 0;
    this.scaleY = 1;
    this.scaleXZ = 1;

    // Platform & ground state
    this.isGrounded = false;
    this.currentPlatform = null;
    this.walkPhase = 0;

    // Visual tilt
    this.tiltZ = 0;

    // Pluggable Move Repertoire
    this.repertoire = new MoveRepertoire(this.options);
    this.moveOffsets = {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      rotX: 0,
      rotYOffset: 0,
      rotZ: 0,
      tiltZ: 0
    };

    // Acrobatic & camera callbacks
    this.onCameraShake = null;
    this.onAcrobaticAction = null;
    this._activeMesh = null;
  }

  applySidecarConfig(sidecar, heroConfig = {}) {
    if (sidecar?.physics) {
      Object.assign(this.options, sidecar.physics);
    }
    if (sidecar?.collider?.size) {
      this.options.colliderWidth = sidecar.collider.size[0];
      this.options.colliderHeight = sidecar.collider.size[1];
    }
    this.options.mass = heroConfig?.mass || sidecar?.physics?.mass || (heroConfig?.id === 'ellie' ? 3.4 : 1.0);
    this.baseScale = heroConfig?.scale ? [...heroConfig.scale] : [1, 1, 1];

    this.naturalFacing = sidecar?.naturalFacing ||
                         sidecar?.orientation?.naturalFacing ||
                         heroConfig?.naturalFacing ||
                         'right';

    if (sidecar?.physics?.centerOfGravity) {
      this.options.centerOfGravity = sidecar.physics.centerOfGravity;
    } else if (heroConfig?.centerOfGravity) {
      this.options.centerOfGravity = heroConfig.centerOfGravity;
    }

    if (sidecar?.locomotion) {
      this.repertoire.setLocomotion(sidecar.locomotion, this._activeMesh);
    }

    this.updateTargetRotation();
    this.currentRotationY = this.targetRotationY;
  }

  updateTargetRotation() {
    if (this.naturalFacing === 'left') {
      this.targetRotationY = this.facing > 0 ? Math.PI : 0;
    } else {
      this.targetRotationY = this.facing > 0 ? 0 : Math.PI;
    }
  }

  triggerBounce(context = {}) {
    this.repertoire.trigger('jump', this, context);
  }

  triggerSpin(context = {}) {
    this.repertoire.trigger('spin', this, context);
  }

  triggerFlip(context = {}) {
    this.repertoire.trigger('flip', this, context);
  }

  triggerSlam(context = {}) {
    this.repertoire.trigger('slam', this, context);
  }

  toggleAutoRotate() {
    const active = this.repertoire.autoRotate.toggle();
    if (this.onAcrobaticAction) {
      this.onAcrobaticAction('turntable', active ? '🔄 Turntable: ON' : '⏸️ Turntable: OFF');
    }
    return active;
  }

  setLocomotion(mode) {
    this.repertoire.setLocomotion(mode, this._activeMesh);
    if (this.onAcrobaticAction) {
      this.onAcrobaticAction('locomotion', `🚶 Mode: ${mode}`);
    }
  }

  toggleLocomotion() {
    const next = this.repertoire.locomotionMode === 'slide' ? 'waddle' : 'slide';
    this.setLocomotion(next);
    return next;
  }

  update(dt, input, platforms = [], extraContext = {}) {
    this._lastInput = input;
    const opts = this.options;
    const prevX = this.x;

    // 1. Update Move Repertoire (handles horizontal velocity, waddle, acrobatic offsets)
    this.moveOffsets = this.repertoire.update(dt, this, input, {
      mesh: extraContext.mesh || this._activeMesh,
      platforms,
      ...extraContext
    }) || this.moveOffsets;

    // Apply horizontal translation
    this.x += this.vx * dt;

    const halfW = opts.colliderWidth * 0.5;
    const playerHeight = opts.colliderHeight;

    // 2. Horizontal Wall Collisions against Static Platforms
    for (const plat of platforms) {
      if (plat.isEntity) continue;
      if (this.isGrounded && this.currentPlatform === plat) continue;

      const platMinX = plat.x - plat.width * 0.5;
      const platMaxX = plat.x + plat.width * 0.5;
      const platTopY = plat.y + plat.height * 0.5;
      const platMinY = plat.y - plat.height * 0.5;

      const feetY = this.y;
      const headY = this.y + playerHeight;
      const vertOverlap = (feetY < platTopY - 0.08) && (headY > platMinY + 0.08);

      if (vertOverlap) {
        if (this.vx > 0) {
          if (prevX + halfW <= platMinX + 0.15 && this.x + halfW >= platMinX && this.x - halfW < platMaxX) {
            this.x = platMinX - halfW;
            this.vx = 0;
          }
        } else if (this.vx < 0) {
          if (prevX - halfW >= platMaxX - 0.15 && this.x - halfW <= platMaxX && this.x + halfW > platMinX) {
            this.x = platMaxX + halfW;
            this.vx = 0;
          }
        }

        const overlapLeft = (this.x + halfW) - platMinX;
        const overlapRight = platMaxX - (this.x - halfW);
        if (overlapLeft > 0 && overlapRight > 0) {
          if (overlapLeft < overlapRight && overlapLeft < halfW + 0.15 && this.vx >= 0) {
            this.x = platMinX - halfW;
            this.vx = 0;
          } else if (overlapRight < overlapLeft && overlapRight < halfW + 0.15 && this.vx <= 0) {
            this.x = platMaxX + halfW;
            this.vx = 0;
          }
        }
      }
    }

    // 3. Smooth Facing Rotation
    let rotDiff = this.targetRotationY - this.currentRotationY;
    while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
    while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    this.currentRotationY += rotDiff * Math.min(1.0, dt * 14.0);

    // Running tilt
    const targetTilt = -this.vx * 0.04;
    this.tiltZ += (targetTilt - this.tiltZ) * Math.min(1.0, dt * 12.0);

    // 4. Vertical Physics (Gravity & Slam state)
    if (this.repertoire.slam.isActive && this.repertoire.slam.slamState === 'stall') {
      // Stalling in mid-air
    } else {
      this.vy -= opts.gravity * dt;
    }

    const prevY = this.y;
    this.y += this.vy * dt;

    // 5. Ceiling Underside Collision (Bonk head)
    if (this.vy > 0) {
      for (const plat of platforms) {
        if (plat.isEntity) continue;

        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platMinY = plat.y - plat.height * 0.5;

        if (this.x + halfW * 0.85 > platMinX && this.x - halfW * 0.85 < platMaxX) {
          const headY = this.y + playerHeight;
          const prevHeadY = prevY + playerHeight;

          if (prevHeadY <= platMinY + 0.18 && headY >= platMinY) {
            this.y = platMinY - playerHeight;
            this.vy = -1.8;
            this.squash = -0.22;
            this.squashVel = 5.0;
            if (this.onCameraShake) this.onCameraShake(0.08);
            if (this.onAcrobaticAction) this.onAcrobaticAction('bonk', '💥 Bonk!');
            break;
          }
        }
      }
    }

    // 6. Platform Collisions (Landing on Top Surface)
    let landed = false;
    const footY = this.y;
    const prevFootY = prevY;

    if (this.vy <= 0) {
      for (const plat of platforms) {
        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platTopY = plat.y + plat.height * 0.5;

        const hTol = plat.isEntity ? halfW * 0.45 : halfW * 0.85;

        if (this.x + hTol > platMinX && this.x - hTol < platMaxX) {
          if (prevFootY >= platTopY - 0.22 && footY <= platTopY) {
            this.y = platTopY;
            this.vy = 0;
            landed = true;
            this.currentPlatform = plat;

            if (!this.isGrounded) {
              if (plat.isEntity && plat.entity) {
                plat.entity.onLandedOn(this);
              }

              if (this.repertoire.slam.isActive) {
                this.squash = -0.58;
                this.squashVel = 7.0;
                if (this.onCameraShake) this.onCameraShake(0.35);
              } else if (this.repertoire.flip.isActive) {
                this.squash = opts.landingSquash * 1.25;
                this.squashVel = opts.landingSquashVel * 1.25;
              } else if (this.repertoire.spin.isActive) {
                this.squash = opts.landingSquash * 1.2;
                this.squashVel = opts.landingSquashVel * 1.2;
              } else {
                this.squash = opts.landingSquash;
                this.squashVel = opts.landingSquashVel;
              }
            }
            break;
          }
        }
      }
    }

    this.isGrounded = landed;
    if (!landed) {
      this.currentPlatform = null;
    }

    // World floor boundary reset
    if (this.y < -5.0) {
      this.x = 0;
      this.y = 0.1;
      this.vy = 0;
      this.vx = 0;
      this.triggerBounce();
    }

    // 7. Spring Harmonic Squash & Stretch
    if (!this.isGrounded) {
      const airSquashTarget = THREE.MathUtils.clamp(this.vy * 0.04, -0.25, 0.3);
      this.squash += (airSquashTarget - this.squash) * dt * 8.0;
    } else {
      let moveInput = 0;
      if (input.left) moveInput -= 1;
      if (input.right) moveInput += 1;

      const idleTarget = (moveInput !== 0)
        ? Math.sin(this.walkPhase) * 0.08
        : Math.sin(performance.now() * 0.005) * 0.035;

      const springForce = (idleTarget - this.squash) * opts.bounceStiffness - this.squashVel * opts.bounceDamping;
      this.squashVel += springForce * dt;
      this.squash += this.squashVel * dt;
    }

    // Volume preservation: scaleY * scaleXZ^2 ≈ 1
    this.scaleY = THREE.MathUtils.clamp(1 + this.squash, 0.55, 1.55);
    this.scaleXZ = 1 / Math.sqrt(this.scaleY);
  }

  applyTransformToMesh(mesh) {
    if (!mesh) return;
    this._activeMesh = mesh;

    const off = this.moveOffsets || {};
    const posX = this.x + (off.offsetX || 0);
    const posY = this.y + (off.offsetY || 0);
    const posZ = this.z + (off.offsetZ || 0);

    const rotX = off.rotX || 0;
    const rotY = this.currentRotationY + (off.rotYOffset || 0);
    const rotZ = this.tiltZ + (off.rotZ || 0) + (off.tiltZ || 0);

    mesh.position.set(posX, posY, posZ);
    mesh.rotation.set(rotX, rotY, rotZ);

    const baseSx = this.baseScale ? this.baseScale[0] : (mesh.userData?.baseScale?.x || 1);
    const baseSy = this.baseScale ? this.baseScale[1] : (mesh.userData?.baseScale?.y || 1);
    const baseSz = this.baseScale ? this.baseScale[2] : (mesh.userData?.baseScale?.z || 1);
    mesh.scale.set(baseSx * this.scaleXZ, baseSy * this.scaleY, baseSz * this.scaleXZ);
  }
}
