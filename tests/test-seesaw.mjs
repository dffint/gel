import assert from 'node:assert';
import * as THREE from 'three';
import { KineticSeesaw } from '../js/engine/kinetic-seesaw.js';
import { DynamicEntity } from '../js/engine/entity-physics.js';
import { BouncePhysicsController } from '../js/engine/physics.js';

console.log('🧪 Starting Kinetic Seesaw & Catapult Unit Tests...\n');

function createMockMesh(width = 1.0, height = 1.0, depth = 1.0) {
  const group = new THREE.Group();
  group.userData.originalSize = new THREE.Vector3(width, height, depth);
  group.userData.baseScale = new THREE.Vector3(1, 1, 1);
  return group;
}

// =====================================================================
// TEST 1: Torque & Tilt Direction
// =====================================================================
console.log('--- TEST 1: Torque & Tilt Direction ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.0,
    springStiffness: 4.0,
    damping: 2.0
  });

  // Rider on right end (x = 7.0, arm = +2.0)
  const riderRight = {
    x: 7.0,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 1.0,
    isGrounded: true,
    currentPlatform: seesaw.collider
  };

  for (let f = 0; f < 25; f++) {
    seesaw.update(0.016, null, [riderRight]);
  }

  console.log(`Right rider final angle: ${seesaw.angle.toFixed(4)} rad (Should be < 0, right side down)`);
  assert(seesaw.angle < -0.15, `Expected negative tilt angle when weighted on right, got ${seesaw.angle}`);

  // Now test left rider (x = 3.0, arm = -2.0) on a fresh seesaw
  const seesawLeft = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.0,
    springStiffness: 4.0,
    damping: 2.0
  });

  const riderLeft = {
    x: 3.0,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 1.0,
    isGrounded: true,
    currentPlatform: seesawLeft.collider
  };

  for (let f = 0; f < 25; f++) {
    seesawLeft.update(0.016, null, [riderLeft]);
  }

  console.log(`Left rider final angle: ${seesawLeft.angle.toFixed(4)} rad (Should be > 0, left side down)`);
  assert(seesawLeft.angle > 0.15, `Expected positive tilt angle when weighted on left, got ${seesawLeft.angle}`);

  console.log('✅ TEST 1 PASSED: Torque tilts beam in the correct physical direction!\n');
}

// =====================================================================
// TEST 2: Angle Clamping at Maximum Tilt Angle
// =====================================================================
console.log('--- TEST 2: Angle Clamping at Maximum Tilt Angle ---');
{
  const maxAngle = 0.42; // ~24 deg
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.0,
    maxAngle: maxAngle,
    springStiffness: 2.0,
    damping: 1.0
  });

  const heavyRider = {
    x: 7.5,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 5.0, // Heavy weight
    isGrounded: true,
    currentPlatform: seesaw.collider
  };

  for (let f = 0; f < 60; f++) {
    seesaw.update(0.016, null, [heavyRider]);
    assert(Math.abs(seesaw.angle) <= maxAngle + 0.001, `Seesaw angle ${seesaw.angle} exceeded maxAngle ${maxAngle}`);
  }

  console.log(`Clamped angle: ${seesaw.angle.toFixed(4)} rad (Max limit: -${maxAngle})`);
  assert(Math.abs(seesaw.angle - (-maxAngle)) < 0.001, `Seesaw should rest at negative maxAngle`);

  console.log('✅ TEST 2 PASSED: Seesaw angle is firmly clamped at bumper stops!\n');
}

// =====================================================================
// TEST 3: Restoring Spring & Damping Equilibrium
// =====================================================================
console.log('--- TEST 3: Restoring Spring & Damping Equilibrium ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.0,
    angle: 0.38, // Initial displaced tilt
    springStiffness: 16.0,
    damping: 10.0
  });

  // Run empty simulation for 250 frames (~4s)
  for (let f = 0; f < 250; f++) {
    seesaw.update(0.016, null, []);
  }

  console.log(`Restored angle after 4s: ${seesaw.angle.toFixed(5)} rad (Expected ~0)`);
  console.log(`Restored angular velocity: ${seesaw.angularVelocity.toFixed(5)} rad/s (Expected ~0)`);

  assert(Math.abs(seesaw.angle) < 0.01, `Seesaw should settle near horizontal, got ${seesaw.angle}`);
  assert(Math.abs(seesaw.angularVelocity) < 0.05, `Seesaw velocity should be damped near 0, got ${seesaw.angularVelocity}`);

  console.log('✅ TEST 3 PASSED: Restoring spring and damping smoothly return empty beam to horizontal!\n');
}

