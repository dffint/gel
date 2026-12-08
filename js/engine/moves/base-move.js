/**
 * Base Move Class
 * Standard interface for all pluggable locomotion and action maneuvers.
 */
export class BaseMove {
  constructor(name, options = {}) {
    this.name = name;
    this.options = options;
    this.isActive = false;
  }

  /**
   * Called when the move is triggered (e.g. by key press or input state).
   */
  trigger(physics, context = {}) {
    this.isActive = true;
  }

  /**
   * Called every physics tick. Returns transform offsets:
   * { x, y, z, rotX, rotY, rotZ, scaleX, scaleY, scaleZ, squash, squashVel }
   */
  update(dt, physics, input, context = {}) {
    return null;
  }

  /**
   * Cancels or resets the move state.
   */
  reset() {
    this.isActive = false;
  }
}
