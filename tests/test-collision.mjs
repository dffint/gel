import assert from 'node:assert';
import * as THREE from 'three';
import { BouncePhysicsController } from '../js/engine/physics.js';
import { DynamicEntity, EntityManager } from '../js/engine/entity-physics.js';

console.log('🧪 Starting Physics & Collision Verification Tests...');

// Mock a GLB mesh with geometry metrics
function createMockMesh(width = 2.32, height = 2.37, depth = 0.6) {
  const group = new THREE.Group();
  group.userData.originalSize = new THREE.Vector3(width, height, depth);
  group.userData.centerOfGravity = new THREE.Vector3(0, height * 0.49, 0);
  group.scale.set(1, 1, 1);
  return group;
}

// TEST 1: Jumping through blocks from bottom (Ceiling bonk test)
{
  console.log('\n--- TEST 1: Ceiling Underside Bonk ---');
  const physics = new BouncePhysicsController();
  const mockMesh = createMockMesh(2.32, 2.37, 0.6);
  physics.applySidecarConfig({
    collider: { size: [1.60, 2.32, 0.6], offset: [0, 1.16, 0] }
  }, {}, mockMesh);

  assert.strictEqual(physics.options.colliderHeight >= 2.2, true, 'Player collider height must match geometry ~2.3m');

  // Platform at y = 3.5, height = 1.0 -> platMinY = 3.0, platTopY = 4.0
  const platforms = [{
    id: 'ceiling_block',
    x: 0,
    y: 3.5,
    width: 3.0,
    height: 1.0
  }];

  physics.x = 0;
  physics.y = 0.4;
  physics.vy = 8.0; // Fast jump upwards
  const dt = 0.02;

  let bonked = false;
  let maxHeadY = 0;

  for (let frame = 0; frame < 50; frame++) {
    physics.update(dt, {}, platforms, { mesh: mockMesh });
    const headY = physics.y + physics.options.colliderHeight;
    if (headY > maxHeadY) maxHeadY = headY;

    if (physics.vy < 0 && physics.y < 3.0 - physics.options.colliderHeight + 0.001) {
      bonked = true;
    }
  }

  console.log(`Max head Y reached: ${maxHeadY.toFixed(4)} (Ceiling is at y = 3.0)`);
  assert(maxHeadY <= 3.0001, `Head must NEVER penetrate ceiling (maxHeadY: ${maxHeadY})`);
  assert(bonked, 'Player must bonk and recoil downwards');
  console.log('✅ TEST 1 PASSED: Ceiling underside prevents top from going through and applies recoil!');
}

// TEST 2: Low platform (height less than player) horizontal walk collision
{
  console.log('\n--- TEST 2: Low Platform Horizontal Walk Collision ---');
  const physics = new BouncePhysicsController();
  const mockMesh = createMockMesh(2.32, 2.37, 0.6);
  physics.applySidecarConfig({
    collider: { size: [1.60, 2.32, 0.6] }
  }, {}, mockMesh);

  // Low step block: position [3.2, 0.9, 0], size [1.4, 0.45, 1.6]
  // platMinX = 2.5, platMaxX = 3.9, platMinY = 0.675, platTopY = 1.125
  const platforms = [
    { id: 'ground', x: 0, y: -0.5, width: 20, height: 1.0 },
    { id: 'block_step_1', x: 3.2, y: 0.9, width: 1.4, height: 0.45 }
  ];

  physics.x = 1.0;
  physics.y = 0.0;
  physics.isGrounded = true;
  physics.currentPlatform = platforms[0];

  const halfW = physics.options.colliderWidth * 0.5;
  const expectedStopX = 2.5 - halfW;
  const dt = 0.02;

  // Walk right toward low block for 60 frames
  for (let frame = 0; frame < 60; frame++) {
    physics.update(dt, { right: true }, platforms, { mesh: mockMesh });
  }

  console.log(`Player stopped at x = ${physics.x.toFixed(4)} (Expected stop boundary: <= ${expectedStopX.toFixed(4)})`);
  assert(physics.x <= expectedStopX + 0.001, `Player must NOT pass through low block! (x: ${physics.x})`);
  assert(physics.vx === 0, 'Velocity must be zero against wall');
  console.log('✅ TEST 2 PASSED: Low block completely blocks player horizontally without pass-through!');
}

