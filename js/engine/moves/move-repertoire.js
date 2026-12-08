import { SlideMove } from './slide-move.js';
import { WaddleMove } from './waddle-move.js';
import { JumpMove } from './jump-move.js';
import { SpinMove } from './spin-move.js';
import { FlipMove } from './flip-move.js';
import { SlamMove } from './slam-move.js';
import { StandMove } from './stand-move.js';
import { AutoRotateMove } from './auto-rotate-move.js';

/**
 * Move Repertoire Manager: Manages all pluggable locomotion and action maneuvers
 * for a character, dispatching keyed inputs and combining motion offsets.
 */
export class MoveRepertoire {
  constructor(options = {}) {
    this.locomotionMode = options.locomotion ?? 'slide'; // 'slide' | 'waddle' | 'hybrid'

    this.slide = new SlideMove(options);
    this.waddle = new WaddleMove(options);
    this.jump = new JumpMove(options);
    this.spin = new SpinMove(options);
    this.flip = new FlipMove(options);
    this.slam = new SlamMove(options);
    this.stand = new StandMove(options);
    this.autoRotate = new AutoRotateMove(options);

    this.moves = {
      slide: this.slide,
      waddle: this.waddle,
      jump: this.jump,
      spin: this.spin,
      flip: this.flip,
      slam: this.slam,
      stand: this.stand,
      hindLegs: this.stand,
      autoRotate: this.autoRotate
    };
  }

  setLocomotion(mode, mesh = null) {
    if (mode === 'slide' || mode === 'waddle' || mode === 'hybrid') {
      const prev = this.locomotionMode;
      this.locomotionMode = mode;
      if (prev === 'waddle' && mode !== 'waddle') {
        if (mesh) this.waddle.resetVertexWaddle(mesh);
        this.waddle.isActive = false;
      }
    }
  }

  trigger(moveName, physics, context = {}) {
    const move = this.moves[moveName];
    if (move && typeof move.trigger === 'function') {
      move.trigger(physics, context);
    }
  }

  update(dt, physics, input, context = {}) {
    const combined = {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      rotX: 0,
      rotYOffset: 0,
      rotZ: 0,
      tiltZ: 0,
      scaleYMultiplier: 1.0,
      scaleXZMultiplier: 1.0
    };

    // 1. Locomotion pass
    this.slide.update(dt, physics, input, context);

    if (this.locomotionMode === 'waddle' || this.locomotionMode === 'hybrid') {
      const waddleOffsets = this.waddle.update(dt, physics, input, context);
      if (waddleOffsets) {
        combined.tiltZ += waddleOffsets.tiltZ || 0;
        combined.offsetY += waddleOffsets.offsetY || 0;
        combined.rotX += waddleOffsets.rotX || 0;
      }
    } else if (this.waddle.isActive || context.mesh?.userData?._wasWaddling) {
      this.waddle.resetVertexWaddle(context.mesh || physics._activeMesh);
      this.waddle.isActive = false;
    }

    // 2. Acrobatic & Action passes
    this.jump.update(dt, physics, input, context);

    const spinOffsets = this.spin.update(dt, physics, input, context);
    if (spinOffsets?.rotYOffset) {
      combined.rotYOffset += spinOffsets.rotYOffset;
    }

    const flipOffsets = this.flip.update(dt, physics, input, context);
    if (flipOffsets) {
      combined.offsetX += flipOffsets.offsetX || 0;
      combined.offsetY += flipOffsets.offsetY || 0;
      combined.rotZ += flipOffsets.rotZOffset || 0;
    }

    this.slam.update(dt, physics, input, context);

    const standOffsets = this.stand.update(dt, physics, input, context);
    if (standOffsets) {
      if (standOffsets.scaleYMultiplier) combined.scaleYMultiplier *= standOffsets.scaleYMultiplier;
      if (standOffsets.scaleXZMultiplier) combined.scaleXZMultiplier *= standOffsets.scaleXZMultiplier;
      if (standOffsets.rotX) combined.rotX += standOffsets.rotX;
      if (standOffsets.rotYOffset) combined.rotYOffset += standOffsets.rotYOffset;
      if (standOffsets.tiltZ) combined.tiltZ += standOffsets.tiltZ;
      if (standOffsets.offsetY) combined.offsetY += standOffsets.offsetY;
    }

    const rotateOffsets = this.autoRotate.update(dt, physics, input, context);
    if (rotateOffsets?.rotYOffset) {
      combined.rotYOffset += rotateOffsets.rotYOffset;
    }

    return combined;
  }

  reset() {
    for (const move of Object.values(this.moves)) {
      if (typeof move.reset === 'function') {
        move.reset();
      }
    }
  }
}
