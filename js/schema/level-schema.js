/**
 * Schema definitions for Level configurations (level.json).
 */
export const LEVEL_SCHEMA = {
  title: {
    label: 'Level Title',
    type: 'string'
  },
  gravity: {
    label: 'World Gravity',
    type: 'number',
    min: 0,
    max: 40,
    step: 0.5
  },
  'camera.fov': {
    label: 'Camera FOV',
    type: 'number',
    min: 20,
    max: 90,
    step: 1
  },
  'camera.distanceZ': {
    label: 'Camera Distance (Z)',
    type: 'number',
    min: 2.0,
    max: 20.0,
    step: 0.2
  },
  'camera.offsetY': {
    label: 'Camera Height Offset (Y)',
    type: 'number',
    min: -3.0,
    max: 8.0,
    step: 0.1
  },
  'camera.lookAhead': {
    label: 'Camera Look-Ahead',
    type: 'number',
    min: 0.0,
    max: 2.5,
    step: 0.1
  },
  'camera.smoothing': {
    label: 'Camera Smoothing Lerp',
    type: 'number',
    min: 0.01,
    max: 0.4,
    step: 0.01
  },
  'environment.background': {
    label: 'Background Sky Color',
    type: 'color'
  },
  'environment.fog.enabled': {
    label: 'Fog Enabled',
    type: 'boolean'
  },
  'environment.fog.color': {
    label: 'Fog Color',
    type: 'color'
  },
  'environment.fog.near': {
    label: 'Fog Near Plane',
    type: 'number',
    min: 1,
    max: 100,
    step: 1
  },
  'environment.fog.far': {
    label: 'Fog Far Plane',
    type: 'number',
    min: 5,
    max: 200,
    step: 1
  }
};
