import * as THREE from 'three';

/**
 * DynamicEntity represents an interactive 3D GLB entity that participates
 * in 2.5D solid physics: stacking, pushing, gravity, and squishy impact response.
 */
export class DynamicEntity {
  constructor(config, mesh) {
    this.id = config.id || `ent_${Math.random().toString(36).substr(2, 6)}`;
    this.name = config.name || config.id || 'Entity';
    this.mesh = mesh;
    this.role = config.role || 'npc';

    // Initial position
    const pos = config.position || [0, 0, 0];
    this.x = pos[0];
    this.y = pos[1];
    this.z = pos[2] || 0;
    this.prevX = this.x;
    this.prevY = this.y;
    this.deltaX = 0;
    this.deltaY = 0;

    // Velocities
    this.vx = 0;
    this.vy = 0;

    // Physical bounds derived from originalSize and scale
    const origSize = mesh.userData?.originalSize || (mesh.children?.[0]?.userData?.originalSize) || new THREE.Vector3(2.2, 2.35, 0.6);
    const scale = mesh.scale || new THREE.Vector3(1, 1, 1);
    this.baseScale = new THREE.Vector3(scale.x, scale.y, scale.z);

    const calcW = origSize.x * Math.abs(scale.x) * 0.98;
    const calcH = origSize.y * Math.abs(scale.y) * 0.98;

    let w = config.colliderWidth || config.width;
    let h = config.colliderHeight || config.height;

    // Guard against legacy undersized collider bounds (< 85% of actual model dimensions)
    if (!w || (origSize.x > 1.0 && w < calcW * 0.85)) {
      w = calcW;
    }
    if (!h || (origSize.y > 1.0 && h < calcH * 0.85)) {
      h = calcH;
    }

    this.width = w;
    this.height = h;
    this.halfW = this.width * 0.5;

    // Physics attributes
    this.mass = config.mass || 1.0; // Elephant = 3.2, Cat = 0.8, Crate = 1.1
    this.pushable = config.pushable !== false;
    this.solid = config.solid !== false;
    this.isGrounded = false;
    this.currentPlatform = null;

    // Tactile squash-and-stretch
    this.squash = 0;
    this.squashVel = 0;
    this.scaleXZ = 1;
    this.scaleY = 1;
    this.tiltZ = 0;
    this.walkTiltZ = 0;
    this.pushCooldown = 0;

    // Idle animation phase
    this.idlePhase = Math.random() * Math.PI * 2;
    this.behavior = config.behavior || 'idle_bob';
    this.facing = config.facing || 1;
    this.naturalFacing = config.naturalFacing || (
      config.source?.includes('mrmeow') ? 'left' :
      config.source?.includes('ellie') ? 'left' :
      config.source?.includes('inky') ? 'right' : null
    );

    const bType = typeof this.behavior === 'string' ? this.behavior : (this.behavior.type || 'idle_bob');
    this.behaviorType = bType;

    // Sentry / Patrol configuration
    const bObj = typeof this.behavior === 'object' ? this.behavior : {};
    this.sentrySpeed = bObj.speed !== undefined ? bObj.speed : 1.5;
    this.sentryMinX = bObj.minX !== undefined ? bObj.minX : -Infinity;
    this.sentryMaxX = bObj.maxX !== undefined ? bObj.maxX : Infinity;
    this.sentryTurnAtLedges = bObj.turnAtLedges !== false;
    this.sentryPauseAtEnds = bObj.pauseAtEnds !== undefined ? bObj.pauseAtEnds : 1.2;
    this.sentryAlertDistance = bObj.alertDistance !== undefined ? bObj.alertDistance : 3.5;
    this.sentryAlertAction = bObj.alertAction || 'curious_stand';

    // Sentry runtime state
    this.sentryState = 'patrol_walk'; // 'patrol_walk' | 'patrol_pause' | 'alert'
    this.sentryPauseTimer = 0;
    this.walkPhase = Math.random() * Math.PI * 2;
    this.stuckTimer = 0;

    // Base rotations
    this.baseRotX = (mesh && mesh.rotation) ? mesh.rotation.x : 0;
    this.baseRotY = (mesh && mesh.rotation) ? mesh.rotation.y : 0;

    // Curious Stand on Hind Legs behavior state
    this.standProgress = 0; // 0 = normal 4-legs, 1 = upright hind legs
    this.targetStandProgress = 0;
    this.standTimer = 2.5 + Math.random() * 3.5;
    this.standDuration = 0;
    this.standGazePhase = Math.random() * Math.PI * 2;
    this.rotYOffset = 0;
    this.rotXOffset = 0;

    // Follower / Buddy configuration
    this.followerTargetDistance = bObj.targetDistance !== undefined ? bObj.targetDistance : 2.2;
    this.followerStopDistance = bObj.stopDistance !== undefined ? bObj.stopDistance : 1.4;
    this.followerWalkSpeed = bObj.walkSpeed !== undefined ? bObj.walkSpeed : 2.2;
    this.followerSprintSpeed = bObj.sprintSpeed !== undefined ? bObj.sprintSpeed : 4.0;
    this.followerSprintDistance = bObj.sprintDistance !== undefined ? bObj.sprintDistance : 4.8;
    this.followerJumpStrength = bObj.jumpStrength !== undefined ? bObj.jumpStrength : 10.5;
    this.followerCanJump = bObj.canJump !== false;
    this.followerMimicTricks = bObj.mimicTricks !== false;

    // Follower runtime state
    this.followerState = 'idle'; // 'idle' | 'walk' | 'sprint' | 'mimic'
    this.jumpCooldown = 0;
    this.mimicSpinTimer = 0;
    this.mimicSpinProgress = 0;
    this.prevPlayerSlam = false;

    // Weight bearing / Stacking rider state
    this.hasRider = false;
    this.prevHasRider = false;
  }

