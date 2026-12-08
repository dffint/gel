import * as THREE from 'three';

/**
 * KineticSeesaw simulates a physical pivoting teeter-totter beam with:
 * - Real-time torque from rider gravity (player & NPCs).
 * - Restoring centering spring and angular damping.
 * - Angle clamping at bumper stops with elastic restitution.
 * - Catapult Launch mechanics: meteor slams or high-speed impacts on one side
 *   transmit momentum through the fulcrum to launch riders on the opposite end skyward!
 * - Exact tilted surface collision and slope slide forces.
 */
export class KineticSeesaw {
  constructor(config = {}) {
    this.id = config.id || `seesaw_${Math.random().toString(36).substr(2, 6)}`;
    this.name = config.name || config.id || 'Seesaw';
    this.isSeesaw = true;

    // Fulcrum position (pivot center)
    const pos = config.position || config.fulcrum || [0, 0, 0];
    this.x = pos[0];
    this.y = pos[1];
    this.z = pos[2] || 0;

    // Beam dimensions: [length, thickness, depth]
    const size = config.size || [6.0, 0.28, 2.0];
    this.length = size[0];
    this.width = size[0]; // for platform width checks
    this.height = size[1];
    this.depth = size[2];

    // Physics parameters
    this.mass = config.mass !== undefined ? config.mass : 2.5; // Beam mass
    this.maxAngle = config.maxAngle !== undefined ? config.maxAngle : 0.42; // ~24 degrees (rad)
    this.springStiffness = config.springStiffness !== undefined ? config.springStiffness : 12.0; // N*m/rad restoring torque
    this.damping = config.damping !== undefined ? config.damping : 7.5; // N*m*s/rad angular damping
    this.restitution = config.restitution !== undefined ? config.restitution : 0.18; // bumper stop bounce
    this.catapultBoost = config.catapultBoost !== undefined ? config.catapultBoost : 1.35; // launch multiplier
    this.staticFrictionAngle = config.staticFrictionAngle !== undefined ? config.staticFrictionAngle : 0.10; // ~6 deg

    // Visual styles
    this.beamColor = config.color || 0xfbbf24;
    this.topColor = config.topColor || 0xfde047;
    this.fulcrumColor = config.fulcrumColor || 0xf97316;
    this.padLeftColor = config.padLeftColor || 0xf97316; // Left launch pad
    this.padRightColor = config.padRightColor || 0x06b6d4; // Right launch pad

    // Dynamic rotation state
    // angle: in radians (positive = CCW, right tip UP, left tip DOWN; negative = CW, right tip DOWN, left tip UP)
    this.angle = config.angle || 0;
    this.angularVelocity = 0; // rad/s
    this.angularAcceleration = 0; // rad/s^2
    this.prevAngle = this.angle;

    // Moment of inertia: I = 1/12 * M * L^2
    this.baseInertia = (1 / 12) * this.mass * this.length * this.length;

    // Riders tracked during update frame
    this.riders = [];

    // Mesh reference
    this.mesh = null;
    this.beamGroup = null;

    // Platform collider representation for physics engines
    this.collider = {
      id: this.id,
      isSeesaw: true,
      seesaw: this,
      x: this.x,
      y: this.y,
      width: this.length,
      height: this.height,
      depth: this.depth
    };

    // Callback for catapult events
    this.onCatapultLaunch = null;
  }

  /**
   * Minimum horizontal span of the beam at current tilt angle
   */
  getMinX() {
    const cosA = Math.abs(Math.cos(this.angle));
    const sinA = Math.abs(Math.sin(this.angle));
    return this.x - (this.length * 0.5) * cosA - (this.height * 0.5) * sinA;
  }

  /**
   * Maximum horizontal span of the beam at current tilt angle
   */
  getMaxX() {
    const cosA = Math.abs(Math.cos(this.angle));
    const sinA = Math.abs(Math.sin(this.angle));
    return this.x + (this.length * 0.5) * cosA + (this.height * 0.5) * sinA;
  }

