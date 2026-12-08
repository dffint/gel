/**
 * Mesh Builder Facade
 * Re-exports modular geometry generators and extrusion builders.
 */
export {
  defaultZProfile,
  triangulateCells,
  relaxContourBoundaries
} from './generators/contour-geometry.js';

export {
  buildSmoothVinylMesh,
  buildMoldedBandMesh,
  buildSeamlessWeldedMesh,
  buildOriginalMesh,
  buildUVInsetMesh
} from './generators/vinyl-extrusion.js';