  onLandedOn(lander) {
    // Drop down immediately if standing on hind legs
    this.targetStandProgress = 0;
    this.standTimer = 3.5 + Math.random() * 2.0;

    // Dynamic squish when a character lands on top
    const isSlam = lander?.acrobaticMode === 'slam' || lander?.repertoire?.slam?.isActive;
    const landerMass = lander?.mass || lander?.options?.mass || 1.0;
    const massRatio = THREE.MathUtils.clamp(landerMass / Math.max(0.6, this.mass), 0.7, 1.6);
    const impactFactor = isSlam ? 2.0 : massRatio;

    this.squash = Math.max(-0.32, -0.22 * impactFactor);
    this.squashVel = -4.2 * impactFactor;

    if (this.behaviorType === 'sentry' || this.behaviorType === 'patrol') {
      this.sentryState = 'patrol_walk';
    }
  }

  onPushed(direction, pushSpeed) {
    // Drop down to all fours immediately when shoved
    this.targetStandProgress = 0;
    this.standTimer = 4.0 + Math.random() * 3.0;

    // Impart push velocity
    this.vx = pushSpeed * direction;
    this.facing = direction;

    // Compressive braced posture on initial shove with debounce (never stretch tall)
    if (this.pushCooldown <= 0) {
      this.pushCooldown = 0.28;
      this.tiltZ = -direction * 0.12;
      if (this.squash > -0.06) {
        this.squash = -0.05;
        this.squashVel = -0.8;
      }
    }
    if (this.behaviorType === 'sentry' || this.behaviorType === 'patrol') {
      this.sentryState = 'patrol_walk';
    }
  }

  getPlatformCollider() {
    // Returns platform representation so characters can stand on top of this entity
    const effectiveH = this.height * Math.max(1.0, this.scaleY);
    return {
      id: `plat_${this.id}`,
      x: this.x,
      y: this.y + effectiveH * 0.5,
      width: this.width * 0.88,
      height: effectiveH,
      isEntity: true,
      entity: this
    };
  }