// =====================================================================
// TEST 4: Counterweight Puzzle (Heavy Ellie vs Light Pip)
// =====================================================================
console.log('--- TEST 4: Counterweight Puzzle (Heavy Ellie vs Light Pip) ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.5,
    springStiffness: 5.0,
    damping: 3.5
  });

  // Pip (mass 0.6) on right end at x = 7.2 (arm = +2.2)
  const pip = {
    x: 7.2,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 0.6,
    isGrounded: true,
    currentPlatform: seesaw.collider
  };

  // Ellie (mass 3.4) on left end at x = 3.2 (arm = -1.8)
  const ellie = {
    x: 3.2,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 3.4,
    isGrounded: true,
    currentPlatform: seesaw.collider
  };

  for (let f = 0; f < 30; f++) {
    seesaw.update(0.016, null, [pip, ellie]);
  }

  console.log(`Net angle with Ellie (left) vs Pip (right): ${seesaw.angle.toFixed(4)} rad`);
  // Ellie has larger torque: 1.8 * 3.4 = 6.12 vs Pip's 2.2 * 0.6 = 1.32.
  // Net torque is strongly positive (left goes DOWN, right goes UP)
  assert(seesaw.angle > 0.25, `Ellie should overpower Pip and tilt left end down, got angle ${seesaw.angle}`);

  console.log('✅ TEST 4 PASSED: Heavy Ellie successfully counterweights and lifts light companion!\n');
}

// =====================================================================
// TEST 5: Meteor Slam Catapult Launch
// =====================================================================
console.log('--- TEST 5: Meteor Slam Catapult Launch ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.3, 2.0],
    mass: 2.5,
    catapultBoost: 1.45,
    maxAngle: 0.44
  });

  // Companion sitting on right launch pad (x = 7.4, arm = +2.4)
  const astronautPip = {
    name: 'Astronaut Pip',
    x: 7.4,
    y: 1.15,
    vx: 0,
    vy: 0,
    mass: 0.6,
    isGrounded: true,
    currentPlatform: seesaw.collider,
    squash: 0,
    squashVel: 0,
    scaleY: 1.0
  };

  // Register Pip as rider before slam
  seesaw.update(0.016, null, [astronautPip]);

  // Player performs Meteor Slam onto left launch pad (x = 2.6, vy = -26.0)
  const player = {
    x: 2.6,
    y: 1.15,
    vx: 0,
    vy: -26.0,
    isGrounded: false,
    options: { mass: 1.0 }
  };

  let launchOccurred = false;
  let launchedTarget = null;
  let launchedSpeed = 0;
  seesaw.onCatapultLaunch = (target, speed, isPlayer) => {
    launchOccurred = true;
    launchedTarget = target;
    launchedSpeed = speed;
  };

  // Deliver slam impact
  seesaw.onEntityLanded(2.6, 1.0, -26.0, true, player);

  // Advance physics 5 frames
  for (let f = 0; f < 5; f++) {
    seesaw.update(0.016, null, [astronautPip]);
  }

  console.log(`Catapult launch triggered: ${launchOccurred}`);
  console.log(`Launched vertical velocity: ${astronautPip.vy.toFixed(2)} m/s (Target was launched)`);
  console.log(`Pip grounded state: ${astronautPip.isGrounded}`);
  console.log(`Pip squash state: squash=${astronautPip.squash}, scaleY=${astronautPip.scaleY}`);

  assert(launchOccurred, 'Catapult launch callback should have fired');
  assert(astronautPip.vy > 8.0, `Expected high upward launch velocity, got ${astronautPip.vy}`);
  assert(!astronautPip.isGrounded, 'Launched rider should no longer be grounded');
  assert(astronautPip.currentPlatform === null, 'Launched rider should have left currentPlatform');
  assert(astronautPip.scaleY > 1.2, `Launched rider should have stretched scaleY, got ${astronautPip.scaleY}`);

  console.log('✅ TEST 5 PASSED: Meteor slam on one end cleanly catapults opposite rider skyward!\n');
}

