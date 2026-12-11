import assert from 'node:assert';
import * as THREE from 'three';
import { BouncePhysicsController } from '../js/engine/physics.js';
import { DynamicEntity, EntityManager } from '../js/engine/entity-physics.js';

console.log('🧪 Starting Buddy Follower NPC Unit Tests...');

function createMockMesh(width = 1.6, height = 1.4, depth = 0.8) {
  const group = new THREE.Group();
  group.userData.originalSize = new THREE.Vector3(width, height, depth);
  group.userData.centerOfGravity = new THREE.Vector3(0, height * 0.45, 0);
  group.scale.set(1, 1, 1);
  return group;
}

// TEST 1: Proximity Following & Settle at Target Distance
{
  console.log('\n--- TEST 1: Proximity Following & Settle at Target Distance ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const buddy = new DynamicEntity({
    id: 'test_buddy_follow',
    position: [0.0, 0, 0],
    behavior: {
      type: 'follower',
      targetDistance: 2.2,
      stopDistance: 1.4,
      walkSpeed: 2.5,
      sprintSpeed: 4.5,
      sprintDistance: 5.0
    }
  }, mesh);

  const platforms = [{
    id: 'ground',
    x: 10.0,
    y: -0.5,
    width: 30.0,
    height: 1.0
  }];

  const player = new BouncePhysicsController();
  // Player walks ahead to X = 4.0 (dist = 4.0m > targetDistance 2.2m)
  player.x = 4.0;
  player.y = 0;

  const dt = 0.02;

  // Simulate 120 frames (~2.4s)
  for (let frame = 0; frame < 120; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }

  const finalDist = Math.abs(player.x - buddy.x);
  assert.ok(buddy.x > 1.2, `Buddy should have walked forward toward player (buddy.x = ${buddy.x})`);
  assert.ok(finalDist >= 1.3 && finalDist <= 2.4, `Buddy should settle at comfortable target distance ~2.2m (actual: ${finalDist.toFixed(2)}m)`);
  assert.strictEqual(buddy.facing, 1, 'Buddy should face toward player (facing = 1)');
  console.log(`✅ TEST 1 PASSED: Buddy smoothly tracked player and settled at comfortable target distance (${finalDist.toFixed(2)}m).`);
}

// TEST 2: Catch-up Sprint on Large Player Lead
{
  console.log('\n--- TEST 2: Catch-up Sprint on Large Player Lead ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const buddy = new DynamicEntity({
    id: 'test_buddy_sprint',
    position: [0.0, 0, 0],
    behavior: {
      type: 'follower',
      targetDistance: 2.2,
      stopDistance: 1.4,
      walkSpeed: 2.0,
      sprintSpeed: 4.5,
      sprintDistance: 4.5
    }
  }, mesh);

  const platforms = [{
    id: 'ground',
    x: 10.0,
    y: -0.5,
    width: 30.0,
    height: 1.0
  }];

  const player = new BouncePhysicsController();
  // Player dashes far ahead to X = 9.0 (dist = 9.0m > sprintDistance 4.5m)
  player.x = 9.0;
  player.y = 0;

  const dt = 0.02;

  // Update a few frames and verify sprint state is activated
  buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  assert.strictEqual(buddy.followerState, 'sprint', 'Buddy should engage sprint state when player is far away');
  assert.ok(buddy.vx >= 4.0, `Buddy should run with sprint velocity >= 4.0 m/s (actual: ${buddy.vx})`);

  // Run for 100 frames (~2s) and verify buddy closes the distance rapidly
  for (let frame = 1; frame < 100; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }

  assert.ok(buddy.x > 5.5, `Buddy should have sprinted across the gap (buddy.x = ${buddy.x})`);
  console.log(`✅ TEST 2 PASSED: Buddy engaged catch-up sprint mode at 4.5 m/s to rapidly close the gap.`);
}