  update(dt, platforms = [], allEntities = [], gravity = 28.0, friction = 22.0, playerPhysics = null) {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevHasRider = this.hasRider;
    this.hasRider = false;

    // Autonomous behavior updates (Sentry patrol, alert, curious stand)
    this.updateBehavior(dt, platforms, playerPhysics);

    // 1. Horizontal movement & friction
    this.x += this.vx * dt;
    const isMotorDriven = (this.behaviorType === 'sentry' || this.behaviorType === 'patrol' ||
      ((this.behaviorType === 'follower' || this.behaviorType === 'buddy') && (this.followerState === 'walk' || this.followerState === 'sprint')));

    if (this.pushCooldown > 0 || !isMotorDriven) {
      if (this.vx > 0) {
        this.vx = Math.max(0, this.vx - friction * dt);
      } else if (this.vx < 0) {
        this.vx = Math.min(0, this.vx + friction * dt);
      }
    }

    // Horizontal wall collisions against static platforms & kinetic seesaws
    for (const plat of platforms) {
      if (plat.isEntity || plat.entity === this) continue;
      if (this.currentPlatform === plat) continue;

      // Seesaw horizontal blocking (End caps & sloping ceiling wedges)
      if (plat.isSeesaw && plat.seesaw) {
        const seesaw = plat.seesaw;
        const minX = seesaw.getMinX();
        const maxX = seesaw.getMaxX();

        if (this.x + this.halfW > minX && this.x - this.halfW < maxX) {
          const evalX = Math.max(minX, Math.min(maxX, this.x));
          const beamTopY = seesaw.getSurfaceY(evalX);
          const beamBottomY = seesaw.getBottomSurfaceY(evalX);

          const feetY = this.y;
          const effectiveH = this.height * Math.max(1.0, this.scaleY);
          const headY = this.y + effectiveH;
          const vertOverlap = (feetY < beamTopY - 0.08) && (headY > beamBottomY + 0.06);

          if (vertOverlap) {
            const cameFromLeft = this.prevX + this.halfW <= minX + 0.25 || (this.vx > 0 && this.prevX < minX);
            const cameFromRight = this.prevX - this.halfW >= maxX - 0.25 || (this.vx < 0 && this.prevX > maxX);

            if (cameFromLeft) {
              this.x = minX - this.halfW;
              if (this.vx > 0) this.vx = 0;
            } else if (cameFromRight) {
              this.x = maxX + this.halfW;
              if (this.vx < 0) this.vx = 0;
            } else if (feetY < beamBottomY && headY > beamBottomY) {
              // Underneath beam: moving into a descending sloping ceiling wedge stops horizontal progress
              if (seesaw.angle > 0 && this.vx < 0) {
                this.x = this.prevX;
                this.vx = 0;
              } else if (seesaw.angle < 0 && this.vx > 0) {
                this.x = this.prevX;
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

      const effectiveH = this.height * Math.max(1.0, this.scaleY);
      const vertOverlap = (this.y < platTopY - 0.08) && (this.y + effectiveH > platMinY + 0.08);
      if (vertOverlap) {
        const overlapLeft = (this.x + this.halfW) - platMinX;
        const overlapRight = platMaxX - (this.x - this.halfW);

        if (overlapLeft > 0 && overlapRight > 0) {
          const cameFromLeft = this.prevX + this.halfW <= platMinX + 0.25 || (this.vx > 0 && this.prevX < plat.x);
          const cameFromRight = this.prevX - this.halfW >= platMaxX - 0.25 || (this.vx < 0 && this.prevX > plat.x);

          if (cameFromLeft) {
            this.x = platMinX - this.halfW;
            if (this.vx > 0) this.vx = 0;
          } else if (cameFromRight) {
            this.x = platMaxX + this.halfW;
            if (this.vx < 0) this.vx = 0;
          } else if (overlapLeft < overlapRight) {
            this.x = platMinX - this.halfW;
            if (this.vx > 0) this.vx = 0;
          } else {
            this.x = platMaxX + this.halfW;
            if (this.vx < 0) this.vx = 0;
          }
        }
      }
    }

    // 2. Vertical movement & gravity (always applied so entities drop immediately when ungrounded)
    this.vy -= gravity * dt;
    this.y += this.vy * dt;

    // Ceiling Underside Collisions against static platforms and seesaw underside
    if (this.vy > 0) {
      for (const plat of platforms) {
        if (plat.isEntity || plat.entity === this) continue;

        // Kinetic seesaw underside bonk
        if (plat.isSeesaw && plat.seesaw) {
          const seesaw = plat.seesaw;
          const minX = seesaw.getMinX();
          const maxX = seesaw.getMaxX();

          if (this.x + this.halfW * 0.85 > minX && this.x - this.halfW * 0.85 < maxX) {
            const evalX = Math.max(minX, Math.min(maxX, this.x));
            const effectiveH = this.height * Math.max(1.0, this.scaleY);
            const headY = this.y + effectiveH;
            const prevHeadY = this.prevY + effectiveH;
            const beamBottomY = seesaw.getBottomSurfaceY(evalX);
            const beamTopY = seesaw.getSurfaceY(evalX);
            const sweepTolerance = Math.max(0.22, this.vy * dt * 1.5);

            if ((prevHeadY <= beamBottomY + sweepTolerance || this.y < beamBottomY) && headY >= beamBottomY && this.y < beamTopY - 0.05) {
              this.y = beamBottomY - effectiveH;
              const bonkVy = this.vy;
              this.vy = -1.5;
              this.squash = -0.15;
              this.squashVel = 2.0;

              // Deliver upward angular impulse to seesaw
              if (typeof seesaw.onUndersideImpact === 'function') {
                seesaw.onUndersideImpact(this.x, this.mass || 1.0, bonkVy);
              }
              break;
            }
          }
          continue;
        }

        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platMinY = plat.y - plat.height * 0.5;
        const platTopY = plat.y + plat.height * 0.5;

        if (this.x + this.halfW * 0.85 > platMinX && this.x - this.halfW * 0.85 < platMaxX) {
          const effectiveH = this.height * Math.max(1.0, this.scaleY);
          const headY = this.y + effectiveH;
          const prevHeadY = this.prevY + effectiveH;
          const sweepTolerance = Math.max(0.22, this.vy * dt * 1.5);

          if (prevHeadY <= platMinY + sweepTolerance && headY >= platMinY && this.y < platTopY - 0.1) {
            this.y = platMinY - effectiveH;
            this.vy = -1.5;
            this.squash = -0.15;
            this.squashVel = 2.0;
            break;
          }
        }
      }
    }

    // 3. Platform Collisions (Top surfaces)
    let landed = false;
    const footY = this.y;
    const prevFootY = this.prevY;

    if (this.vy <= 0) {
      // If already standing on a kinetic seesaw, keep foot snapped to tilted surface while within bounds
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
          // Skip self if self platform collider is present
          if (plat.entity === this) continue;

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

          if (this.x + this.halfW > platMinX && this.x - this.halfW < platMaxX) {
            const fallSweep = Math.max(0.24, -this.vy * dt * 1.5);
            if (prevFootY >= platTopY - fallSweep && footY <= platTopY && footY >= platMinY - 0.25) {
              this.y = platTopY;
              const impactVy = this.vy;
              this.vy = 0;
              landed = true;
              this.currentPlatform = plat;
              if (!this.isGrounded && plat.isSeesaw && plat.seesaw) {
                plat.seesaw.onEntityLanded(this.x, this.mass || 1.0, impactVy, false, this);
              }
              break;
            }
          }
        }
      }

      // 4. Stacking: Entity landing on top of another entity!
      if (!landed) {
        for (const other of allEntities) {
          if (other === this || !other.solid) continue;

          const otherEffectiveH = other.height * Math.max(1.0, other.scaleY);
          const otherTopY = other.y + otherEffectiveH;
          const otherHalfW = other.halfW;

          if (this.x + this.halfW > other.x - otherHalfW && this.x - this.halfW < other.x + otherHalfW) {
            const fallSweep = Math.max(0.24, -this.vy * dt * 1.5);
            if (prevFootY >= otherTopY - fallSweep && footY <= otherTopY) {
              this.y = otherTopY;
              this.vy = 0;
              landed = true;
              this.currentPlatform = other;
              other.hasRider = true;

              // Only trigger initial landing squish ONCE when arriving from air
              if (!this.isGrounded) {
                other.onLandedOn(this);
              }
              break;
            }
          }
        }
      }
    }

    if (landed && !this.isGrounded) {
      this.squash = -0.18;
      this.squashVel = 4.2;
    }
    this.isGrounded = landed;
    if (!landed) {
      this.currentPlatform = null;
    }

    // Abyss protection
    if (this.y < -5.0) {
      this.x = 0;
      this.y = 0.1;
      this.vx = 0;
      this.vy = 0;
    }

    this.deltaX = this.x - this.prevX;
    this.deltaY = this.y - this.prevY;

    // 5. Harmonic Squash & Stretch spring
    if (this.pushCooldown > 0) {
      this.pushCooldown = Math.max(0, this.pushCooldown - dt);
    }

    // Lean tilt & slope tilt (NPC aligns with seesaw slope while grounded)
    const slopeTilt = (this.isGrounded && this.currentPlatform?.isSeesaw && this.currentPlatform.seesaw)
      ? this.currentPlatform.seesaw.angle
      : 0;
    const targetTilt = slopeTilt - this.vx * 0.035;
    this.tiltZ += (targetTilt - this.tiltZ) * Math.min(1.0, dt * 14.0);

    this.idlePhase += dt * 3.0;

    // Unloading bounce when a rider jumps or steps off
    if (this.prevHasRider && !this.hasRider) {
      this.squashVel += 2.8;
    }

    const targetSquash = this.hasRider
      ? -0.07 + Math.sin(this.idlePhase) * 0.015
      : (this.isGrounded && Math.abs(this.vx) < 0.1 ? Math.sin(this.idlePhase) * 0.02 : 0);

    const springForce = (targetSquash - this.squash) * 160.0 - this.squashVel * 14.0;
    this.squashVel += springForce * dt;
    this.squash += this.squashVel * dt;

    // 6. Stand on Hind Legs Progression (curious_stand or sentry alert)
    const standSpeed = this.targetStandProgress > this.standProgress ? 4.0 : 6.0;
    this.standProgress += (this.targetStandProgress - this.standProgress) * Math.min(1.0, dt * standSpeed);

    if (this.standProgress > 0.005) {
      this.standGazePhase += dt * 2.5;
      this.rotYOffset = Math.sin(this.standGazePhase) * 0.22 * this.standProgress;
      this.rotXOffset = -0.06 * this.standProgress;
    } else {
      this.standProgress = 0;
      this.rotXOffset = 0;
    }

    // Clamp NPC scale tightly: allows compressive squash from landing/shove, prevents ballooning
    const baseScaleY = THREE.MathUtils.clamp(1 + this.squash, 0.65, 1.06);
    const standScaleY = 1.0 + this.standProgress * 0.32;
    this.scaleY = baseScaleY * standScaleY;
    this.scaleXZ = (1 / Math.sqrt(baseScaleY)) * (1 / Math.sqrt(standScaleY));

    this.applyTransform();
  }

  updateBehavior(dt, platforms = [], playerPhysics = null) {
    if (this.behaviorType === 'sentry' || this.behaviorType === 'patrol') {
      if (this.pushCooldown > 0) {
        this.targetStandProgress = 0.0;
        return;
      }
      if (!this.isGrounded) {
        this.targetStandProgress = 0.0;
        return;
      }

      // 1. Proximity Alert Check
      let inAlert = false;
      if (playerPhysics) {
        const dx = playerPhysics.x - this.x;
        const dy = playerPhysics.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= this.sentryAlertDistance && Math.abs(dy) < 2.0) {
          inAlert = true;
          this.sentryState = 'alert';
          this.vx = 0;

          if (Math.abs(dx) > 0.2) {
            this.facing = dx > 0 ? 1 : -1;
          }

          if (this.sentryAlertAction === 'curious_stand') {
            let headroomClear = true;
            const targetHeadY = this.y + this.height * 1.34;
            for (const plat of platforms) {
              if (plat.isEntity || plat.entity === this) continue;
              const pMinX = plat.x - plat.width * 0.5;
              const pMaxX = plat.x + plat.width * 0.5;
              const pMinY = plat.y - plat.height * 0.5;
              if (this.x + this.halfW > pMinX && this.x - this.halfW < pMaxX) {
                if (pMinY > this.y + this.height * 0.5 && pMinY < targetHeadY + 0.1) {
                  headroomClear = false;
                  break;
                }
              }
            }
            if (headroomClear) {
              this.targetStandProgress = 1.0;
            }
          }
        }
      }

      if (!inAlert) {
        if (this.sentryState === 'alert') {
          this.targetStandProgress = 0.0;
          this.sentryState = 'patrol_pause';
          this.sentryPauseTimer = 0.8;
        }

        this.targetStandProgress = 0.0;

        if (this.sentryState === 'patrol_walk') {
          this.vx = this.facing * this.sentrySpeed;
          this.walkPhase += dt * (this.sentrySpeed * 5.0);
          this.walkTiltZ = -this.facing * (Math.sin(this.walkPhase) * 0.10);

          // Ledge Raycast Probe ahead
          if (this.sentryTurnAtLedges && this.isGrounded) {
            const probeX = this.x + this.facing * (this.halfW + 0.28);
            let hasFloorAhead = false;

            for (const plat of platforms) {
              if (plat.isEntity || plat.entity === this) continue;
              const pMinX = plat.isSeesaw ? plat.seesaw.getMinX() : (plat.x - plat.width * 0.5);
              const pMaxX = plat.isSeesaw ? plat.seesaw.getMaxX() : (plat.x + plat.width * 0.5);
              const pTopY = plat.isSeesaw ? plat.seesaw.getSurfaceY(probeX) : (plat.y + plat.height * 0.5);

              if (probeX >= pMinX && probeX <= pMaxX && Math.abs(this.y - pTopY) < 0.45) {
                hasFloorAhead = true;
                break;
              }
            }

            if (!hasFloorAhead) {
              this.vx = 0;
              this.sentryState = 'patrol_pause';
              this.sentryPauseTimer = this.sentryPauseAtEnds;
            }
          }

          // MinX / MaxX Bounds
          if (this.facing > 0 && this.x >= this.sentryMaxX) {
            this.x = this.sentryMaxX;
            this.vx = 0;
            this.sentryState = 'patrol_pause';
            this.sentryPauseTimer = this.sentryPauseAtEnds;
          } else if (this.facing < 0 && this.x <= this.sentryMinX) {
            this.x = this.sentryMinX;
            this.vx = 0;
            this.sentryState = 'patrol_pause';
            this.sentryPauseTimer = this.sentryPauseAtEnds;
          }
        } else if (this.sentryState === 'patrol_pause') {
          this.vx = 0;
          this.walkTiltZ *= 0.8;
          this.sentryPauseTimer -= dt;

          const progress = 1.0 - (this.sentryPauseTimer / Math.max(0.1, this.sentryPauseAtEnds));
          this.rotYOffset = Math.sin(progress * Math.PI * 2) * 0.22;

          if (this.sentryPauseTimer <= 0) {
            this.facing = -this.facing;
            this.rotYOffset = 0;
            this.sentryState = 'patrol_walk';
          }
        }
      }
    } else if (this.behaviorType === 'follower' || this.behaviorType === 'buddy') {
      if (this.jumpCooldown > 0) {
        this.jumpCooldown -= dt;
      }

      if (this.pushCooldown > 0) {
        this.targetStandProgress = 0.0;
        return;
      }

      if (!playerPhysics) {
        this.followerState = 'idle';
        this.vx = 0;
        return;
      }

      const dx = playerPhysics.x - this.x;
      const dy = playerPhysics.y - this.y;
      const distX = Math.abs(dx);
      const dist = Math.sqrt(dx * dx + dy * dy);

      // 1. Trick Mimicry & Reaction
      if (this.followerMimicTricks) {
        // A. Stand on hind legs mimicry
        const playerStanding = (playerPhysics.repertoire?.stand?.standProgress > 0.15 ||
                                playerPhysics.repertoire?.stand?.targetProgress > 0.5);
        if (playerStanding && dist < 6.5) {
          let headroomClear = true;
          const targetHeadY = this.y + this.height * 1.34;
          for (const plat of platforms) {
            if (plat.isEntity || plat.entity === this) continue;
            const pMinX = plat.x - plat.width * 0.5;
            const pMaxX = plat.x + plat.width * 0.5;
            const pMinY = plat.y - plat.height * 0.5;
            if (this.x + this.halfW > pMinX && this.x - this.halfW < pMaxX) {
              if (pMinY > this.y + this.height * 0.5 && pMinY < targetHeadY + 0.1) {
                headroomClear = false;
                break;
              }
            }
          }
          if (headroomClear) {
            this.targetStandProgress = 1.0;
          }
        } else if (!playerStanding && this.targetStandProgress > 0) {
          this.targetStandProgress = 0.0;
        }

        // B. Spin mimicry (joyful spin hop)
        const playerSpinning = playerPhysics.repertoire?.spin?.isActive;
        if (playerSpinning && this.mimicSpinTimer <= 0 && dist < 6.5) {
          this.mimicSpinTimer = 0.65;
          this.mimicSpinProgress = 0;
          if (this.isGrounded && this.jumpCooldown <= 0) {
            this.vy = 4.8;
            this.isGrounded = false;
            this.squash = -0.22;
            this.squashVel = 4.0;
            this.jumpCooldown = 0.5;
          }
        }

        if (this.mimicSpinTimer > 0) {
          this.mimicSpinTimer -= dt;
          this.mimicSpinProgress += dt * (Math.PI * 2 / 0.65);
          this.rotYOffset = this.mimicSpinProgress;
          if (this.mimicSpinTimer <= 0) {
            this.rotYOffset = 0;
          }
        }

        // C. Slam reaction (startled squash on player meteor slam nearby)
        const playerSlamming = playerPhysics.repertoire?.slam?.isActive;
        if (playerSlamming && !this.prevPlayerSlam && dist < 5.5) {
          this.squash = -0.32;
          this.squashVel = -4.8;
          this.targetStandProgress = 0.0;
        }
        this.prevPlayerSlam = !!playerSlamming;
      }

      // If currently mimicking spin in place, pause locomotion
      if (this.mimicSpinTimer > 0 && this.isGrounded) {
        this.vx *= 0.8;
        return;
      }

      // 2. Orient toward player
      if (distX > 0.22) {
        this.facing = dx > 0 ? 1 : -1;
      }

      // 3. Proximity Locomotion Zones
      if (distX < this.followerStopDistance) {
        // Crowding / Personal space: stop
        this.followerState = 'idle';
        this.vx = 0;
        this.walkTiltZ *= 0.8;
      } else if (distX <= this.followerTargetDistance) {
        // Comfortable following zone: idle / gentle settle
        this.followerState = 'idle';
        this.vx *= 0.82;
        this.walkTiltZ *= 0.8;
      } else {
        // Active follow (Walk or Sprint)
        const isSprinting = distX > this.followerSprintDistance;
        this.followerState = isSprinting ? 'sprint' : 'walk';
        const speed = isSprinting ? this.followerSprintSpeed : this.followerWalkSpeed;
        const dir = dx > 0 ? 1 : -1;

        // Drop to all fours when running
        this.targetStandProgress = 0.0;

        this.vx = dir * speed;
        this.walkPhase += dt * (speed * (isSprinting ? 7.2 : 5.4));
        this.walkTiltZ = -dir * (Math.sin(this.walkPhase) * (isSprinting ? 0.16 : 0.10));

        // 4. Autonomous Obstacle / Step / Gap Jumping
        if (this.followerCanJump && this.isGrounded && this.jumpCooldown <= 0) {
          const probeX = this.x + dir * (this.halfW + 0.38);
          let obstacleAhead = false;
          let hasFloorAhead = false;

          for (const plat of platforms) {
            if (plat.isEntity || plat.entity === this) continue;
            const pMinX = plat.x - plat.width * 0.5;
            const pMaxX = plat.x + plat.width * 0.5;
            const pTopY = plat.y + plat.height * 0.5;
            const pMinY = plat.y - plat.height * 0.5;

            if (probeX >= pMinX && probeX <= pMaxX) {
              if (Math.abs(this.y - pTopY) < 0.45) {
                hasFloorAhead = true;
              }
              if (pTopY > this.y + 0.15 && pMinY < this.y + this.height + 0.5) {
                obstacleAhead = true;
              }
            }
          }

          const shouldJumpObstacle = obstacleAhead && (playerPhysics.y >= this.y - 0.2);
          const shouldJumpElevatedPlayer = (dy > 0.75 && distX < 3.2);
          const shouldJumpGap = !hasFloorAhead && (dy >= -1.2);

          if (shouldJumpObstacle || shouldJumpElevatedPlayer || shouldJumpGap) {
            this.vy = this.followerJumpStrength;
            this.isGrounded = false;
            this.jumpCooldown = 0.75;
            this.squash = -0.22;
            this.squashVel = 3.5;
          }
        }
      }
    } else if (this.behaviorType === 'curious_stand') {
      const isCalmAndGrounded = this.isGrounded && this.pushCooldown <= 0 && Math.abs(this.vx) < 0.2;

      if (isCalmAndGrounded) {
        if (this.targetStandProgress === 0) {
          this.standTimer -= dt;
          if (this.standTimer <= 0) {
            let headroomClear = true;
            const targetHeadY = this.y + this.height * 1.34;
            for (const plat of platforms) {
              if (plat.isEntity || plat.entity === this) continue;
              const pMinX = plat.x - plat.width * 0.5;
              const pMaxX = plat.x + plat.width * 0.5;
              const pMinY = plat.y - plat.height * 0.5;
              if (this.x + this.halfW > pMinX && this.x - this.halfW < pMaxX) {
                if (pMinY > this.y + this.height * 0.5 && pMinY < targetHeadY + 0.1) {
                  headroomClear = false;
                  break;
                }
              }
            }

            if (headroomClear) {
              this.targetStandProgress = 1.0;
              this.standDuration = 2.5 + Math.random() * 2.0;
            } else {
              this.standTimer = 2.0 + Math.random() * 2.0;
            }
          }
        } else {
          this.standDuration -= dt;
          if (this.standDuration <= 0) {
            this.targetStandProgress = 0.0;
            this.standTimer = 5.0 + Math.random() * 6.0;
          }
        }
      } else {
        this.targetStandProgress = 0.0;
      }
    }
  }

  applyTransform() {
    if (!this.mesh) return;
    this.mesh.rotation.order = 'ZYX';
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.scale.set(
      this.baseScale.x * this.scaleXZ,
      this.baseScale.y * this.scaleY,
      this.baseScale.z * this.scaleXZ
    );
    let facingRotY = 0;
    if (this.naturalFacing) {
      facingRotY = (this.naturalFacing === 'left')
        ? (this.facing > 0 ? Math.PI : 0)
        : (this.facing > 0 ? 0 : Math.PI);
    }
    const rotX = (this.rotXOffset !== undefined) ? (this.baseRotX + this.rotXOffset) : this.baseRotX;
    const rotY = this.baseRotY + facingRotY + (this.rotYOffset || 0);
    const rotZ = (this.tiltZ || 0) + (this.walkTiltZ || 0);
    this.mesh.rotation.set(rotX, rotY, rotZ, 'ZYX');
  }
}

/**
 * EntityManager orchestrates all dynamic GLB entities, updates their physics,
 * and handles 2-way solid collision resolution (pushing, stacking, separating) with the player.
 */
export class EntityManager {
  constructor() {
    this.entities = [];
  }

  clear() {
    this.entities = [];
  }

  registerEntity(config, mesh) {
    const ent = new DynamicEntity(config, mesh);
    this.entities.push(ent);
    return ent;
  }

  removeEntity(id) {
    this.entities = this.entities.filter((e) => e.id !== id);
  }

  getPlatformSurfaces() {
    // Generate platform surfaces for all solid entities
    return this.entities
      .filter((e) => e.solid)
      .map((e) => e.getPlatformCollider());
  }

  update(dt, platforms = [], playerPhysics = null) {
    this.platforms = platforms;
    this.playerPhysics = playerPhysics;
    // 1. Update individual entity physics (gravity, platforms, stacking, sentry/follower behaviors)
    for (const ent of this.entities) {
      ent.update(dt, platforms, this.entities, 28.0, 22.0, playerPhysics);
    }

    // 2. Resolve Entity-to-Entity horizontal collisions (Chain pushing!)
    this.resolveEntityCollisions();
  }

  resolveEntityCollisions() {
    for (let i = 0; i < this.entities.length; i++) {
      for (let j = i + 1; j < this.entities.length; j++) {
        const a = this.entities[i];
        const b = this.entities[j];
        if (!a.solid || !b.solid) continue;

        // Check vertical overlap
        const aTop = a.y + a.height;
        const bTop = b.y + b.height;
        const vertOverlap = a.y < bTop - 0.1 && aTop > b.y + 0.1;

        if (vertOverlap) {
          const minDist = a.halfW + b.halfW;
          const dx = b.x - a.x;
          const overlap = minDist - Math.abs(dx);

          if (overlap > 0) {
            const totalMass = a.mass + b.mass;
            const ratioA = b.mass / totalMass;
            const ratioB = a.mass / totalMass;

            if (dx >= 0) {
              // a is left, b is right
              if (a.pushable && b.pushable) {
                a.x -= overlap * ratioA;
                b.x += overlap * ratioB;
              } else if (b.pushable) {
                b.x += overlap;
              } else if (a.pushable) {
                a.x -= overlap;
              }
              const avgVx = (a.vx * a.mass + b.vx * b.mass) / totalMass;
              a.vx = avgVx * 0.7;
              b.vx = avgVx * 0.7;
            } else {
              // a is right, b is left
              if (a.pushable && b.pushable) {
                a.x += overlap * ratioA;
                b.x -= overlap * ratioB;
              } else if (b.pushable) {
                b.x -= overlap;
              } else if (a.pushable) {
                a.x += overlap;
              }
              const avgVx = (a.vx * a.mass + b.vx * b.mass) / totalMass;
              a.vx = avgVx * 0.7;
              b.vx = avgVx * 0.7;
            }

            this.clampEntityToWalls(a);
            this.clampEntityToWalls(b);

            a.applyTransform();
            b.applyTransform();
          }
        }
      }
    }
  }

  clampEntityToWalls(ent) {
    if (!this.platforms) return;
    for (const plat of this.platforms) {
      if (plat.isEntity || plat.isSeesaw || plat.entity === ent) continue;
      const pMinX = plat.x - plat.width * 0.5;
      const pMaxX = plat.x + plat.width * 0.5;
      const pTopY = plat.y + plat.height * 0.5;
      const pMinY = plat.y - plat.height * 0.5;

      const effectiveH = ent.height * Math.max(1.0, ent.scaleY);
      if (ent.y < pTopY - 0.08 && ent.y + effectiveH > pMinY + 0.08) {
        const overlapLeft = (ent.x + ent.halfW) - pMinX;
        const overlapRight = pMaxX - (ent.x - ent.halfW);

        if (overlapLeft > 0 && overlapRight > 0) {
          const cameFromLeft = ent.prevX + ent.halfW <= pMinX + 0.25 || (ent.vx > 0 && ent.prevX < plat.x);
          const cameFromRight = ent.prevX - ent.halfW >= pMaxX - 0.25 || (ent.vx < 0 && ent.prevX > plat.x);

          if (cameFromLeft) {
            ent.x = pMinX - ent.halfW;
            if (ent.vx > 0) ent.vx = 0;
          } else if (cameFromRight) {
            ent.x = pMaxX + ent.halfW;
            if (ent.vx < 0) ent.vx = 0;
          } else if (overlapLeft < overlapRight) {
            ent.x = pMinX - ent.halfW;
            if (ent.vx > 0) ent.vx = 0;
          } else {
            ent.x = pMaxX + ent.halfW;
            if (ent.vx < 0) ent.vx = 0;
          }
        }
      }
    }
  }

  resolvePlayerCollisions(playerPhysics, dt) {
    const playerHalfW = playerPhysics.options.colliderWidth * 0.5;
    const playerHeight = playerPhysics.options.colliderHeight;
    const playerTop = playerPhysics.y + playerHeight;
    const playerBottom = playerPhysics.y;

    for (const ent of this.entities) {
      if (!ent.solid) continue;

      const effectiveH = ent.height * Math.max(1.0, ent.scaleY);
      const entTop = ent.y + effectiveH;
      const entBottom = ent.y;

      // 1. Check if player is standing on this entity (Stacking follow)
      if (playerPhysics.currentPlatform && playerPhysics.currentPlatform.entity === ent) {
        // Verify the player is still horizontally and vertically on top
        const isOnTop = (playerPhysics.x + playerHalfW * 0.4 > ent.x - ent.halfW * 0.9) &&
                        (playerPhysics.x - playerHalfW * 0.4 < ent.x + ent.halfW * 0.9) &&
                        (playerPhysics.y >= entTop - 0.35 && playerPhysics.y <= entTop + 0.35);

        if (!isOnTop) {
          playerPhysics.currentPlatform = null;
          playerPhysics.isGrounded = false;
        } else {
          // Carry player horizontally with entity
          if (ent.deltaX !== 0) {
            playerPhysics.x += ent.deltaX;
          }
          // Snap player to current top surface
          playerPhysics.y = entTop;
          playerPhysics.vy = 0;
          ent.hasRider = true;
          continue;
        }
      }

      // 2. Check Vertical Overlap for side collision
      const isVertOverlap = playerBottom < entTop - 0.08 && playerTop > entBottom + 0.08;

      if (isVertOverlap) {
        const minDist = playerHalfW + ent.halfW;
        const dx = ent.x - playerPhysics.x;
        const overlap = minDist - Math.abs(dx);

        if (overlap > 0) {
          // Horizontal collision!
          const playerMass = playerPhysics.options.mass || 1.0;
          const totalMass = playerMass + ent.mass;
          const pushRatio = Math.max(0.2, Math.min(0.8, playerMass / totalMass));

          if (dx > 0) {
            // Player is to the left of entity, pushing RIGHT
            if (ent.pushable) {
              const pushSpeed = Math.max(playerPhysics.vx * 0.8, 1.8) * pushRatio;
              ent.x += overlap * pushRatio;
              ent.vx = pushSpeed;
              ent.onPushed(1, pushSpeed);

              playerPhysics.x = ent.x - minDist;
              playerPhysics.vx = Math.min(playerPhysics.vx, ent.vx);
              if (playerPhysics.vx < 0) playerPhysics.vx = 0;
            } else {
              // Solid immovable wall
              playerPhysics.x = ent.x - minDist;
              if (playerPhysics.vx > 0) playerPhysics.vx = 0;
            }
          } else {
            // Player is to the right of entity, pushing LEFT
            if (ent.pushable) {
              const pushSpeed = Math.max(-playerPhysics.vx * 0.8, 1.8) * pushRatio;
              ent.x -= overlap * pushRatio;
              ent.vx = -pushSpeed;
              ent.onPushed(-1, pushSpeed);

              playerPhysics.x = ent.x + minDist;
              playerPhysics.vx = Math.max(playerPhysics.vx, ent.vx);
              if (playerPhysics.vx > 0) playerPhysics.vx = 0;
            } else {
              // Solid immovable wall
              playerPhysics.x = ent.x + minDist;
              if (playerPhysics.vx < 0) playerPhysics.vx = 0;
            }
          }

          // Pin against static platform walls if pushed into them
          if (this.platforms) {
            for (const plat of this.platforms) {
              if (plat.isEntity || plat.isSeesaw || plat.entity === ent) continue;
              const pMinX = plat.x - plat.width * 0.5;
              const pMaxX = plat.x + plat.width * 0.5;
              const pTopY = plat.y + plat.height * 0.5;
              const pMinY = plat.y - plat.height * 0.5;

              const platEffectiveH = ent.height * Math.max(1.0, ent.scaleY);
              if (ent.y < pTopY - 0.08 && ent.y + platEffectiveH > pMinY + 0.08) {
                if (dx > 0 && ent.x + ent.halfW > pMinX && ent.x < pMaxX) {
                  ent.x = pMinX - ent.halfW;
                  ent.vx = 0;
                  playerPhysics.x = ent.x - minDist;
                  playerPhysics.vx = 0;
                } else if (dx < 0 && ent.x - ent.halfW < pMaxX && ent.x > pMinX) {
                  ent.x = pMaxX + ent.halfW;
                  ent.vx = 0;
                  playerPhysics.x = ent.x + minDist;
                  playerPhysics.vx = 0;
                }
              }
            }
          }

          ent.applyTransform();
          this.resolveEntityCollisions();
        }
      }
    }
  }
}
