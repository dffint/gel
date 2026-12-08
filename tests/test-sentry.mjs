import assert from 'node:assert';
import * as THREE from 'three';
import { BouncePhysicsController } from '../js/engine/physics.js';
import { DynamicEntity, EntityManager } from '../js/engine/entity-physics.js';

console.log('🧪 Starting Autonomous Sentry NPC Unit Tests...');

function createMockMesh(width = 1.6, height = 1.4, depth = 0.8) {
  const group = new THREE.Group();
  group.userData.originalSize = new THREE.Vector3(width, height, depth);
  group.userData.centerOfGravity = new THREE.Vector3(0, height * 0.45, 0);
  group.scale.set(1, 1, 1);
  return group;
}

// TEST 1: Sentry Patrol Bounds Oscillation
{
  console.log('\n--- TEST 1: Sentry Patrol Bounds Oscillation ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const sentry = new DynamicEntity({
    id: 'test_sentry_bounds',
    position: [3.0, 0, 0],
    behavior: {
      type: 'sentry',
      speed: 2.0,
      minX: 2.0,
      maxX: 5.0,
      turnAtLedges: false,
      pauseAtEnds: 0.2
    }
  }, mesh);

  const platforms = [{
    id: 'ground',
    x: 3.5,
    y: -0.5,
    width: 10.0,
    height: 1.0
  }];

  const dt = 0.02;
  let reachedMax = false;
  let reachedMin = false;

  // Simulate 300 frames (~6s) of patrol
  for (let frame = 0; frame < 300; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, null);

    if (sentry.x >= 4.95) reachedMax = true;
    if (reachedMax && sentry.x <= 2.05) reachedMin = true;

    assert.ok(sentry.x >= 1.95, `Sentry X (${sentry.x}) should not breach minX (2.0)`);
    assert.ok(sentry.x <= 5.05, `Sentry X (${sentry.x}) should not breach maxX (5.0)`);
  }

  assert.strictEqual(reachedMax, true, 'Sentry should patrol right to reach maxX');
  assert.strictEqual(reachedMin, true, 'Sentry should turn around and patrol left to reach minX');
  console.log(`✅ TEST 1 PASSED: Sentry oscillated smoothly between minX (2.0) and maxX (5.0) with turnaround pause.`);
}