  /**
   * Returns exact top surface Y at a given world X coordinate.
   * Accurately accounts for plank half-height, the top rim strip (0.06m),
   * and the target cushion launch pads (0.08m) at either end so rider paws
   * rest cleanly on top of the visible surface without sinking.
   */
  getSurfaceY(worldX) {
    const cosA = Math.cos(this.angle);
    if (Math.abs(cosA) < 0.001) return this.y;

    // Coordinate along the beam longitudinal axis (pivot is s = 0)
    const s = (worldX - this.x) / cosA;
    const halfL = this.length * 0.5;
    const absS = Math.abs(s);

    // Visual geometry heights (matching createVisualMesh)
    const topH = 0.06;  // Top rim strip
    const padH = 0.08;  // Cushion pad thickness
    const padInner = halfL - 1.38;

    let padContribution = 0;
    if (absS >= padInner) {
      if (absS >= padInner + 0.12) {
        padContribution = padH;
      } else {
        // Smooth 12cm ramp onto the pad so stepping on doesn't jerk
        padContribution = padH * ((absS - padInner) / 0.12);
      }
    }

    const clearance = 0.024; // Generous resting clearance so all paws sit cleanly above visible mesh
    const totalH = (this.height * 0.5) + topH + padContribution + clearance;
    return this.y + (worldX - this.x) * Math.tan(this.angle) + totalH / cosA;
  }

  /**
   * Returns exact underside Y at a given world X coordinate.
   * Accurately accounts for plank bottom and end bumper shock absorbers
   * for realistic ceiling head bonk collisions from below.
   */
  getBottomSurfaceY(worldX) {
    const cosA = Math.cos(this.angle);
    if (Math.abs(cosA) < 0.001) return this.y;

    const s = (worldX - this.x) / cosA;
    const halfL = this.length * 0.5;
    const absS = Math.abs(s);

    // End bumper shock absorbers are located underneath beam tips (|s| ~ halfL - 0.25)
    const isBumper = Math.abs(absS - (halfL - 0.25)) < 0.22;
    const bumperH = isBumper ? 0.22 : 0.0;

    const bottomH = (this.height * 0.5) + bumperH;
    return this.y + (worldX - this.x) * Math.tan(this.angle) - bottomH / cosA;
  }

  /**
   * Returns the vertical velocity of the beam surface at world X (in m/s)
   */
  getSurfaceVelocityY(worldX) {
    // v_y = omega * (worldX - x_f)
    return this.angularVelocity * (worldX - this.x);
  }

  /**
   * Checks whether a horizontal coordinate is on the beam platform
   */
  isWithinBounds(worldX, tolerance = 0.15) {
    return worldX >= this.getMinX() - tolerance && worldX <= this.getMaxX() + tolerance;
  }

  /**
   * Impact handler called when a player or dynamic entity lands onto the beam
   */
  onEntityLanded(worldX, mass, impactVy, isPlayer = false, entityRef = null) {
    const arm = worldX - this.x;
    const downwardSpeed = Math.abs(impactVy);

    // Calculate downward impact impulse: J = m * deltaV
    // Meteor slam or high fall speeds impart enormous impulse
    const impulseMultiplier = isPlayer ? 1.45 : 1.2;
    const J = mass * downwardSpeed * impulseMultiplier;

    // Torque impulse: deltaTau = -arm * J
    // If arm < 0 (lands on left), deltaTau > 0 (CCW kick, pushes right side UP)
    // If arm > 0 (lands on right), deltaTau < 0 (CW kick, pushes left side UP)
    const totalInertia = this.baseInertia + mass * arm * arm;
    const deltaOmega = (-arm * J) / totalInertia;

    this.angularVelocity += deltaOmega;

    // If slam is forceful, check for instant shockwave transfer
    if (downwardSpeed > 14.0 && Math.abs(arm) > 0.4) {
      this.checkShockwaveLaunch(arm < 0 ? 1 : -1, Math.abs(deltaOmega));
    }
  }