// TEST 3: Autonomous Obstacle / Step Jump
{
  console.log('\n--- TEST 3: Autonomous Obstacle / Step Jump ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const buddy = new DynamicEntity({
    id: 'test_buddy_jump',
    position: [1.0, 0, 0],
    behavior: {
      type: 'follower',
      targetDistance: 2.0,
      stopDistance: 1.2,
      walkSpeed: 2.2,
      jumpStrength: 10.0,
      canJump: true
    }
  }, mesh);

  // Ground at Y = 0 (top at 0), Step platform at X = 3.5, Y = 0.4 (top at 0.7)
  const platforms = [
    {
      id: 'ground',
      x: 1.0,
      y: -0.5,
      width: 4.0,
      height: 1.0
    },
    {
      id: 'step_platform',
      x: 4.5,
      y: 0.35,
      width: 3.0,
      height: 0.7
    }
  ];

  const player = new BouncePhysicsController();
  // Player is standing on top of the step platform at X = 4.5, Y = 0.7
  player.x = 4.5;
  player.y = 0.7;

  const dt = 0.02;
  let jumped = false;
  let landedOnStep = false;

  for (let frame = 0; frame < 120; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);

    if (buddy.vy > 3.0) {
      jumped = true;
    }
    if (jumped && buddy.isGrounded && Math.abs(buddy.y - 0.7) < 0.1) {
      landedOnStep = true;
    }
  }

  assert.strictEqual(jumped, true, 'Buddy should autonomously jump when obstacle/elevation blocks path');
  assert.strictEqual(landedOnStep, true, 'Buddy should successfully land on top of the elevated step (Y ~ 0.7)');
  console.log(`✅ TEST 3 PASSED: Buddy detected elevated step, performed autonomous jump, and landed beside player.`);
}