// TEST 3: Standing on top of tall NPC (Octopus Inky)
{
  console.log('\n--- TEST 3: Standing on Tall NPC (Inky Companion) ---');
  const entityManager = new EntityManager();
  const inkyMesh = createMockMesh(2.32, 2.37, 0.6);
  const inkyEnt = entityManager.registerEntity({
    id: 'hero_companion_inky',
    name: 'Inky',
    solid: true,
    pushable: true,
    position: [5.0, 0.0, 0]
  }, inkyMesh);

  assert(inkyEnt.height >= 2.2, `Inky height must be ~2.3m, got ${inkyEnt.height}`);

  const platforms = [
    { id: 'ground', x: 5.0, y: -0.5, width: 20, height: 1.0 }
  ];

  // Inky rests on ground at y = 0
  inkyEnt.y = 0.0;
  inkyEnt.isGrounded = true;

  const playerPhysics = new BouncePhysicsController();
  const catMesh = createMockMesh(2.1, 2.45, 0.55);
  playerPhysics.applySidecarConfig({
    collider: { size: [1.45, 2.45, 0.55] }
  }, {}, catMesh);

  // Player drops onto Inky from above
  playerPhysics.x = 5.0;
  playerPhysics.y = 4.0;
  playerPhysics.vy = -5.0;

  const dt = 0.02;
  for (let frame = 0; frame < 60; frame++) {
    const allPlatforms = [...platforms, ...entityManager.getPlatformSurfaces()];
    entityManager.update(dt, platforms);
    playerPhysics.update(dt, {}, allPlatforms, { mesh: catMesh });
    entityManager.resolvePlayerCollisions(playerPhysics, dt);
  }

  const effectiveInkyH = inkyEnt.height * Math.max(1.0, inkyEnt.scaleY);
  console.log(`Player standing Y on Inky: ${playerPhysics.y.toFixed(4)} (Inky top: ${(inkyEnt.y + effectiveInkyH).toFixed(4)})`);
  const diff = Math.abs(playerPhysics.y - (inkyEnt.y + effectiveInkyH));
  assert(diff < 0.01, `Player must stand on top of Inky's crown (~${inkyEnt.y + effectiveInkyH}), not middle! Got ${playerPhysics.y}`);
  console.log('✅ TEST 3 PASSED: Player stands on top of tall NPC without sinking inside!');
}

// TEST 4: Approaching NPC from side (Zero tunneling / phasing)
{
  console.log('\n--- TEST 4: Approach NPC from Side (No Phasing) ---');
  const entityManager = new EntityManager();
  const inkyMesh = createMockMesh(2.32, 2.37, 0.6);
  const inkyEnt = entityManager.registerEntity({
    id: 'hero_companion_inky',
    name: 'Inky',
    mass: 1.0,
    solid: true,
    pushable: true,
    position: [4.0, 0.0, 0]
  }, inkyMesh);
  inkyEnt.y = 0.0;
  inkyEnt.isGrounded = true;

  const playerPhysics = new BouncePhysicsController();
  const catMesh = createMockMesh(2.1, 2.45, 0.55);
  playerPhysics.applySidecarConfig({
    collider: { size: [1.45, 2.45, 0.55] }
  }, { mass: 1.0 }, catMesh);

  playerPhysics.x = 1.0;
  playerPhysics.y = 0.0;
  playerPhysics.isGrounded = true;

  const platforms = [
    { id: 'ground', x: 4.0, y: -0.5, width: 20, height: 1.0 }
  ];

  const dt = 0.02;
  const playerHalfW = playerPhysics.options.colliderWidth * 0.5;
  const minDist = playerHalfW + inkyEnt.halfW;

  // Run toward Inky for 100 frames
  let minDx = 999;
  for (let frame = 0; frame < 100; frame++) {
    const allPlatforms = [...platforms, ...entityManager.getPlatformSurfaces()];
    entityManager.update(dt, platforms);
    playerPhysics.update(dt, { right: true }, allPlatforms, { mesh: catMesh });
    entityManager.resolvePlayerCollisions(playerPhysics, dt);

    const dx = inkyEnt.x - playerPhysics.x;
    if (dx < minDx) minDx = dx;

    // Player must NEVER pass Inky
    assert(playerPhysics.x < inkyEnt.x, `Player must not tunnel past Inky! (Player: ${playerPhysics.x}, Inky: ${inkyEnt.x})`);
  }

  console.log(`Min distance maintained: ${minDx.toFixed(4)} (Expected minDist: ${minDist.toFixed(4)})`);
  assert(minDx >= minDist - 0.01, `Player must not overlap or pass through Inky! (minDx: ${minDx}, minDist: ${minDist})`);
  console.log(`Inky was pushed from x = 4.0 to x = ${inkyEnt.x.toFixed(4)}`);
  assert(inkyEnt.x > 4.0, 'Inky was successfully pushed forward');
  console.log('✅ TEST 4 PASSED: Approaching NPC from side pushes smoothly with zero tunneling!');
}

