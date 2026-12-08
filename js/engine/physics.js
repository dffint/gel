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
      colliderWidth: 1.5,
      colliderHeight: 2.3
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

  applySidecarConfig(sidecar, heroConfig = {}, mesh = null) {
    if (mesh) {
      this._activeMesh = mesh;
    }

    if (sidecar?.physics) {
      Object.assign(this.options, sidecar.physics);
    }

    this.options.mass = heroConfig?.mass || sidecar?.physics?.mass || (heroConfig?.id === 'ellie' ? 3.4 : 1.0);
    this.baseScale = heroConfig?.scale ? [...heroConfig.scale] : [1, 1, 1];

    const targetMesh = mesh || this._activeMesh;
    const origSize = targetMesh?.userData?.originalSize || (targetMesh?.children?.[0]?.userData?.originalSize);
    const scaleX = Math.abs(this.baseScale[0]);
    const scaleY = Math.abs(this.baseScale[1]);

    const geomW = origSize ? origSize.x * scaleX * 0.98 : 2.3;
    const geomH = origSize ? origSize.y * scaleY * 0.98 : 2.32;

    let colW = sidecar?.collider?.size?.[0] ? sidecar.collider.size[0] * scaleX : null;
    let colH = sidecar?.collider?.size?.[1] ? sidecar.collider.size[1] * scaleY : null;

    if (!colW || (origSize && colW < geomW * 0.85)) {
      colW = geomW;
    }
    if (!colH || (origSize && colH < geomH * 0.85)) {
      colH = geomH;
    }

    this.options.colliderWidth = colW;
    this.options.colliderHeight = colH;

    this.naturalFacing = sidecar?.naturalFacing ||
                         sidecar?.orientation?.naturalFacing ||
                         heroConfig?.naturalFacing ||
                         'right';

    if (sidecar?.physics?.centerOfGravity) {
      this.options.centerOfGravity = sidecar.physics.centerOfGravity;
    } else if (heroConfig?.centerOfGravity) {
      this.options.centerOfGravity = heroConfig.centerOfGravity;
    } else if (targetMesh?.userData?.centerOfGravity) {
      this.options.centerOfGravity = targetMesh.userData.centerOfGravity;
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

  triggerStand(context = {}) {
    this.repertoire.trigger('stand', this, context);
  }

  toggleStand(context = {}) {
    this.repertoire.trigger('stand', this, context);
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
    const effectiveScaleY = Math.max(1.0, (this.scaleY || 1.0) * (this.moveOffsets?.scaleYMultiplier || 1.0));
    const playerHeight = opts.colliderHeight * effectiveScaleY;

    // 2. Horizontal Wall Collisions against Static Platforms & Kinetic Seesaws
    for (const plat of platforms) {
      if (plat.isEntity) continue;
      if (this.isGrounded && this.currentPlatform === plat) continue;

      // Seesaw horizontal blocking (End caps & sloping ceiling wedges)
      if (plat.isSeesaw && plat.seesaw) {
        const seesaw = plat.seesaw;
        const minX = seesaw.getMinX();
        const maxX = seesaw.getMaxX();

        if (this.x + halfW > minX && this.x - halfW < maxX) {
          const evalX = Math.max(minX, Math.min(maxX, this.x));
          const beamTopY = seesaw.getSurfaceY(evalX);
          const beamBottomY = seesaw.getBottomSurfaceY(evalX);

          const feetY = this.y;
          const headY = this.y + playerHeight;
          const vertOverlap = (feetY < beamTopY - 0.08) && (headY > beamBottomY + 0.06);

          if (vertOverlap) {
            const cameFromLeft = prevX + halfW <= minX + 0.25 || (this.vx > 0 && prevX < minX);
            const cameFromRight = prevX - halfW >= maxX - 0.25 || (this.vx < 0 && prevX > maxX);

            if (cameFromLeft) {
              this.x = minX - halfW;
              if (this.vx > 0) this.vx = 0;
            } else if (cameFromRight) {
              this.x = maxX + halfW;
              if (this.vx < 0) this.vx = 0;
            } else if (feetY < beamBottomY && headY > beamBottomY) {
              // Underneath beam: moving into a descending sloping ceiling wedge stops horizontal progress
              if (seesaw.angle > 0 && this.vx < 0) {
                this.x = prevX;
                this.vx = 0;
              } else if (seesaw.angle < 0 && this.vx > 0) {
                this.x = prevX;
                this.vx = 0;
              }
            }
          }
        }
        continue;
      }

      const platMinX = plat.x - plat.width * 0.5;
      const platMaxX = plat.x + plat.width * 0.5;
      const platTopY = plat.y + plat.height * 0.5;
      const platMinY = plat.y - plat.height * 0.5;

      const feetY = this.y;
      const headY = this.y + playerHeight;
      const vertOverlap = (feetY < platTopY - 0.06) && (headY > platMinY + 0.06);

      if (vertOverlap) {
        const overlapLeft = (this.x + halfW) - platMinX;
        const overlapRight = platMaxX - (this.x - halfW);

        if (overlapLeft > 0 && overlapRight > 0) {
          const cameFromLeft = prevX + halfW <= platMinX + 0.25 || (this.vx > 0 && prevX < plat.x);
          const cameFromRight = prevX - halfW >= platMaxX - 0.25 || (this.vx < 0 && prevX > plat.x);

          if (cameFromLeft) {
            this.x = platMinX - halfW;
            if (this.vx > 0) this.vx = 0;
          } else if (cameFromRight) {
            this.x = platMaxX + halfW;
            if (this.vx < 0) this.vx = 0;
          } else if (overlapLeft < overlapRight) {
            this.x = platMinX - halfW;
            if (this.vx > 0) this.vx = 0;
          } else {
            this.x = platMaxX + halfW;
            if (this.vx < 0) this.vx = 0;
          }
        }
      }
    }

    // 3. Smooth Facing Rotation
    let rotDiff = this.targetRotationY - this.currentRotationY;
    while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
    while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    this.currentRotationY += rotDiff * Math.min(1.0, dt * 14.0);

    // Running tilt & slope tilt (character aligns with seesaw slope while grounded)
    const slopeTilt = (this.isGrounded && this.currentPlatform?.isSeesaw && this.currentPlatform.seesaw)
      ? this.currentPlatform.seesaw.angle
      : 0;
    const targetTilt = slopeTilt - this.vx * 0.04;
    this.tiltZ += (targetTilt - this.tiltZ) * Math.min(1.0, dt * 14.0);

    // 4. Vertical Physics (Gravity & Slam state)
    if (this.repertoire.slam.isActive && this.repertoire.slam.slamState === 'stall') {
      // Stalling in mid-air
    } else {
      this.vy -= opts.gravity * dt;
    }

    const prevY = this.y;
    this.y += this.vy * dt;

    // 5. Ceiling Underside Collision (Bonk head against solid platforms or seesaw underside)
    if (this.vy > 0) {
      for (const plat of platforms) {
        if (plat.isEntity) continue;

        // Kinetic Seesaw Underside Collision
        if (plat.isSeesaw && plat.seesaw) {
          const seesaw = plat.seesaw;
          const minX = seesaw.getMinX();
          const maxX = seesaw.getMaxX();

          if (this.x + halfW * 0.75 > minX && this.x - halfW * 0.75 < maxX) {
            const evalX = Math.max(minX, Math.min(maxX, this.x));
            const beamBottomY = seesaw.getBottomSurfaceY(evalX);
            const beamTopY = seesaw.getSurfaceY(evalX);
            const headY = this.y + playerHeight;
            const prevHeadY = prevY + playerHeight;
            const sweepSpeed = Math.max(0.24, this.vy * dt * 1.5);

            if ((prevHeadY <= beamBottomY + sweepSpeed || this.y < beamBottomY) && headY >= beamBottomY && this.y < beamTopY - 0.05) {
              this.y = beamBottomY - playerHeight;
              const bonkVy = this.vy;
              this.vy = -Math.max(2.2, Math.abs(this.vy) * 0.4);
              this.squash = -0.25;
              this.squashVel = 5.2;

              // Deliver realistic upward angular impulse to seesaw beam
              if (typeof seesaw.onUndersideImpact === 'function') {
                const mass = opts.mass || 1.0;
                seesaw.onUndersideImpact(this.x, mass, bonkVy);
              }

              if (this.onCameraShake) this.onCameraShake(0.08);
              if (this.onAcrobaticAction) this.onAcrobaticAction('bonk', '💥 Bonk!');
              break;
            }
          }
          continue;
        }

        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platMinY = plat.y - plat.height * 0.5;
        const platTopY = plat.y + plat.height * 0.5;

        if (this.x + halfW * 0.75 > platMinX && this.x - halfW * 0.75 < platMaxX) {
          const headY = this.y + playerHeight;
          const prevHeadY = prevY + playerHeight;
          const sweepSpeed = Math.max(0.24, this.vy * dt * 1.5);

          if (prevHeadY <= platMinY + sweepSpeed && headY >= platMinY && this.y < platTopY - 0.1) {
            this.y = platMinY - playerHeight;
            this.vy = -Math.max(2.2, Math.abs(this.vy) * 0.4);
            this.squash = -0.25;
            this.squashVel = 5.2;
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
      // If already grounded on a kinetic seesaw, keep glued to tilted surface while within beam span
      if (this.isGrounded && this.currentPlatform?.isSeesaw && this.currentPlatform.seesaw) {
        const seesaw = this.currentPlatform.seesaw;
        if (seesaw.isWithinBounds(this.x)) {
          this.y = seesaw.getSurfaceY(this.x);
          this.vy = 0;
          landed = true;
        } else {
          this.currentPlatform = null;
        }
      }

      if (!landed) {
        for (const plat of platforms) {
          let platMinX, platMaxX, platTopY, platMinY;
          if (plat.isSeesaw && plat.seesaw) {
            platMinX = plat.seesaw.getMinX();
            platMaxX = plat.seesaw.getMaxX();
            platTopY = plat.seesaw.getSurfaceY(this.x);
            platMinY = plat.seesaw.getBottomSurfaceY(this.x);
          } else {
            platMinX = plat.x - plat.width * 0.5;
            platMaxX = plat.x + plat.width * 0.5;
            platTopY = plat.y + plat.height * 0.5;
            platMinY = plat.y - plat.height * 0.5;
          }

          const hTol = plat.isEntity ? halfW * 0.45 : halfW * 0.85;

          if (this.x + hTol > platMinX && this.x - hTol < platMaxX) {
            const fallSweep = Math.max(0.24, -this.vy * dt * 1.5);
            if (prevFootY >= platTopY - fallSweep && footY <= platTopY && footY >= platMinY - 0.25) {
              this.y = platTopY;
              const impactVy = this.vy;
              this.vy = 0;
              landed = true;
              this.currentPlatform = plat;

              if (!this.isGrounded) {
                if (plat.isEntity && plat.entity) {
                  plat.entity.onLandedOn(this);
                }
                if (plat.isSeesaw && plat.seesaw) {
                  plat.seesaw.onEntityLanded(this.x, opts.mass || 1.0, impactVy, true, this);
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

    // Dynamically harmonize collider bounds with loaded mesh metrics
    const origSize = mesh.userData?.originalSize || (mesh.children?.[0]?.userData?.originalSize);
    if (origSize) {
      const scaleX = this.baseScale ? Math.abs(this.baseScale[0]) : (mesh.userData?.baseScale?.x || 1);
      const scaleY = this.baseScale ? Math.abs(this.baseScale[1]) : (mesh.userData?.baseScale?.y || 1);
      const minExpectedH = origSize.y * scaleY * 0.85;
      const minExpectedW = origSize.x * scaleX * 0.85;
      if (this.options.colliderHeight < minExpectedH) {
        this.options.colliderHeight = origSize.y * scaleY * 0.98;
      }
      if (this.options.colliderWidth < minExpectedW) {
        this.options.colliderWidth = origSize.x * scaleX * 0.98;
      }
    }

    const off = this.moveOffsets || {};
    const posX = this.x + (off.offsetX || 0);
    const posY = this.y + (off.offsetY || 0);
    const posZ = this.z + (off.offsetZ || 0);

    const rotX = off.rotX || 0;
    const rotY = this.currentRotationY + (off.rotYOffset || 0);
    const rotZ = this.tiltZ + (off.rotZ || 0) + (off.tiltZ || 0);

    mesh.rotation.order = 'ZYX';
    mesh.position.set(posX, posY, posZ);
    mesh.rotation.set(rotX, rotY, rotZ, 'ZYX');

    const scaleYMult = off.scaleYMultiplier || 1.0;
    const scaleXZMult = off.scaleXZMultiplier || 1.0;

    const baseSx = this.baseScale ? this.baseScale[0] : (mesh.userData?.baseScale?.x || 1);
    const baseSy = this.baseScale ? this.baseScale[1] : (mesh.userData?.baseScale?.y || 1);
    const baseSz = this.baseScale ? this.baseScale[2] : (mesh.userData?.baseScale?.z || 1);
    mesh.scale.set(baseSx * this.scaleXZ * scaleXZMult, baseSy * this.scaleY * scaleYMult, baseSz * this.scaleXZ * scaleXZMult);
  }
}