// TEST 2: Sentry Ledge Raycast Detection (Never Falls Off Elevated Platform)
{
  console.log('\n--- TEST 2: Sentry Ledge Raycast Detection ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  // Platform from X = 6.0 to 10.0, top at Y = 1.65
  const bridge = {
    id: 'bridge',
    x: 8.0,
    y: 1.4,
    width: 4.0,
    height: 0.5
  };

  const sentry = new DynamicEntity({
    id: 'test_sentry_ledge',
    position: [8.0, 1.65, 0],
    behavior: {
      type: 'sentry',
      speed: 2.5,
      minX: -Infinity,
      maxX: Infinity,
      turnAtLedges: true,
      pauseAtEnds: 0.2
    }
  }, mesh);

  const dt = 0.02;
  let turnedAtRightLedge = false;
  let turnedAtLeftLedge = false;

  for (let frame = 0; frame < 300; frame++) {
    sentry.update(dt, [bridge], [sentry], 28.0, 22.0, null);

    // Verify sentry stays grounded on bridge top (Y ~ 1.65)
    assert.ok(sentry.isGrounded, `Sentry must remain grounded on bridge, not fall off! (Y = ${sentry.y})`);
    assert.ok(Math.abs(sentry.y - 1.65) < 0.1, `Sentry Y (${sentry.y}) should stay on bridge surface (1.65)`);

    // Bridge runs from X = 6.0 to X = 10.0
    assert.ok(sentry.x >= 6.1, `Sentry X (${sentry.x}) must stop before left ledge (6.0)`);
    assert.ok(sentry.x <= 9.9, `Sentry X (${sentry.x}) must stop before right ledge (10.0)`);

    if (sentry.x > 9.0 && sentry.facing < 0) turnedAtRightLedge = true;
    if (sentry.x < 7.0 && sentry.facing > 0) turnedAtLeftLedge = true;
  }

  assert.strictEqual(turnedAtRightLedge, true, 'Sentry must turn around before falling off right ledge');
  assert.strictEqual(turnedAtLeftLedge, true, 'Sentry must turn around before falling off left ledge');
  console.log(`✅ TEST 2 PASSED: Sentry probed ahead and turned at platform edges without falling off!`);
}

// TEST 3: Sentry Player Proximity Alert & Curious Stand
{
  console.log('\n--- TEST 3: Sentry Player Proximity Alert & Curious Stand ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const sentry = new DynamicEntity({
    id: 'test_sentry_alert',
    position: [5.0, 0, 0],
    behavior: {
      type: 'sentry',
      speed: 1.5,
      minX: 0.0,
      maxX: 10.0,
      alertDistance: 3.0,
      alertAction: 'curious_stand'
    }
  }, mesh);

  const platforms = [{
    id: 'ground',
    x: 5.0,
    y: -0.5,
    width: 20.0,
    height: 1.0
  }];

  const player = new BouncePhysicsController();
  // Player starts far away (X = -2.0)
  player.x = -2.0;
  player.y = 0;

  const dt = 0.02;

  // Let sentry walk normally when player is far away
  for (let frame = 0; frame < 20; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, player);
  }
  assert.strictEqual(sentry.sentryState, 'patrol_walk', 'Sentry should be walking when player is far away');

  // Move player close (X = 3.5, dist = 1.5m <= alertDistance 3.0m)
  player.x = 3.5;
  for (let frame = 0; frame < 40; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, player);
  }

  assert.strictEqual(sentry.sentryState, 'alert', 'Sentry should enter alert state');
  assert.strictEqual(sentry.vx, 0, 'Sentry should stop moving horizontally during alert');
  assert.strictEqual(sentry.facing, -1, 'Sentry should face left toward player at X = 3.5');
  assert.ok(sentry.standProgress > 0.5, `Sentry should rear up into curious stand (standProgress = ${sentry.standProgress})`);
  assert.ok(sentry.scaleY > 1.15, `Sentry scaleY should stretch upward on hind legs (scaleY = ${sentry.scaleY})`);

  // Move player away again (X = -5.0)
  player.x = -5.0;
  for (let frame = 0; frame < 50; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, player);
  }

  assert.strictEqual(sentry.standProgress, 0, 'Sentry should return to all fours when player leaves');
  assert.strictEqual(sentry.sentryState, 'patrol_walk', 'Sentry should resume patrol after player leaves');
  console.log(`✅ TEST 3 PASSED: Sentry spotted player, stopped, faced player, reared up, and resumed patrol when player left.`);
}

// TEST 4: Sentry Shove Interruption & Smooth Recovery
{
  console.log('\n--- TEST 4: Sentry Shove Interruption & Smooth Recovery ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const sentry = new DynamicEntity({
    id: 'test_sentry_shove',
    position: [4.0, 0, 0],
    behavior: {
      type: 'sentry',
      speed: 1.5,
      minX: 1.0,
      maxX: 8.0,
      alertDistance: 3.0,
      alertAction: 'curious_stand'
    }
  }, mesh);

  const platforms = [{
    id: 'ground',
    x: 5.0,
    y: -0.5,
    width: 20.0,
    height: 1.0
  }];

  const player = new BouncePhysicsController();
  player.x = 3.5; // close enough to trigger alert
  player.y = 0;

  const dt = 0.02;

  // Enter alert
  for (let frame = 0; frame < 20; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, player);
  }
  assert.strictEqual(sentry.sentryState, 'alert');

  // Player shoves sentry to the right
  sentry.onPushed(1, 4.0);
  assert.strictEqual(sentry.targetStandProgress, 0, 'Sentry must drop target stand progress on shove');
  assert.strictEqual(sentry.pushCooldown > 0, true, 'Sentry must enter push cooldown');
  assert.ok(sentry.vx > 2.0, 'Sentry must absorb push velocity');

  // Update over push cooldown
  for (let frame = 0; frame < 30; frame++) {
    sentry.update(dt, platforms, [sentry], 28.0, 22.0, player);
  }

  assert.ok(sentry.x > 4.3, `Sentry was moved by push (x = ${sentry.x})`);
  console.log(`✅ TEST 4 PASSED: Sentry cleanly absorbed shove, dropped from hind legs to all fours, and recovered.`);
}

console.log('\n🎉 ALL SENTRY NPC UNIT TESTS PASSED!');