// TEST 5: Pushing NPC against static wall
{
  console.log('\n--- TEST 5: Pushing NPC into Solid Wall ---');
  const entityManager = new EntityManager();
  const inkyMesh = createMockMesh(2.32, 2.37, 0.6);
  const inkyEnt = entityManager.registerEntity({
    id: 'hero_companion_inky',
    name: 'Inky',
    mass: 1.0,
    solid: true,
    pushable: true,
    position: [4.0, 0.0, 0]
  }, inkyMesh);
  inkyEnt.y = 0.0;
  inkyEnt.isGrounded = true;

  const playerPhysics = new BouncePhysicsController();
  const catMesh = createMockMesh(2.1, 2.45, 0.55);
  playerPhysics.applySidecarConfig({
    collider: { size: [1.45, 2.45, 0.55] }
  }, { mass: 1.0 }, catMesh);

  playerPhysics.x = 2.0;
  playerPhysics.y = 0.0;
  playerPhysics.isGrounded = true;

  // Wall at x = 7.0, width = 2.0 -> minX = 6.0
  const platforms = [
    { id: 'ground', x: 4.0, y: -0.5, width: 20, height: 1.0 },
    { id: 'wall', x: 7.0, y: 1.5, width: 2.0, height: 3.0 }
  ];

  const dt = 0.02;
  const playerHalfW = playerPhysics.options.colliderWidth * 0.5;
  const inkyHalfW = inkyEnt.halfW;
  const wallMinX = 6.0;

  for (let frame = 0; frame < 120; frame++) {
    const allPlatforms = [...platforms, ...entityManager.getPlatformSurfaces()];
    entityManager.update(dt, platforms);
    playerPhysics.update(dt, { right: true }, allPlatforms, { mesh: catMesh });
    entityManager.resolvePlayerCollisions(playerPhysics, dt);
  }

  console.log(`Final Inky X: ${inkyEnt.x.toFixed(4)} (Wall boundary: ${(wallMinX - inkyHalfW).toFixed(4)})`);
  console.log(`Final Player X: ${playerPhysics.x.toFixed(4)} (Player boundary: ${(wallMinX - inkyHalfW - playerHalfW - inkyHalfW).toFixed(4)})`);

  assert(inkyEnt.x <= wallMinX - inkyHalfW + 0.001, 'Inky must stop against the wall');
  assert(playerPhysics.x <= inkyEnt.x - (playerHalfW + inkyHalfW) + 0.001, 'Player must stop behind Inky against the wall');
  assert(playerPhysics.vx === 0, 'Player velocity must be zero when pinned');
  assert(inkyEnt.vx === 0, 'Inky velocity must be zero when pinned');
  console.log('✅ TEST 5 PASSED: NPC and player stop firmly against solid wall without clipping!');
}

// TEST 6: Ellie Horizontal Trunk Clearance Against Solid Block
{
  console.log('\n--- TEST 6: Ellie Horizontal Trunk Clearance Against Solid Block ---');
  const physics = new BouncePhysicsController();
  const ellieMesh = createMockMesh(2.411, 2.144, 0.89);
  ellieMesh.scale.set(1.12, 1.12, 1.12);

  // Ellie config with scale 1.12
  physics.applySidecarConfig({
    collider: { size: [2.38, 2.14, 0.88], offset: [0, 1.07, 0] }
  }, { id: 'ellie', scale: [1.12, 1.12, 1.12], mass: 3.4 }, ellieMesh);

  // Wall at x = 5.0, width = 1.0 -> platMinX = 4.5
  const platforms = [
    { id: 'ground', x: 0, y: -0.5, width: 20, height: 1.0 },
    { id: 'wall', x: 5.0, y: 1.0, width: 1.0, height: 2.0 }
  ];

  physics.x = 1.0;
  physics.y = 0.0;
  physics.isGrounded = true;

  const dt = 0.02;
  // Walk Ellie into the wall for 80 frames
  for (let frame = 0; frame < 80; frame++) {
    physics.update(dt, { right: true }, platforms, { mesh: ellieMesh });
  }

  // True visual trunk extent: center + half-width of mesh
  const scaledMeshHalfW = (2.411 * 1.12) * 0.5; // ~1.350m
  const trunkTipX = physics.x + scaledMeshHalfW;
  const wallMinX = 4.5;
  const penetration = trunkTipX - wallMinX;

  console.log(`Ellie stopped at x = ${physics.x.toFixed(4)}`);
  console.log(`Ellie scaled visual half-width: ${scaledMeshHalfW.toFixed(4)}`);
  console.log(`Ellie trunk tip reached x = ${trunkTipX.toFixed(4)} (Wall face at x = ${wallMinX.toFixed(4)})`);
  console.log(`Wall penetration / clearance: ${penetration.toFixed(4)}m`);

  // Clearance must be essentially zero (within 2-3 cm max tolerance, absolutely no 40cm penetration)
  assert(penetration <= 0.03, `Ellie trunk tip must NOT penetrate block! Penetration: ${(penetration * 100).toFixed(1)}cm`);
  assert(physics.vx === 0, 'Velocity must be 0 against wall');
  console.log('✅ TEST 6 PASSED: Ellie trunk stops right at block surface without entering the block!');
}