// TEST 4: Trick Mimicry (Stand on Hind Legs & Spin)
{
  console.log('\n--- TEST 4: Trick Mimicry (Stand on Hind Legs & Spin) ---');
  const mesh = createMockMesh(1.4, 1.2, 0.7);
  const buddy = new DynamicEntity({
    id: 'test_buddy_mimic',
    position: [2.0, 0, 0],
    behavior: {
      type: 'follower',
      targetDistance: 2.2,
      stopDistance: 1.4,
      mimicTricks: true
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
  player.x = 4.0;
  player.y = 0;

  const dt = 0.02;

  // Settle at target distance first
  for (let frame = 0; frame < 30; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }

  // Subtest A: Stand Mimicry
  player.repertoire.stand.standProgress = 1.0;
  player.repertoire.stand.targetProgress = 1.0;

  for (let frame = 0; frame < 20; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }

  assert.ok(buddy.standProgress > 0.4, `Buddy should rear up onto hind legs when player stands (standProgress = ${buddy.standProgress})`);
  assert.ok(buddy.scaleY > 1.12, `Buddy scaleY should stretch upward (scaleY = ${buddy.scaleY})`);

  // Player drops back to all fours
  player.repertoire.stand.standProgress = 0.0;
  player.repertoire.stand.targetProgress = 0.0;

  for (let frame = 0; frame < 40; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }
  assert.strictEqual(buddy.standProgress, 0, 'Buddy should return to all fours when player drops');

  // Subtest B: Spin Mimicry
  player.repertoire.spin.isActive = true;
  buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);

  assert.ok(buddy.mimicSpinTimer > 0, 'Buddy should trigger spin mimicry timer when player spins');
  assert.ok(buddy.vy > 2.0, 'Buddy should perform a joyful hop when mimicking spin');

  // Let spin complete
  for (let frame = 0; frame < 40; frame++) {
    buddy.update(dt, platforms, [buddy], 28.0, 22.0, player);
  }
  player.repertoire.spin.isActive = false;

  console.log(`✅ TEST 4 PASSED: Buddy mimicked player's stand on hind legs and celebrated with joyful spin hop.`);
}

/*
// TEST 5: NPC-on-NPC Stacking Squash & Elastic Rebound Recovery
{
  console.log('\n--- TEST 5: NPC-on-NPC Stacking Squash & Elastic Rebound Recovery ---');
  const bottomMesh = createMockMesh(1.8, 1.6, 1.0);
  const topMesh = createMockMesh(1.2, 1.0, 0.6);

  const bottomNpc = new DynamicEntity({
    id: 'bottom_npc',
    position: [5.0, 0.0, 0],
    mass: 2.5,
    solid: true,
    behavior: 'idle_bob'
  }, bottomMesh);

  // Top NPC spawns in the air directly above bottom NPC
  const topNpc = new DynamicEntity({
    id: 'top_npc',
    position: [5.0, 2.5, 0],
    mass: 0.8,
    solid: true,
    behavior: 'idle_bob'
  }, topMesh);

  const platforms = [{
    id: 'ground',
    x: 5.0,
    y: -0.5,
    width: 20.0,
    height: 1.0
  }];

  const dt = 0.02;
  const entities = [bottomNpc, topNpc];

  // 1. Settle bottom NPC on ground
  for (let f = 0; f < 20; f++) {
    bottomNpc.update(dt, platforms, entities, 28.0, 22.0, null);
  }
  assert.ok(bottomNpc.isGrounded, 'Bottom NPC must be grounded on floor');

  // 2. Drop top NPC onto bottom NPC
  let landedOnBottom = false;
  let impactSquashObserved = false;

  for (let f = 0; f < 40; f++) {
    bottomNpc.update(dt, platforms, entities, 28.0, 22.0, null);
    topNpc.update(dt, platforms, entities, 28.0, 22.0, null);

    if (topNpc.currentPlatform === bottomNpc) {
      landedOnBottom = true;
      if (bottomNpc.squash < -0.12) {
        impactSquashObserved = true;
      }
    }
  }

  assert.strictEqual(landedOnBottom, true, 'Top NPC should land and stack on bottom NPC');
  assert.strictEqual(impactSquashObserved, true, 'Bottom NPC should experience dynamic impact squish upon landing');

  // 3. Simulate continuous stacking over 60 frames (~1.2s) while top NPC remains on top
  for (let f = 0; f < 60; f++) {
    bottomNpc.update(dt, platforms, entities, 28.0, 22.0, null);
    topNpc.update(dt, platforms, entities, 28.0, 22.0, null);
  }

  // CRITICAL CHECK: Bottom NPC must NOT stay smushed flat!
  // It should rebound from initial impact (-0.22) and settle at comfortable resting load compression ~ -0.07 (scaleY ~ 0.93)
  assert.ok(bottomNpc.scaleY > 0.88, `Bottom NPC scaleY (${bottomNpc.scaleY.toFixed(3)}) must NOT remain smushed flat! (Expected > 0.88)`);
  assert.ok(bottomNpc.squash > -0.15, `Bottom NPC squash (${bottomNpc.squash.toFixed(3)}) must recover from impact crush! (Expected > -0.15)`);

  // 4. Move top NPC off of bottom NPC (jump / step off)
  topNpc.x = 8.0;
  topNpc.y = 0.0;
  topNpc.currentPlatform = null;

  for (let f = 0; f < 40; f++) {
    bottomNpc.update(dt, platforms, entities, 28.0, 22.0, null);
  }

  // Once unloaded, bottom NPC rebounds back to full height
  assert.ok(bottomNpc.scaleY >= 0.98, `Bottom NPC scaleY (${bottomNpc.scaleY.toFixed(3)}) must rebound to full height (~1.0) after rider departs`);
  console.log(`✅ TEST 5 PASSED: Bottom NPC squished on impact, rebounded to healthy resting height (${bottomNpc.scaleY.toFixed(3)}), and popped back to 1.0 when unloaded.`);
}
*/

console.log('\n🎉 ALL BUDDY FOLLOWER UNIT TESTS PASSED!');