  /**
   * Impact handler when an entity or player bonks the underside of the beam from below
   */
  onUndersideImpact(worldX, mass, upwardVy) {
    const arm = worldX - this.x;
    const upwardSpeed = Math.abs(upwardVy);
    const J = mass * upwardSpeed * 0.85;
    const totalInertia = this.baseInertia + mass * arm * arm;

    // Upward impulse at arm:
    // arm > 0 (right arm): creates CCW torque (+deltaOmega, pushes right side UP)
    // arm < 0 (left arm): creates CW torque (-deltaOmega, pushes left side UP)
    const deltaOmega = (arm * J) / totalInertia;
    this.angularVelocity += deltaOmega;
  }

  /**
   * Triggers sudden shockwave catapult launch to opposite side riders
   */
  checkShockwaveLaunch(swingDirection, speed) {
    for (const rider of this.riders) {
      const arm = rider.x - this.x;
      // swingDirection = 1 means CCW (right side goes UP)
      // swingDirection = -1 means CW (left side goes UP)
      const isRisingEnd = (swingDirection > 0 && arm > 0.6) || (swingDirection < 0 && arm < -0.6);

      if (isRisingEnd) {
        const upwardSpeed = Math.abs(arm) * speed * this.catapultBoost * 0.7;
        if (upwardSpeed > 4.0) {
          this.launchRider(rider, upwardSpeed);
        }
      }
    }
  }

  /**
   * Check for bumper stop catapult launch when beam hits mechanical limits
   */
  triggerBumperStop(stopDirection, impactSpeed) {
    // stopDirection = 1 means beam reached maxAngle (CCW limit, left hit bottom stop, right is high)
    // stopDirection = -1 means beam reached -maxAngle (CW limit, right hit bottom stop, left is high)
    for (const rider of this.riders) {
      const arm = rider.x - this.x;
      const isRisingEnd = (stopDirection > 0 && arm > 0.4) || (stopDirection < 0 && arm < -0.4);

      if (isRisingEnd) {
        const upwardSpeed = Math.max(5.5, Math.abs(arm) * impactSpeed * this.catapultBoost);
        this.launchRider(rider, upwardSpeed);
      }
    }
  }

  /**
   * Catapults an entity or player skyward
   */
  launchRider(rider, upwardSpeed) {
    const target = rider.entityRef;
    if (!target) return;

    const clampedSpeed = Math.min(24.0, Math.max(7.5, upwardSpeed));
    target.vy = Math.max(target.vy, clampedSpeed);
    target.isGrounded = false;
    target.currentPlatform = null;

    // Squishy stretch recoil
    target.squash = 0.38;
    target.squashVel = -6.5;
    target.scaleY = 1.35;

    // Acrobatic & camera notifications
    if (rider.isPlayer) {
      if (target.onCameraShake) target.onCameraShake(0.32);
      if (target.onAcrobaticAction) target.onAcrobaticAction('catapult', '🚀 Catapult Launch!');
    } else {
      // NPC excited corkscrew hop reaction
      if (typeof target.triggerCelebration === 'function') {
        target.triggerCelebration();
      }
      target.tiltZ = (target.x > this.x ? 1 : -1) * 0.4;
    }

    if (this.onCatapultLaunch) {
      this.onCatapultLaunch(target, clampedSpeed, rider.isPlayer);
    }
  }

  /**
   * Registers a rider (player or NPC) standing on this seesaw for the current frame
   */
  registerRider(x, mass, isPlayer, entityRef) {
    this.riders.push({ x, mass, isPlayer, entityRef });
  }