// TEST 7: Hero Switch Non-Overlap & Adequate Spawn Clearance
{
  console.log('\n--- TEST 7: Hero Switch Non-Overlap & Dynamic Spawn Separation ---');
  // Mock the minimal view loop switchHero execution environment
  const entityManager = new EntityManager();
  const scene = new THREE.Scene();
  const physics = new BouncePhysicsController();

  const inkyMesh = createMockMesh(2.381, 2.370, 0.56);
  inkyMesh.scale.set(1.0, 1.0, 1.0);
  const ellieMesh = createMockMesh(2.411, 2.144, 0.89);
  ellieMesh.scale.set(1.12, 1.12, 1.12);

  const heroes = [
    {
      id: 'inky',
      name: 'Inky',
      mesh: inkyMesh,
      config: { scale: [1, 1, 1], mass: 1.0 },
      sidecar: { collider: { size: [2.34, 2.34, 0.56] } }
    },
    {
      id: 'ellie',
      name: 'Ellie',
      mesh: ellieMesh,
      config: { scale: [1.12, 1.12, 1.12], mass: 3.4 },
      sidecar: { collider: { size: [2.38, 2.14, 0.88] } }
    }
  ];

  const mockLoop = {
    heroes,
    activeHeroIndex: 0,
    physics,
    entityManager,
    scene,
    level: {
      player: heroes[0],
      platforms: [{ id: 'ground', x: 0, y: -0.5, width: 20, height: 1.0 }]
    }
  };

  // Start with Inky as active player at x = 2.0
  physics.x = 2.0;
  physics.y = 0.0;
  physics.isGrounded = true;
  physics.facing = 1;
  physics.applySidecarConfig(heroes[0].sidecar, heroes[0].config, inkyMesh);

  // Implement the exact switchHero logic from view-loop.js
  function doSwitchHero(loop, targetIndex) {
    const oldHero = loop.heroes[loop.activeHeroIndex];
    const newHero = loop.heroes[targetIndex];

    // 1. Leave old hero as companion entity
    const oldHeroId = `hero_${oldHero.id}`;
    loop.entityManager.removeEntity(oldHeroId);

    const origSize = oldHero.mesh.userData?.originalSize || new THREE.Vector3(2.2, 2.35, 0.6);
    const scale = oldHero.mesh.scale || new THREE.Vector3(1, 1, 1);
    const geomW = origSize.x * Math.abs(scale.x) * 0.98;
    const geomH = origSize.y * Math.abs(scale.y) * 0.98;

    let oldWidth = oldHero.sidecar?.collider?.size?.[0] ? oldHero.sidecar.collider.size[0] * Math.abs(scale.x) : geomW;
    let oldHeight = oldHero.sidecar?.collider?.size?.[1] ? oldHero.sidecar.collider.size[1] * Math.abs(scale.y) : geomH;
    const oldHalfW = oldWidth * 0.5;

    const oldEntity = loop.entityManager.registerEntity({
      id: oldHeroId,
      name: oldHero.name,
      role: 'hero_companion',
      mass: oldHero.config.mass,
      colliderWidth: oldWidth,
      colliderHeight: oldHeight,
      solid: true,
      pushable: true,
      position: [loop.physics.x, loop.physics.y, loop.physics.z]
    }, oldHero.mesh);
    oldEntity.x = loop.physics.x;
    oldEntity.y = loop.physics.y;

    // 2. Prepare new hero
    loop.activeHeroIndex = targetIndex;
    loop.level.player = newHero;

    const newOrig = newHero.mesh.userData?.originalSize || new THREE.Vector3(2.2, 2.35, 0.6);
    const newScaleX = Math.abs(newHero.config?.scale?.[0] || 1);
    const newHalfW = (newHero.sidecar?.collider?.size?.[0] ? newHero.sidecar.collider.size[0] * newScaleX : newOrig.x * newScaleX * 0.98) * 0.5;

    const newHeroId = `hero_${newHero.id}`;
    const existing = loop.entityManager.entities.find((e) => e.id === newHeroId);

    if (existing) {
      loop.physics.x = existing.x;
      loop.physics.y = existing.y;
      loop.entityManager.removeEntity(existing.id);

      const curDist = Math.abs(loop.physics.x - oldEntity.x);
      const minDist = oldHalfW + newHalfW + 0.15;
      if (curDist < minDist) {
        const shift = minDist - curDist;
        if (loop.physics.x >= oldEntity.x) loop.physics.x += shift;
        else loop.physics.x -= shift;
      }
    } else {
      const separation = oldHalfW + newHalfW + 0.25;
      const facing = loop.physics.facing || 1;
      loop.physics.x = loop.physics.x + facing * separation;
    }

    loop.physics.applySidecarConfig(newHero.sidecar, newHero.config, newHero.mesh);
    loop.entityManager.resolveEntityCollisions();
    loop.entityManager.resolvePlayerCollisions(loop.physics, 0.016);
  }

  // Switch to Ellie
  doSwitchHero(mockLoop, 1);

  const inkyEnt = entityManager.entities.find((e) => e.id === 'hero_inky');
  const distance = Math.abs(physics.x - inkyEnt.x);
  const inkyVisualHalfW = 2.381 * 0.5;
  const ellieVisualHalfW = (2.411 * 1.12) * 0.5;
  const minRequiredDistance = inkyVisualHalfW + ellieVisualHalfW;

  console.log(`Inky (companion) X: ${inkyEnt.x.toFixed(4)}`);
  console.log(`Ellie (player) X: ${physics.x.toFixed(4)}`);
  console.log(`Separation distance: ${distance.toFixed(4)} (Visual clearance requirement: >= ${minRequiredDistance.toFixed(4)})`);

  assert(distance >= minRequiredDistance, `Heroes must not overlap upon switch! distance: ${distance}, required: ${minRequiredDistance}`);
  console.log('✅ TEST 7 PASSED: Heroes spawn with zero visual overlap on hero switch!');
}