// =====================================================================
// TEST 6: Surface Height & Slope Traction
// =====================================================================
console.log('--- TEST 6: Surface Height & Slope Traction ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.4, 2.0],
    angle: 0.30 // Tilted CCW (right is higher)
  });

  const surfaceYCenter = seesaw.getSurfaceY(5.0);
  const surfaceYRight = seesaw.getSurfaceY(7.0);
  const surfaceYLeft = seesaw.getSurfaceY(3.0);

  console.log(`Surface Y: Left(3.0)=${surfaceYLeft.toFixed(3)}, Center(5.0)=${surfaceYCenter.toFixed(3)}, Right(7.0)=${surfaceYRight.toFixed(3)}`);
  assert(surfaceYRight > surfaceYCenter, 'Right side should be higher when angle > 0');
  assert(surfaceYLeft < surfaceYCenter, 'Left side should be lower when angle > 0');

  // Verify rider sliding down the slope
  const rider = {
    x: 6.5,
    y: surfaceYRight,
    vx: 0,
    vy: 0,
    mass: 1.0,
    isGrounded: true,
    currentPlatform: seesaw.collider
  };

  for (let f = 0; f < 15; f++) {
    seesaw.update(0.016, null, [rider]);
  }

  console.log(`Rider slide vx: ${rider.vx.toFixed(4)} m/s (Should be negative, sliding down toward center)`);
  assert(rider.vx < -0.2, `Rider should slide down slope toward left, got vx = ${rider.vx}`);

  console.log('✅ TEST 6 PASSED: Surface equations and slope traction physics are verified!\n');
}

// =====================================================================
// TEST 7: Underside Ceiling Collision & Head Bonk Impulse
// =====================================================================
console.log('--- TEST 7: Underside Ceiling Collision & Head Bonk Impulse ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 4.0, 0],
    size: [6.0, 0.4, 2.0],
    angle: 0.0
  });

  const platforms = [seesaw.collider];

  const playerPhysics = new BouncePhysicsController({
    gravity: 28.0,
    colliderWidth: 0.7,
    colliderHeight: 0.85
  });

  playerPhysics.x = 6.5; // Right arm of the seesaw (arm = +1.5)
  playerPhysics.y = 2.82; // Head is at 2.82 + 0.85 = 3.67. Next frame head reaches 3.67 + 0.15 = 3.82 > 3.80 beam bottom
  playerPhysics.vy = 8.0; // Moving rapidly upward

  let bonkAction = null;
  let shakeTriggered = false;
  playerPhysics.onAcrobaticAction = (type, label) => { bonkAction = { type, label }; };
  playerPhysics.onCameraShake = (intensity) => { shakeTriggered = true; };

  const inputMock = { left: false, right: false, up: false, down: false };

  // Step physics: player should hit the underside of the beam
  const dt = 0.02;
  playerPhysics.update(dt, inputMock, platforms, {});

  const beamBottom = seesaw.getBottomSurfaceY(6.5);
  const headY = playerPhysics.y + playerPhysics.options.colliderHeight;

  console.log(`Beam bottom at x=6.5: ${beamBottom.toFixed(4)}`);
  console.log(`Player head after collision: ${headY.toFixed(4)}`);
  console.log(`Player vy after bonk: ${playerPhysics.vy.toFixed(2)} m/s (Should be negative recoil)`);
  console.log(`Player squash after bonk: ${playerPhysics.squash.toFixed(2)}`);
  console.log(`Seesaw angular velocity after head bonk: ${seesaw.angularVelocity.toFixed(4)} rad/s (Should be > 0)`);

  assert(headY <= beamBottom + 0.001, `Player head (${headY}) should not penetrate above beam underside (${beamBottom})`);
  assert(playerPhysics.vy < 0, `Player vy should rebound downward, got ${playerPhysics.vy}`);
  assert(playerPhysics.squash < 0, `Player should squish on ceiling bonk, got squash ${playerPhysics.squash}`);
  assert(bonkAction !== null && bonkAction.type === 'bonk', `Acrobatic action 'bonk' should be emitted`);
  assert(shakeTriggered, `Camera shake should be triggered on bonk`);
  assert(seesaw.angularVelocity > 0, `Right underside bonk should create positive angular velocity, got ${seesaw.angularVelocity}`);

  console.log('✅ TEST 7 PASSED: Underside collision stops player, recoils downward, and imparts upward kick to seesaw!\n');
}

