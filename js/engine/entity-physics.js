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
    const origSize = mesh.userData?.originalSize || new THREE.Vector3(1, 1, 1);
    const scale = mesh.scale || new THREE.Vector3(1, 1, 1);
    this.baseScale = new THREE.Vector3(scale.x, scale.y, scale.z);

    this.width = config.colliderWidth || (origSize.x * scale.x * 0.75);
    this.height = config.colliderHeight || (origSize.y * scale.y * 0.95);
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

    // Idle animation phase
    this.idlePhase = Math.random() * Math.PI * 2;
    this.behavior = config.behavior || 'idle_bob';
    this.facing = config.facing || 1;
  }

  onLandedOn(playerPhysics) {
    // Heavy squish when a character lands on top
    const impactFactor = playerPhysics.acrobaticMode === 'slam' ? 2.2 : 1.0;
    this.squash = -0.32 * impactFactor;
    this.squashVel = -5.5 * impactFactor;
  }

  onPushed(direction, pushSpeed) {
    // Impart push velocity
    this.vx = pushSpeed * direction;
    // Slight squish in reaction to shove
    this.squashVel += 1.8;
  }

  getPlatformCollider() {
    // Returns platform representation so characters can stand on top of this entity
    return {
      id: `plat_${this.id}`,
      x: this.x,
      y: this.y + this.height * 0.5,
      width: this.width * 0.85,
      height: this.height,
      isEntity: true,
      entity: this
    };
  }

  update(dt, platforms = [], allEntities = [], gravity = 28.0, friction = 22.0) {
    this.prevX = this.x;
    this.prevY = this.y;

    // 1. Horizontal movement & friction
    this.x += this.vx * dt;
    if (this.vx > 0) {
      this.vx = Math.max(0, this.vx - friction * dt);
    } else if (this.vx < 0) {
      this.vx = Math.min(0, this.vx + friction * dt);
    }

    // Horizontal wall collisions against static platforms
    for (const plat of platforms) {
      if (plat.isEntity || plat.entity === this) continue;
      if (this.currentPlatform === plat) continue;

      const platMinX = plat.x - plat.width * 0.5;
      const platMaxX = plat.x + plat.width * 0.5;
      const platTopY = plat.y + plat.height * 0.5;
      const platMinY = plat.y - plat.height * 0.5;

      const vertOverlap = (this.y < platTopY - 0.08) && (this.y + this.height > platMinY + 0.08);
      if (vertOverlap) {
        if (this.vx > 0) {
          if (this.prevX + this.halfW <= platMinX + 0.15 && this.x + this.halfW >= platMinX && this.x - this.halfW < platMaxX) {
            this.x = platMinX - this.halfW;
            this.vx = 0;
          }
        } else if (this.vx < 0) {
          if (this.prevX - this.halfW >= platMaxX - 0.15 && this.x - this.halfW <= platMaxX && this.x + this.halfW > platMinX) {
            this.x = platMaxX + this.halfW;
            this.vx = 0;
          }
        }

        const overlapLeft = (this.x + this.halfW) - platMinX;
        const overlapRight = platMaxX - (this.x - this.halfW);

        if (overlapLeft > 0 && overlapRight > 0) {
          if (overlapLeft < overlapRight && overlapLeft < this.halfW + 0.15 && this.vx >= 0) {
            this.x = platMinX - this.halfW;
            this.vx = 0;
          } else if (overlapRight < overlapLeft && overlapRight < this.halfW + 0.15 && this.vx <= 0) {
            this.x = platMaxX + this.halfW;
            this.vx = 0;
          }
        }
      }
    }

    // 2. Vertical movement & gravity (always applied so entities drop immediately when ungrounded)
    this.vy -= gravity * dt;
    this.y += this.vy * dt;

    // Ceiling Underside Collisions against static platforms
    if (this.vy > 0) {
      for (const plat of platforms) {
        if (plat.isEntity || plat.entity === this) continue;

        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platMinY = plat.y - plat.height * 0.5;

        if (this.x + this.halfW * 0.85 > platMinX && this.x - this.halfW * 0.85 < platMaxX) {
          const headY = this.y + this.height;
          const prevHeadY = this.prevY + this.height;

          if (prevHeadY <= platMinY + 0.18 && headY >= platMinY) {
            this.y = platMinY - this.height;
            this.vy = -1.5;
            this.squash = -0.2;
            this.squashVel = 4.0;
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
      for (const plat of platforms) {
        // Skip self if self platform collider is present
        if (plat.entity === this) continue;

        const platMinX = plat.x - plat.width * 0.5;
        const platMaxX = plat.x + plat.width * 0.5;
        const platTopY = plat.y + plat.height * 0.5;

        if (this.x + this.halfW > platMinX && this.x - this.halfW < platMaxX) {
          if (prevFootY >= platTopY - 0.22 && footY <= platTopY) {
            this.y = platTopY;
            this.vy = 0;
            landed = true;
            this.currentPlatform = plat;
            break;
          }
        }
      }

      // 4. Stacking: Entity landing on top of another entity!
      if (!landed) {
        for (const other of allEntities) {
          if (other === this || !other.solid) continue;

          const otherTopY = other.y + other.height;
          const otherHalfW = other.halfW;

          if (this.x + this.halfW > other.x - otherHalfW && this.x - this.halfW < other.x + otherHalfW) {
            if (prevFootY >= otherTopY - 0.22 && footY <= otherTopY) {
              this.y = otherTopY;
              this.vy = 0;
              landed = true;
              this.currentPlatform = other;
              other.onLandedOn(this);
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
    this.idlePhase += dt * 3.0;
    const idleSquash = this.isGrounded && Math.abs(this.vx) < 0.1
      ? Math.sin(this.idlePhase) * 0.03
      : 0;

    const springForce = (idleSquash - this.squash) * 160.0 - this.squashVel * 14.0;
    this.squashVel += springForce * dt;
    this.squash += this.squashVel * dt;

    this.scaleY = THREE.MathUtils.clamp(1 + this.squash, 0.45, 1.55);
    this.scaleXZ = 1 / Math.sqrt(this.scaleY);

    this.applyTransform();
  }

  applyTransform() {
    if (!this.mesh) return;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.scale.set(
      this.baseScale.x * this.scaleXZ,
      this.baseScale.y * this.scaleY,
      this.baseScale.z * this.scaleXZ
    );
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

  update(dt, platforms = []) {
    this.platforms = platforms;
    // 1. Update individual entity physics (gravity, platforms, stacking)
    for (const ent of this.entities) {
      ent.update(dt, platforms, this.entities);
    }

    // 2. Resolve Entity-to-Entity horizontal collisions (Chain pushing!)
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

            if (dx > 0) {
              // a is left, b is right
              if (a.pushable) a.x -= overlap * ratioA;
              if (b.pushable) b.x += overlap * ratioB;
              // Transfer momentum
              const avgVx = (a.vx * a.mass + b.vx * b.mass) / totalMass;
              a.vx = avgVx * 0.7;
              b.vx = avgVx * 0.7;
            } else {
              // a is right, b is left
              if (a.pushable) a.x += overlap * ratioA;
              if (b.pushable) b.x -= overlap * ratioB;
              const avgVx = (a.vx * a.mass + b.vx * b.mass) / totalMass;
              a.vx = avgVx * 0.7;
              b.vx = avgVx * 0.7;
            }
            a.applyTransform();
            b.applyTransform();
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

      const entTop = ent.y + ent.height;
      const entBottom = ent.y;

      // 1. Check if player is standing on this entity (Stacking follow)
      if (playerPhysics.currentPlatform && playerPhysics.currentPlatform.entity === ent) {
        // Verify the player is still horizontally and vertically on top
        const isOnTop = (playerPhysics.x + playerHalfW * 0.45 > ent.x - ent.halfW * 0.85) &&
                        (playerPhysics.x - playerHalfW * 0.45 < ent.x + ent.halfW * 0.85) &&
                        Math.abs(playerPhysics.y - entTop) < 0.25;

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
          const pushRatio = playerMass / totalMass;

          if (dx > 0) {
            // Player is to the left of entity, pushing RIGHT
            if (ent.pushable) {
              const pushSpeed = Math.max(playerPhysics.vx, 2.8) * pushRatio;
              ent.x += overlap * pushRatio;
              ent.vx = pushSpeed;
              ent.onPushed(1, pushSpeed);

              playerPhysics.x -= overlap * (1.0 - pushRatio);
              playerPhysics.vx = Math.min(playerPhysics.vx, 1.2 * (1.0 - pushRatio));
              if (playerPhysics.vx < 0) playerPhysics.vx = 0;
            } else {
              // Solid immovable wall
              playerPhysics.x -= overlap;
              if (playerPhysics.vx > 0) playerPhysics.vx = 0;
            }
          } else {
            // Player is to the right of entity, pushing LEFT
            if (ent.pushable) {
              const pushSpeed = Math.max(-playerPhysics.vx, 2.8) * pushRatio;
              ent.x -= overlap * pushRatio;
              ent.vx = -pushSpeed;
              ent.onPushed(-1, pushSpeed);

              playerPhysics.x += overlap * (1.0 - pushRatio);
              playerPhysics.vx = Math.max(playerPhysics.vx, -1.2 * (1.0 - pushRatio));
              if (playerPhysics.vx > 0) playerPhysics.vx = 0;
            } else {
              // Solid immovable wall
              playerPhysics.x += overlap;
              if (playerPhysics.vx < 0) playerPhysics.vx = 0;
            }
          }

          // Pin against static platform walls if pushed into them
          if (this.platforms) {
            for (const plat of this.platforms) {
              if (plat.isEntity || plat.entity === ent) continue;
              const pMinX = plat.x - plat.width * 0.5;
              const pMaxX = plat.x + plat.width * 0.5;
              const pTopY = plat.y + plat.height * 0.5;
              const pMinY = plat.y - plat.height * 0.5;

              if (ent.y < pTopY - 0.08 && ent.y + ent.height > pMinY + 0.08) {
                if (dx > 0 && ent.x + ent.halfW > pMinX && ent.x < plat.x) {
                  ent.x = pMinX - ent.halfW;
                  ent.vx = 0;
                  playerPhysics.x = ent.x - minDist;
                  playerPhysics.vx = 0;
                } else if (dx < 0 && ent.x - ent.halfW < pMaxX && ent.x > plat.x) {
                  ent.x = pMaxX + ent.halfW;
                  ent.vx = 0;
                  playerPhysics.x = ent.x + minDist;
                  playerPhysics.vx = 0;
                }
              }
            }
          }

          ent.applyTransform();
        }
      }
    }
  }
}
