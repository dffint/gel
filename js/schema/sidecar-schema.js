/**
 * Type-based Grammar and Schema Definitions for Mojinator Sidecar files.
 * Used by <registry-tree> to configure bounded controls, dropdowns, and formatting.
 */
export const SIDECAR_SCHEMA = {
  name: {
    label: 'Character Name',
    type: 'string',
    description: 'Display name for the character in stage and studio'
  },
  emoji: {
    label: 'Emoji Unicode / Hex',
    type: 'string',
    description: 'Unicode character or hex code (e.g. 1f419, 🐙)'
  },
  glb: {
    label: 'Target GLB File',
    type: 'string',
    description: 'Path where the generated 3D model is saved'
  },
  naturalFacing: {
    label: 'Natural Silhouette Facing',
    type: 'select',
    options: ['right', 'left'],
    description: 'Natural horizontal facing direction in the original SVG / font'
  },
  locomotion: {
    label: 'Locomotion Style',
    type: 'select',
    options: ['slide', 'waddle', 'hybrid'],
    description: 'Default locomotion maneuver (slide, waddle bob, or hybrid)'
  },
  'extrusion.technique': {
    label: 'Extrusion Technique',
    type: 'select',
    options: [
      'smooth-vinyl',
      'uv-inset',
      'seamless-welded',
      'molded-band',
      'original'
    ],
    description: 'Algorithm used to extrude 2D distance field into 3D geometry'
  },
  'extrusion.depthScale': {
    label: 'Depth / Thickness Scale',
    type: 'number',
    min: 0.05,
    max: 1.0,
    step: 0.01,
    description: 'Z-axis extrusion thickness relative to width'
  },
  'extrusion.resolution': {
    label: 'Grid Resolution',
    type: 'number',
    min: 32,
    max: 256,
    step: 8,
    description: 'Rasterization sample grid size'
  },
  'extrusion.dilate': {
    label: 'Dilate Boundary RGB',
    type: 'boolean',
    description: 'Dilate perimeter colors to prevent edge seam artifacts'
  },
  'material.style': {
    label: 'Material Style Preset',
    type: 'select',
    options: ['classic', 'matte', 'glossy', 'metallic', 'translucent', 'clay'],
    description: 'Shader preset and physical rendering properties'
  },
  'material.roughness': {
    label: 'Surface Roughness',
    type: 'number',
    min: 0.0,
    max: 1.0,
    step: 0.01
  },
  'material.metalness': {
    label: 'Metallic Reflectance',
    type: 'number',
    min: 0.0,
    max: 1.0,
    step: 0.01
  },
  'material.clearcoat': {
    label: 'Clearcoat Gloss',
    type: 'number',
    min: 0.0,
    max: 1.0,
    step: 0.05
  },
  'material.clearcoatRoughness': {
    label: 'Clearcoat Roughness',
    type: 'number',
    min: 0.0,
    max: 1.0,
    step: 0.02
  },
  'physics.jumpVelocity': {
    label: 'Jump Velocity',
    type: 'number',
    min: 2.0,
    max: 20.0,
    step: 0.2
  },
  'physics.runJumpBoost': {
    label: 'Sprint Jump Impulse Boost',
    type: 'number',
    min: 0.0,
    max: 0.6,
    step: 0.02
  },
  'physics.gravity': {
    label: 'Gravity',
    type: 'number',
    min: 4.0,
    max: 40.0,
    step: 0.5
  },
  'physics.moveSpeed': {
    label: 'Run Speed',
    type: 'number',
    min: 1.0,
    max: 15.0,
    step: 0.2
  },
  'physics.bounceStiffness': {
    label: 'Bounce Spring Stiffness',
    type: 'number',
    min: 20,
    max: 400,
    step: 5
  },
  'physics.bounceDamping': {
    label: 'Bounce Spring Damping',
    type: 'number',
    min: 2,
    max: 40,
    step: 1
  },
  'physics.landingSquash': {
    label: 'Impact Landing Squash',
    type: 'number',
    min: -0.8,
    max: -0.05,
    step: 0.02
  },
  'physics.landingSquashVel': {
    label: 'Landing Squash Velocity',
    type: 'number',
    min: 0.5,
    max: 12.0,
    step: 0.2
  },
  'physics.centerOfGravity': {
    label: 'Center of Gravity Pivot [X, Y, Z]',
    type: 'vec3',
    description: 'Physical center of mass around which acrobatic flips rotate'
  },
  'collider.type': {
    label: 'Collider Type',
    type: 'select',
    options: ['box', 'sphere', 'capsule']
  },
  'collider.size': {
    label: 'Collider Dimensions [W, H, D]',
    type: 'vec3'
  },
  'collider.offset': {
    label: 'Collider Offset [X, Y, Z]',
    type: 'vec3'
  }
};