// =====================================================================
// TEST 8: Paw Surface Height & Clearance (No Sinking into Mesh)
// =====================================================================
console.log('--- TEST 8: Paw Surface Height & Clearance (No Sinking into Mesh) ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 2.0, 0],
    size: [6.0, 0.4, 2.0],
    angle: 0.0
  });

  // Plank half-height = 0.20
  // Top rim thickness = 0.06 (top at 2.0 + 0.20 + 0.06 = 2.26)
  // Pad thickness = 0.08 (top at 2.0 + 0.20 + 0.06 + 0.08 = 2.34)

  // 1. Center of beam (x = 5.0)
  const surfaceYCenter = seesaw.getSurfaceY(5.0);
  const minExpectedRimTop = 2.0 + 0.20 + 0.06;
  console.log(`Center surface Y: ${surfaceYCenter.toFixed(4)} (Minimum visible rim: ${minExpectedRimTop.toFixed(4)})`);
  assert(surfaceYCenter >= minExpectedRimTop, `Paws at center must sit at or above visible rim (${minExpectedRimTop}), got ${surfaceYCenter}`);

  // 2. Right launch pad cushion (x = 7.2)
  const surfaceYPadRight = seesaw.getSurfaceY(7.2);
  const minExpectedPadTop = 2.0 + 0.20 + 0.06 + 0.08;
  console.log(`Right pad surface Y: ${surfaceYPadRight.toFixed(4)} (Minimum visible pad: ${minExpectedPadTop.toFixed(4)})`);
  assert(surfaceYPadRight >= minExpectedPadTop, `Paws on launch pad must sit at or above visible pad cushion (${minExpectedPadTop}), got ${surfaceYPadRight}`);

  // 3. Left launch pad cushion (x = 2.8)
  const surfaceYPadLeft = seesaw.getSurfaceY(2.8);
  console.log(`Left pad surface Y: ${surfaceYPadLeft.toFixed(4)} (Minimum visible pad: ${minExpectedPadTop.toFixed(4)})`);
  assert(surfaceYPadLeft >= minExpectedPadTop, `Paws on left launch pad must sit at or above visible pad cushion (${minExpectedPadTop}), got ${surfaceYPadLeft}`);

  // 4. Underside clearance
  const bottomYCenter = seesaw.getBottomSurfaceY(5.0);
  const maxExpectedBottom = 2.0 - 0.20;
  console.log(`Center underside Y: ${bottomYCenter.toFixed(4)} (Expected plank bottom: ${maxExpectedBottom.toFixed(4)})`);
  assert(bottomYCenter <= maxExpectedBottom, `Underside Y at center must be at or below plank bottom`);

  console.log('✅ TEST 8 PASSED: Rider paws rest cleanly on top of visible beam rim and cushions with zero clipping!\n');
}