// TEST 8: Multi-Body Companion Pushing Chain
{
  console.log('\n--- TEST 8: Multi-Body Companion Chain Pushing (No Interpenetration) ---');
  const entityManager = new EntityManager();
  const platforms = [{ id: 'ground', x: 0, y: -0.5, width: 30, height: 1.0 }];

  // Cat companion at x = 4.0
  const catMesh = createMockMesh(2.310, 2.493, 0.494);
  catMesh.scale.set(0.88, 0.88, 0.88);
  const catEnt = entityManager.registerEntity({
    id: 'hero_mrmeow',
    name: 'MrMeow',
    mass: 1.0,
    solid: true,
    pushable: true,
    position: [4.0, 0, 0]
  }, catMesh);
  catEnt.isGrounded = true;

  // Ellie companion at x = 7.0
  const ellieMesh = createMockMesh(2.411, 2.144, 0.89);
  ellieMesh.scale.set(1.12, 1.12, 1.12);
  const ellieEnt = entityManager.registerEntity({
    id: 'hero_ellie',
    name: 'Ellie',
    mass: 3.4,
    solid: true,
    pushable: true,
    position: [7.0, 0, 0]
  }, ellieMesh);
  ellieEnt.isGrounded = true;

  // Player (Inky) starts at x = 1.0
  const playerPhysics = new BouncePhysicsController();
  const inkyMesh = createMockMesh(2.381, 2.370, 0.56);
  playerPhysics.applySidecarConfig({
    collider: { size: [2.34, 2.34, 0.56] }
  }, { id: 'inky', scale: [1, 1, 1], mass: 1.0 }, inkyMesh);

  playerPhysics.x = 1.0;
  playerPhysics.y = 0.0;
  playerPhysics.isGrounded = true;

  const dt = 0.02;
  // Run player into Cat, which pushes into Ellie for 150 frames
  let minCatEllieDist = 999;
  let minPlayerCatDist = 999;

  for (let frame = 0; frame < 150; frame++) {
    const allPlatforms = [...platforms, ...entityManager.getPlatformSurfaces()];
    entityManager.update(dt, platforms);
    playerPhysics.update(dt, { right: true }, allPlatforms, { mesh: inkyMesh });
    entityManager.resolvePlayerCollisions(playerPhysics, dt);

    const playerCatDist = catEnt.x - playerPhysics.x;
    const catEllieDist = ellieEnt.x - catEnt.x;

    if (playerCatDist < minPlayerCatDist) minPlayerCatDist = playerCatDist;
    if (catEllieDist < minCatEllieDist) minCatEllieDist = catEllieDist;

    // At every frame, verify non-penetration
    const playerHalfW = playerPhysics.options.colliderWidth * 0.5;
    assert(playerPhysics.x + playerHalfW <= catEnt.x - catEnt.halfW + 0.05,
      `Player penetrated Cat at frame ${frame}! Player right: ${playerPhysics.x + playerHalfW}, Cat left: ${catEnt.x - catEnt.halfW}`);
    assert(catEnt.x + catEnt.halfW <= ellieEnt.x - ellieEnt.halfW + 0.05,
      `Cat penetrated Ellie at frame ${frame}! Cat right: ${catEnt.x + catEnt.halfW}, Ellie left: ${ellieEnt.x - ellieEnt.halfW}`);
  }

  console.log(`Cat was pushed from x = 4.0 to x = ${catEnt.x.toFixed(4)}`);
  console.log(`Ellie was pushed from x = 7.0 to x = ${ellieEnt.x.toFixed(4)}`);
  console.log(`Min Player-Cat distance: ${minPlayerCatDist.toFixed(4)} (Required: ${(playerPhysics.options.colliderWidth * 0.5 + catEnt.halfW).toFixed(4)})`);
  console.log(`Min Cat-Ellie distance: ${minCatEllieDist.toFixed(4)} (Required: ${(catEnt.halfW + ellieEnt.halfW).toFixed(4)})`);

  assert(ellieEnt.x > 7.0, 'Ellie must be pushed forward by the chain push');
  console.log('✅ TEST 8 PASSED: Multi-body chain pushing maintains full visual separation with zero interpenetration!');
}

// TEST 9: Push NPC Height Stability & Squish Response (No Vertical Ballooning)
{
  console.log('\n--- TEST 9: Push NPC Height Stability & Squish Response ---');
  const entityManager = new EntityManager();
  const platforms = [{ id: 'ground', x: 10, y: -0.6, width: 28, height: 1.2 }];

  const catMesh = createMockMesh(2.26, 2.48, 0.50);
  catMesh.scale.set(0.72, 0.72, 0.72);
  const kitten = entityManager.registerEntity({
    id: 'kitten',
    position: [2.0, 0, 0],
    scale: [0.72, 0.72, 0.72],
    mass: 0.65,
    solid: true,
    pushable: true
  }, catMesh);

  const playerPhysics = new BouncePhysicsController();
  const playerMesh = createMockMesh(2.32, 2.37, 0.6);
  playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
  playerPhysics.x = 0;
  playerPhysics.y = 0;
  playerPhysics.isGrounded = true;
  playerPhysics.currentPlatform = platforms[0];

  const dt = 0.016;
  let maxScaleY = 0;
  let minScaleY = 999;

  for (let frame = 0; frame < 200; frame++) {
    entityManager.update(dt, platforms);
    playerPhysics.update(dt, { right: true }, platforms);
    entityManager.resolvePlayerCollisions(playerPhysics, dt);

    if (kitten.scaleY > maxScaleY) maxScaleY = kitten.scaleY;
    if (kitten.scaleY < minScaleY) minScaleY = kitten.scaleY;

    assert(kitten.scaleY <= 1.05, `NPC scaleY must NEVER balloon on push! (scaleY: ${kitten.scaleY.toFixed(4)} at frame ${frame})`);
  }

  console.log(`Max scaleY during continuous 200-frame push: ${maxScaleY.toFixed(4)} (Limit: <= 1.05)`);
  console.log(`Min scaleY during continuous 200-frame push: ${minScaleY.toFixed(4)}`);
  console.log('Final kitten position:', kitten.x.toFixed(4));
  assert(kitten.x > 5.0, 'Kitten must be smoothly pushed forward');
  console.log('✅ TEST 9 PASSED: Pushing an NPC preserves height stability with zero vertical ballooning/stretch!');
}