  /**
   * Main simulation step: integrates torques, updates angle, and adjusts rider positions
   */
  update(dt, playerPhysics = null, dynamicEntities = []) {
    this.prevAngle = this.angle;
    this.riders = [];

    // 1. Gather all riders currently standing on this seesaw
    if (playerPhysics && playerPhysics.isGrounded && playerPhysics.currentPlatform === this.collider) {
      const pMass = playerPhysics.options?.mass || 1.0;
      this.registerRider(playerPhysics.x, pMass, true, playerPhysics);
    }

    if (dynamicEntities) {
      for (const ent of dynamicEntities) {
        if (ent.isGrounded && ent.currentPlatform === this.collider) {
          this.registerRider(ent.x, ent.mass || 1.0, false, ent);
        }
      }
    }

    // 2. Compute Torques
    // Gravity torque from all standing riders:
    // tau_i = -arm * mass * g * cos(theta)
    const gravity = 28.0;
    const cosAngle = Math.cos(this.angle);
    let torqueRiders = 0;
    let inertiaRiders = 0;

    for (const r of this.riders) {
      const arm = r.x - this.x;
      torqueRiders += -arm * r.mass * gravity * cosAngle;
      inertiaRiders += r.mass * arm * arm;
    }

    // Restoring spring torque (centers beam back to level)
    const torqueSpring = -this.springStiffness * this.angle;

    // Angular damping torque
    const torqueDamping = -this.damping * this.angularVelocity;

    const totalTorque = torqueRiders + torqueSpring + torqueDamping;
    const totalInertia = this.baseInertia + inertiaRiders;

    // 3. Angular Integration
    this.angularAcceleration = totalTorque / totalInertia;
    this.angularVelocity += this.angularAcceleration * dt;
    this.angle += this.angularVelocity * dt;

    // 4. Bumper Stops & Angle Clamping
    if (this.angle > this.maxAngle) {
      this.angle = this.maxAngle;
      if (this.angularVelocity > 0) {
        this.triggerBumperStop(1, this.angularVelocity);
        this.angularVelocity = -this.angularVelocity * this.restitution;
      }
    } else if (this.angle < -this.maxAngle) {
      this.angle = -this.maxAngle;
      if (this.angularVelocity < 0) {
        this.triggerBumperStop(-1, Math.abs(this.angularVelocity));
        this.angularVelocity = -this.angularVelocity * this.restitution;
      }
    }

    // 5. Update Visual Three.js Group
    if (this.beamGroup) {
      this.beamGroup.rotation.z = this.angle;
    }

    // 6. Update Standing Riders (stick to surface, apply slope slide)
    const minX = this.getMinX();
    const maxX = this.getMaxX();

    for (const r of this.riders) {
      const target = r.entityRef;
      if (!target) continue;

      // Check if rider walked off either end of the beam
      if (target.x < minX - 0.2 || target.x > maxX + 0.2) {
        target.currentPlatform = null;
        target.isGrounded = false;
        continue;
      }

      // Snap rider foot position to current tilted surface
      target.y = this.getSurfaceY(target.x);
      target.vy = 0;

      // Slope sliding acceleration when tilt exceeds static friction angle
      if (Math.abs(this.angle) > this.staticFrictionAngle) {
        // Positive angle = right is UP, so slide LEFT (negative aSlide)
        // Negative angle = left is UP, so slide RIGHT (positive aSlide)
        const slopeSign = this.angle > 0 ? -1 : 1;
        const excessSlope = Math.abs(this.angle) - this.staticFrictionAngle;
        const aSlide = slopeSign * gravity * Math.sin(excessSlope) * 0.42;

        target.vx += aSlide * dt;
      }
    }
  }