// =====================================================================
// TEST 9: Horizontal End-Cap Blocking on Low End of Seesaw
// =====================================================================
console.log('--- TEST 9: Horizontal End-Cap Blocking on Low End of Seesaw ---');
{
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.4, 2.0],
    angle: 0.30 // Left side tilted down near ground
  });

  const platforms = [seesaw.collider];

  const playerPhysics = new BouncePhysicsController({
    gravity: 28.0,
    colliderWidth: 0.7,
    colliderHeight: 0.85
  });

  const minX = seesaw.getMinX();
  const halfW = 0.7 * 0.5;

  // Player approaches the low left end of the seesaw from the outside
  playerPhysics.x = minX - 0.8;
  playerPhysics.y = 0.0;
  playerPhysics.vx = 4.0; // Walking right directly towards the low beam end

  const inputMock = { left: false, right: true, up: false, down: false };

  // Step physics 15 frames: player must be stopped by the low end cap
  for (let f = 0; f < 15; f++) {
    playerPhysics.update(0.016, inputMock, platforms, {});
  }

  console.log(`Low end cap minX: ${minX.toFixed(4)}`);
  console.log(`Player stopped at x: ${playerPhysics.x.toFixed(4)} (Expected <= ${(minX - halfW).toFixed(4)})`);
  console.log(`Player vx after hitting wall: ${playerPhysics.vx.toFixed(4)} m/s`);

  assert(playerPhysics.x <= minX - halfW + 0.05, `Player should be blocked by the low end cap, got x = ${playerPhysics.x}`);
  assert(playerPhysics.vx === 0, `Player vx should be 0 when stopped against end cap, got ${playerPhysics.vx}`);

  console.log('✅ TEST 9 PASSED: Low end of tilted seesaw firmly blocks horizontal walk-through!\n');
}

// =====================================================================
// TEST 10: Character Slope Tilt Synchronization & Jump Recovery
// =====================================================================
console.log('--- TEST 10: Character Slope Tilt Synchronization & Jump Recovery ---');
{
  const testAngle = 0.28;
  const seesaw = new KineticSeesaw({
    position: [5.0, 1.0, 0],
    size: [6.0, 0.4, 2.0],
    angle: testAngle
  });

  const platforms = [seesaw.collider];

  const playerPhysics = new BouncePhysicsController({
    gravity: 28.0,
    colliderWidth: 0.7,
    colliderHeight: 0.85
  });

  playerPhysics.x = 5.0;
  playerPhysics.y = seesaw.getSurfaceY(5.0);
  playerPhysics.isGrounded = true;
  playerPhysics.currentPlatform = seesaw.collider;
  playerPhysics.tiltZ = 0;

  const idleInput = { left: false, right: false, up: false, down: false };

  // Step physics while grounded: tiltZ must converge to seesaw.angle
  for (let f = 0; f < 20; f++) {
    playerPhysics.update(0.016, idleInput, platforms, {});
  }

  console.log(`Seesaw angle: ${testAngle.toFixed(4)} rad`);
  console.log(`Grounded player tiltZ: ${playerPhysics.tiltZ.toFixed(4)} rad`);
  assert(Math.abs(playerPhysics.tiltZ - testAngle) < 0.02, `Player tiltZ should align with seesaw angle, got ${playerPhysics.tiltZ}`);

  // Now perform jump off the tilted seesaw
  playerPhysics.vy = 7.5;
  playerPhysics.isGrounded = false;
  playerPhysics.currentPlatform = null;

  // Advance airborne frames: tiltZ must smoothly return to 0 (upright)
  for (let f = 0; f < 25; f++) {
    playerPhysics.update(0.016, idleInput, platforms, {});
  }

  console.log(`Airborne player tiltZ after jump: ${playerPhysics.tiltZ.toFixed(4)} rad (Expected ~0)`);
  assert(Math.abs(playerPhysics.tiltZ) < 0.05, `Airborne player tiltZ should smoothly right itself, got ${playerPhysics.tiltZ}`);

  console.log('✅ TEST 10 PASSED: Character pitches flush with beam while grounded and smoothly rights upon jumping!\n');
}