// TEST 10: Pushed NPC Block Collision & Anti-Tunneling (Low, Tall, and Elevated Blocks)
{
  console.log('\n--- TEST 10: Pushed NPC Block Collision & Anti-Tunneling ---');
  const dt = 0.016;

  // Case 1: Pushing NPC into block_step_1 (narrower than NPC)
  {
    const entityManager = new EntityManager();
    const platforms = [
      { id: 'ground', x: 10, y: -0.6, width: 28, height: 1.2 },
      { id: 'block_step_1', x: 3.2, y: 0.9, width: 1.4, height: 0.45 }
    ];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const kitten = entityManager.registerEntity({
      id: 'kitten',
      position: [1.6, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true
    }, catMesh);

    const playerPhysics = new BouncePhysicsController();
    const playerMesh = createMockMesh(2.32, 2.37, 0.6);
    playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
    playerPhysics.x = 0;
    playerPhysics.y = 0;
    playerPhysics.isGrounded = true;
    playerPhysics.currentPlatform = platforms[0];

    for (let frame = 0; frame < 100; frame++) {
      entityManager.update(dt, platforms);
      playerPhysics.update(dt, { right: true }, platforms);
      entityManager.resolvePlayerCollisions(playerPhysics, dt);
    }

    const pMinX = 3.2 - 0.7; // 2.5
    const expectedStopX = pMinX - kitten.halfW;
    console.log(`Case 1 (Low narrow block): Kitten X = ${kitten.x.toFixed(4)}, Expected boundary <= ${expectedStopX.toFixed(4)}`);
    assert(kitten.x <= expectedStopX + 0.001, `Kitten must NOT pass through or pop out other side of narrow block! (x: ${kitten.x})`);
    assert(playerPhysics.x + playerPhysics.options.colliderWidth * 0.5 <= kitten.x - kitten.halfW + 0.01,
      'Player must not penetrate kitten while pinned to block');
  }

  // Case 2: Pushing NPC into tall block (taller than NPC)
  {
    const entityManager = new EntityManager();
    const platforms = [
      { id: 'ground', x: 10, y: -0.6, width: 28, height: 1.2 },
      { id: 'tall_block', x: 4.0, y: 2.0, width: 2.0, height: 4.0 }
    ];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const kitten = entityManager.registerEntity({
      id: 'kitten',
      position: [1.6, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true
    }, catMesh);

    const playerPhysics = new BouncePhysicsController();
    const playerMesh = createMockMesh(2.32, 2.37, 0.6);
    playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
    playerPhysics.x = 0;
    playerPhysics.y = 0;
    playerPhysics.isGrounded = true;
    playerPhysics.currentPlatform = platforms[0];

    for (let frame = 0; frame < 100; frame++) {
      entityManager.update(dt, platforms);
      playerPhysics.update(dt, { right: true }, platforms);
      entityManager.resolvePlayerCollisions(playerPhysics, dt);
    }

    const pMinX = 4.0 - 1.0; // 3.0
    const expectedStopX = pMinX - kitten.halfW;
    console.log(`Case 2 (Tall block): Kitten X = ${kitten.x.toFixed(4)}, Expected boundary <= ${expectedStopX.toFixed(4)}`);
    assert(kitten.x <= expectedStopX + 0.001, `Kitten must NOT pass through tall block! (x: ${kitten.x})`);
  }

  // Case 3: Pushing tall entity into elevated block whose bottom overlaps entity
  {
    const entityManager = new EntityManager();
    const platforms = [
      { id: 'ground', x: 10, y: -0.6, width: 28, height: 1.2 },
      { id: 'block_step_2', x: 5.8, y: 1.9, width: 1.6, height: 0.45 } // bottom at 1.675
    ];

    // Inky height is 2.32m (> 1.675m)
    const inkyMesh = createMockMesh(2.381, 2.370, 0.56);
    const inky = entityManager.registerEntity({
      id: 'inky',
      position: [3.5, 0, 0],
      scale: [1, 1, 1],
      mass: 1.2,
      solid: true,
      pushable: true
    }, inkyMesh);

    const playerPhysics = new BouncePhysicsController();
    const playerMesh = createMockMesh(2.32, 2.37, 0.6);
    playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
    playerPhysics.x = 1.0;
    playerPhysics.y = 0;
    playerPhysics.isGrounded = true;
    playerPhysics.currentPlatform = platforms[0];

    for (let frame = 0; frame < 100; frame++) {
      entityManager.update(dt, platforms);
      playerPhysics.update(dt, { right: true }, platforms);
      entityManager.resolvePlayerCollisions(playerPhysics, dt);
    }

    const pMinX = 5.8 - 0.8; // 5.0
    const expectedStopX = pMinX - inky.halfW;
    console.log(`Case 3 (Elevated block vs tall NPC): Inky X = ${inky.x.toFixed(4)}, Expected boundary <= ${expectedStopX.toFixed(4)}`);
    assert(inky.x <= expectedStopX + 0.001, `Tall NPC must NOT pass through elevated block! (x: ${inky.x})`);
  }

  // Case 4: Pushing shorter entity under elevated block (clean clearance without clipping)
  {
    const entityManager = new EntityManager();
    const platforms = [
      { id: 'ground', x: 10, y: -0.6, width: 28, height: 1.2 },
      { id: 'block_step_3', x: 8.6, y: 2.9, width: 1.8, height: 0.45 } // bottom at 2.675
    ];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const kitten = entityManager.registerEntity({
      id: 'kitten',
      position: [6.5, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true
    }, catMesh);

    const playerPhysics = new BouncePhysicsController();
    const playerMesh = createMockMesh(2.32, 2.37, 0.6);
    playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
    playerPhysics.x = 4.0;
    playerPhysics.y = 0;
    playerPhysics.isGrounded = true;
    playerPhysics.currentPlatform = platforms[0];

    let maxVisualTop = 0;
    for (let frame = 0; frame < 100; frame++) {
      entityManager.update(dt, platforms);
      playerPhysics.update(dt, { right: true }, platforms);
      entityManager.resolvePlayerCollisions(playerPhysics, dt);

      const visualTop = kitten.y + kitten.height * kitten.scaleY;
      if (visualTop > maxVisualTop) maxVisualTop = visualTop;
    }

    const blockBottom = 2.9 - 0.225; // 2.675
    console.log(`Case 4 (Under elevated block): Max visual top = ${maxVisualTop.toFixed(4)}, Block bottom = ${blockBottom.toFixed(4)}`);
    assert(maxVisualTop < blockBottom, `Shorter entity must pass under elevated block with clearance without clipping! (top: ${maxVisualTop})`);
  }

  console.log('✅ TEST 10 PASSED: Pushed NPCs firmly respect all block faces (low, tall, elevated) with zero tunneling or clipping!');
}

// TEST 11: Stand On Hind Legs Stance & Ceiling Clearance Protection
{
  console.log('\n--- TEST 11: Stand On Hind Legs Stance & Ceiling Clearance Protection ---');
  const dt = 0.016;

  // Subtest 1: Player StandMove execution and volume conservation
  {
    const physics = new BouncePhysicsController();
    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    physics.applySidecarConfig({ collider: { size: [1.60, 2.48, 0.50] } }, {}, catMesh);
    const ground = [{ id: 'ground', x: 0, y: -0.5, width: 20, height: 1.0 }];
    physics.x = 0;
    physics.y = 0;
    physics.isGrounded = true;
    physics.currentPlatform = ground[0];

    // Trigger stand move
    physics.triggerStand();
    assert.strictEqual(physics.repertoire.stand.isActive, true, 'StandMove should be active upon trigger');

    // Step forward 40 frames (~0.6s) to allow full upright stance
    for (let frame = 0; frame < 40; frame++) {
      physics.update(dt, {}, ground, { mesh: catMesh });
    }

    const offsets = physics.moveOffsets;
    console.log(`Stand scaleYMultiplier: ${offsets.scaleYMultiplier.toFixed(4)} (Expected ~1.36)`);
    console.log(`Stand scaleXZMultiplier: ${offsets.scaleXZMultiplier.toFixed(4)} (Expected ~0.86)`);

    assert(offsets.scaleYMultiplier >= 1.30, `StandMove should elongate vertically (got ${offsets.scaleYMultiplier})`);
    assert(offsets.scaleXZMultiplier <= 0.88, `StandMove should slenderize horizontally to conserve volume (got ${offsets.scaleXZMultiplier})`);

    // Verify 2-legged scamper waddle when walking while standing
    physics.update(dt, { right: true }, ground, { mesh: catMesh });
    assert(physics.moveOffsets.tiltZ !== 0 || physics.moveOffsets.offsetY !== 0, 'Should apply scamper tilt or hop when moving while standing');
    console.log('✅ Subtest 1 Passed: Player StandMove rears up with volume conservation & scamper dynamics');
  }

  // Subtest 2: Standing player ceiling underside bonk & zero penetration
  {
    const physics = new BouncePhysicsController();
    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    physics.applySidecarConfig({ collider: { size: [1.60, 2.48, 0.50] } }, {}, catMesh);
    physics.x = 0;
    physics.y = 0;
    physics.isGrounded = true;

    // Ceiling is at y = 3.0 (platMinY = 2.75). Normal cat height is 2.48m (clears with 0.27m room).
    // Standing cat height is 2.48 * 1.36 = 3.37m, which collides with ceiling!
    const platforms = [
      { id: 'ground', x: 0, y: -0.5, width: 20, height: 1.0 },
      { id: 'overhead_ceiling', x: 0, y: 3.25, width: 6.0, height: 1.0 } // platMinY = 2.75
    ];

    physics.triggerStand();

    let maxHeadY = 0;
    for (let frame = 0; frame < 60; frame++) {
      physics.update(dt, {}, platforms, { mesh: catMesh });
      const effH = physics.options.colliderHeight * Math.max(1.0, (physics.scaleY || 1.0) * (physics.moveOffsets?.scaleYMultiplier || 1.0));
      const headY = physics.y + effH;
      if (headY > maxHeadY) maxHeadY = headY;
    }

    const ceilingBottom = 2.75;
    console.log(`Max head Y with ceiling: ${maxHeadY.toFixed(4)} (Ceiling bottom: ${ceilingBottom.toFixed(4)})`);
    assert(maxHeadY <= ceilingBottom + 0.05, `Standing player must NOT penetrate overhead ceiling! (head: ${maxHeadY})`);
    console.log('✅ Subtest 2 Passed: Standing player respects overhead ceiling without head clipping');
  }

  // Subtest 3: NPC autonomous curious_stand behavior
  {
    const entityManager = new EntityManager();
    const platforms = [{ id: 'ground', x: 0, y: -0.6, width: 28, height: 1.2 }];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const catNPC = entityManager.registerEntity({
      id: 'buddy_meow',
      position: [2.0, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true,
      behavior: 'curious_stand'
    }, catMesh);
    catNPC.isGrounded = true;

    // Force stand trigger by advancing standTimer
    catNPC.standTimer = 0.01;

    let maxNPCScaleY = 0;
    for (let frame = 0; frame < 60; frame++) {
      entityManager.update(dt, platforms);
      if (catNPC.scaleY > maxNPCScaleY) maxNPCScaleY = catNPC.scaleY;
    }

    console.log(`Max NPC scaleY while standing on hind legs: ${maxNPCScaleY.toFixed(4)} (Expected ~1.32)`);
    assert(maxNPCScaleY >= 1.25, `Kitten with curious_stand must rear up onto hind legs! (got ${maxNPCScaleY})`);
    assert(catNPC.mesh.rotation.y !== catNPC.baseRotY, 'Kitten must swivel gaze curiously while standing');
    console.log('✅ Subtest 3 Passed: NPC autonomously stands on hind legs and looks around curiously');
  }

  // Subtest 4: Pushing standing NPC immediately forces drop to all fours
  {
    const entityManager = new EntityManager();
    const platforms = [{ id: 'ground', x: 0, y: -0.6, width: 28, height: 1.2 }];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const catNPC = entityManager.registerEntity({
      id: 'buddy_meow',
      position: [2.0, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true,
      behavior: 'curious_stand'
    }, catMesh);
    catNPC.isGrounded = true;
    catNPC.standTimer = 0.01;

    // Let it stand up fully first
    for (let frame = 0; frame < 50; frame++) {
      entityManager.update(dt, platforms);
    }
    assert(catNPC.scaleY >= 1.25, 'Kitten should be standing');

    // Now player pushes it
    const playerPhysics = new BouncePhysicsController();
    const playerMesh = createMockMesh(2.32, 2.37, 0.6);
    playerPhysics.applySidecarConfig({ collider: { size: [1.60, 2.32, 0.6] } }, {}, playerMesh);
    playerPhysics.x = 0;
    playerPhysics.y = 0;
    playerPhysics.isGrounded = true;

    for (let frame = 0; frame < 30; frame++) {
      entityManager.update(dt, platforms);
      playerPhysics.update(dt, { right: true }, platforms);
      entityManager.resolvePlayerCollisions(playerPhysics, dt);
    }

    console.log(`Pushed Kitten scaleY after shove: ${catNPC.scaleY.toFixed(4)} (Must drop to <= 1.05)`);
    assert(catNPC.scaleY <= 1.05, `Kitten must immediately drop down to all fours when pushed! (got ${catNPC.scaleY})`);
    console.log('✅ Subtest 4 Passed: Shoving a standing NPC immediately returns it to stable 4-legged stance');
  }

  // Subtest 5: Low ceiling prevents NPC from standing up into block
  {
    const entityManager = new EntityManager();
    // Low ceiling at y = 2.15, height 0.3 (bottom at 2.00).
    // Normal kitten height is ~1.75m (fits under with 0.25m clearance).
    // Standing height would be 1.75 * 1.32 = ~2.31m (head would penetrate).
    const platforms = [
      { id: 'ground', x: 0, y: -0.6, width: 28, height: 1.2 },
      { id: 'low_shelf', x: 2.0, y: 2.15, width: 3.0, height: 0.3 } // bottom at 2.00
    ];

    const catMesh = createMockMesh(2.26, 2.48, 0.50);
    catMesh.scale.set(0.72, 0.72, 0.72);
    const catNPC = entityManager.registerEntity({
      id: 'buddy_meow',
      position: [2.0, 0, 0],
      scale: [0.72, 0.72, 0.72],
      mass: 0.65,
      solid: true,
      pushable: true,
      behavior: 'curious_stand'
    }, catMesh);
    catNPC.isGrounded = true;
    catNPC.standTimer = 0.01; // tries to stand

    let maxScaleYUnderShelf = 0;
    for (let frame = 0; frame < 60; frame++) {
      entityManager.update(dt, platforms);
      if (catNPC.scaleY > maxScaleYUnderShelf) maxScaleYUnderShelf = catNPC.scaleY;
    }

    console.log(`Max scaleY under low shelf: ${maxScaleYUnderShelf.toFixed(4)}`);
    assert(maxScaleYUnderShelf <= 1.06, `NPC must NOT stand up into low ceiling! (scaleY: ${maxScaleYUnderShelf})`);
    console.log('✅ Subtest 5 Passed: Low ceiling safely suppresses NPC standing to prevent clipping');
  }

  console.log('✅ TEST 11 PASSED: Stand maneuver and curious_stand behavior are verified and collision-safe!');
}

console.log('\n🎉 ALL 11 COLLISION, PHYSICS & BEHAVIOR TESTS PASSED PERFECTLY!\n');