  /**
   * Builds the 3D visual mesh group (pivot fulcrum stand, tilting beam, colored pads, and pins)
   */
  createVisualMesh() {
    const group = new THREE.Group();
    group.position.set(this.x, this.y, this.z);

    // 1. Fulcrum Pedestal (Stationary triangular support)
    const standH = 1.1;
    const standW = 0.9;
    const standD = this.depth * 1.05;

    const standGeo = new THREE.CylinderGeometry(0.12, standW * 0.5, standH, 3);
    standGeo.rotateZ(Math.PI); // Point apex upward
    const standMat = new THREE.MeshStandardMaterial({
      color: this.fulcrumColor,
      roughness: 0.3,
      metalness: 0.15
    });
    const standMesh = new THREE.Mesh(standGeo, standMat);
    standMesh.position.set(0, -standH * 0.5, 0);
    standMesh.castShadow = true;
    standMesh.receiveShadow = true;
    group.add(standMesh);

    // Fulcrum Pin (Metallic axle cylinder)
    const pinGeo = new THREE.CylinderGeometry(0.14, 0.14, this.depth * 1.25, 16);
    pinGeo.rotateX(Math.PI * 0.5);
    const pinMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.15,
      metalness: 0.75
    });
    const pinMesh = new THREE.Mesh(pinGeo, pinMat);
    pinMesh.position.set(0, 0, 0);
    pinMesh.castShadow = true;
    group.add(pinMesh);

    // 2. Pivoting Beam Group (Rotates with this.angle)
    this.beamGroup = new THREE.Group();

    // Main Plank
    const plankGeo = new THREE.BoxGeometry(this.length, this.height, this.depth);
    const plankMat = new THREE.MeshStandardMaterial({
      color: this.beamColor,
      roughness: 0.28,
      metalness: 0.05
    });
    const plankMesh = new THREE.Mesh(plankGeo, plankMat);
    plankMesh.castShadow = true;
    plankMesh.receiveShadow = true;
    this.beamGroup.add(plankMesh);

    // Top Rim Strip
    const topH = 0.06;
    const topGeo = new THREE.BoxGeometry(this.length + 0.04, topH, this.depth + 0.04);
    const topMat = new THREE.MeshStandardMaterial({
      color: this.topColor,
      roughness: 0.18,
      metalness: 0.02
    });
    const topMesh = new THREE.Mesh(topGeo, topMat);
    topMesh.position.y = (this.height * 0.5) + (topH * 0.5);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    this.beamGroup.add(topMesh);

    // Left Launch Pad (Orange Target Cushion)
    const padW = 1.3;
    const padH = 0.08;
    const padD = this.depth * 0.88;
    const padLeftGeo = new THREE.BoxGeometry(padW, padH, padD);
    const padLeftMat = new THREE.MeshStandardMaterial({
      color: this.padLeftColor,
      roughness: 0.2,
      metalness: 0.1
    });
    const padLeftMesh = new THREE.Mesh(padLeftGeo, padLeftMat);
    padLeftMesh.position.set(-this.length * 0.5 + padW * 0.5 + 0.08, (this.height * 0.5) + topH + (padH * 0.5), 0);
    padLeftMesh.castShadow = true;
    this.beamGroup.add(padLeftMesh);

    // Right Launch Pad (Cyan Target Cushion)
    const padRightGeo = new THREE.BoxGeometry(padW, padH, padD);
    const padRightMat = new THREE.MeshStandardMaterial({
      color: this.padRightColor,
      roughness: 0.2,
      metalness: 0.1
    });
    const padRightMesh = new THREE.Mesh(padRightGeo, padRightMat);
    padRightMesh.position.set(this.length * 0.5 - padW * 0.5 - 0.08, (this.height * 0.5) + topH + (padH * 0.5), 0);
    padRightMesh.castShadow = true;
    this.beamGroup.add(padRightMesh);

    // End Bumper Shock Absorbers underneath beam tips
    const bumperGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.22, 12);
    const bumperMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.8,
      metalness: 0.0
    });
    const bumperLeft = new THREE.Mesh(bumperGeo, bumperMat);
    bumperLeft.position.set(-this.length * 0.5 + 0.25, -this.height * 0.5 - 0.11, 0);
    this.beamGroup.add(bumperLeft);

    const bumperRight = new THREE.Mesh(bumperGeo, bumperMat);
    bumperRight.position.set(this.length * 0.5 - 0.25, -this.height * 0.5 - 0.11, 0);
    this.beamGroup.add(bumperRight);

    group.add(this.beamGroup);
    this.mesh = group;

    return group;
  }
}
