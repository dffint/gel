import * as THREE from 'three';

/**
 * Automatically calculates the optimal extrusion half-depth for a designer vinyl toy aesthetic.
 * Slender/side-profile animals (like MrMeow, Bandit) get naturally condensed depth (~0.20-0.24),
 * while compact/spherical characters (like Inky, Alien) retain a plump soft-vinyl feel (~0.32-0.36).
 */
export function calculateAutoscaleDepth(data) {
  const { res = 110, maxDist = 25, fillRatio = 0.5 } = data;
  const inscribedRadius = (maxDist / res) * 3.0;
  const shapeFactor = 0.8 + 0.4 * fillRatio;
  const autoDepth = inscribedRadius * 0.40 * shapeFactor;
  return THREE.MathUtils.clamp(Number(autoDepth.toFixed(2)), 0.18, 0.38);
}