// =====================================================================
// TEST 11: Omni-Directional Slope Alignment & No-Sink Verification
// (Inky, MrMeow, Ellie facing Left & Right on Positive & Negative Slopes)
// =====================================================================
console.log('--- TEST 11: Omni-Directional Slope Alignment & No-Sink Verification ---');
{
  const testAngles = [0.38, -0.38];
  const heroes = [
    { name: 'Inky', naturalFacing: 'right' },
    { name: 'MrMeow', naturalFacing: 'left' },
    { name: 'Ellie', naturalFacing: 'left' }
  ];

  for (const angle of testAngles) {
    const seesaw = new KineticSeesaw({
      position: [5.0, 1.5, 0],
      size: [6.4, 0.35, 2.0],
      angle
    });
    const platforms = [seesaw.collider];
    const expectedNormal = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
    const seesawSlope = Math.tan(angle);

    for (const hero of heroes) {
      for (const dir of [1, -1]) {
        // 1. Player Physics & Mesh
        const playerPhysics = new BouncePhysicsController({
          colliderWidth: 0.8,
          colliderHeight: 1.0
        });
        playerPhysics.naturalFacing = hero.naturalFacing;
        playerPhysics.facing = dir;
        playerPhysics.updateTargetRotation();
        playerPhysics.currentRotationY = playerPhysics.targetRotationY;
        playerPhysics.x = 5.8;
        playerPhysics.y = seesaw.getSurfaceY(5.8);
        playerPhysics.isGrounded = true;
        playerPhysics.currentPlatform = seesaw.collider;
        playerPhysics.tiltZ = angle;

        const pMesh = new THREE.Object3D();
        playerPhysics.applyTransformToMesh(pMesh);
        pMesh.updateMatrixWorld(true);

        const playerUp = new THREE.Vector3(0, 1, 0).applyEuler(pMesh.rotation);
        const dotP = playerUp.dot(expectedNormal);
        assert(
          dotP > 0.999,
          `Player ${hero.name} facing ${dir > 0 ? 'Right' : 'Left'} on angle ${angle} should align with normal (got dot ${dotP})`
        );

        // Verify paws are parallel to slope (slope difference ~ 0)
        const pL = new THREE.Vector3(-0.35, 0, 0).applyEuler(pMesh.rotation);
        const pR = new THREE.Vector3(0.35, 0, 0).applyEuler(pMesh.rotation);
        const pawSlopeP = (pR.y - pL.y) / (pR.x - pL.x);
        assert(
          Math.abs(pawSlopeP - seesawSlope) < 1e-4,
          `Player ${hero.name} paws should match seesaw slope ${seesawSlope}, got ${pawSlopeP}`
        );

        // 2. Dynamic Entity (NPC) Physics & Mesh
        const npcMesh = new THREE.Object3D();
        const npc = new DynamicEntity({
          naturalFacing: hero.naturalFacing,
          facing: dir,
          source: hero.name.toLowerCase()
        }, npcMesh);
        npc.x = 4.2;
        npc.y = seesaw.getSurfaceY(4.2);
        npc.isGrounded = true;
        npc.currentPlatform = seesaw.collider;
        npc.tiltZ = angle;
        npc.applyTransform();
        npcMesh.updateMatrixWorld(true);

        const npcUp = new THREE.Vector3(0, 1, 0).applyEuler(npcMesh.rotation);
        const dotN = npcUp.dot(expectedNormal);
        assert(
          dotN > 0.999,
          `NPC ${hero.name} facing ${dir > 0 ? 'Right' : 'Left'} on angle ${angle} should align with normal (got dot ${dotN})`
        );

        // 3. Paw Height Clearance (zero penetration below visible top surface)
        for (const localX of [-0.4, -0.2, 0.0, 0.2, 0.4]) {
          const worldPoint = new THREE.Vector3(localX, 0, 0).applyEuler(pMesh.rotation).add(pMesh.position);
          const surfaceYAtPoint = seesaw.getSurfaceY(worldPoint.x);
          assert(
            worldPoint.y >= surfaceYAtPoint - 0.001,
            `Paw vertex at x=${worldPoint.x.toFixed(3)} sunk into seesaw: y=${worldPoint.y.toFixed(3)} < surface=${surfaceYAtPoint.toFixed(3)}`
          );
        }
      }
    }
  }

  console.log('✅ TEST 11 PASSED: All heroes and NPCs pitch flush with slope in all facing directions with zero penetration!\n');
}

console.log('🎉 ALL KINETIC SEESAW & CATAPULT UNIT TESTS PASSED!');
