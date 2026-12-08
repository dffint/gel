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

console.log('🎉 ALL KINETIC SEESAW & CATAPULT UNIT TESTS PASSED!');
