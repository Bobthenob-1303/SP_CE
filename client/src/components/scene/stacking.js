import { STACKING } from './config';

// ==========================================
// STACKING
// The server owns the real heights (server/server.js, "STACKING"); this copy lets the
// placement hologram show where a cube will land. Keep the two in sync.
// Cubes and planes rest on cubes and planes; everything else rests on planes (or the floor).
// ==========================================

export function footprint(object) {
  const half = 0.5 * object.scale;
  let halfX = half;
  let halfZ = half;
  if (object.shape === 'plane') { halfX = (object.size?.[0] || 1) / 2; halfZ = (object.size?.[1] || 1) / 2; }
  if (object.shape === 'wall') { halfX = (object.size?.[0] || 1) / 2; halfZ = STACKING.wallThickness / 2; }
  return { x: object.position[0], z: object.position[2], halfX, halfZ, angle: object.rotation || 0 };
}

function rectAxes(rect) {
  const cos = Math.cos(rect.angle);
  const sin = Math.sin(rect.angle);
  return [[cos, -sin], [sin, cos]];
}
// Separating-axis test for two (rotated) rectangles.
export function footprintsOverlap(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const axesA = rectAxes(a);
  const axesB = rectAxes(b);
  for (const [ux, uz] of [...axesA, ...axesB]) {
    const reach = (rect, axes) =>
      rect.halfX * Math.abs(ux * axes[0][0] + uz * axes[0][1]) + rect.halfZ * Math.abs(ux * axes[1][0] + uz * axes[1][1]);
    if (Math.abs(dx * ux + dz * uz) >= reach(a, axesA) + reach(b, axesB) - STACKING.epsilon) return false;
  }
  return true;
}

// Height of an object (planes and walls are sized in tiles, not scaled).
export function objectHeight(object) {
  if (object.shape === 'plane') return STACKING.heights.plane;
  if (object.shape === 'wall') return object.size[1];
  return STACKING.heights[object.shape] * object.scale;
}
export function topOf(object) {
  return object.position[1] + objectHeight(object) / 2;
}

// Height of the surface a new `candidate` would land on (0 = the floor).
// Cubes and planes rest on cubes and planes; everything else rests on planes only.
export function restBase(candidate, others) {
  const print = footprint(candidate);
  const stacks = candidate.shape === 'cube' || candidate.shape === 'plane';
  let base = 0;
  for (const other of others) {
    const isPlane = other.shape === 'plane';
    if (!(isPlane || (stacks && other.shape === 'cube'))) continue;
    if (footprintsOverlap(print, footprint(other))) base = Math.max(base, topOf(other));
  }
  return base;
}

// How high a standing player is at (x, z): on top of any plane under them.
export function groundHeight(x, z, objects) {
  let height = 0;
  for (const object of objects) {
    if (object.shape !== 'plane') continue;
    const dx = x - object.position[0];
    const dz = z - object.position[2];
    const cos = Math.cos(object.rotation || 0);
    const sin = Math.sin(object.rotation || 0);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= (object.size?.[0] || 1) / 2 && Math.abs(localZ) <= (object.size?.[1] || 1) / 2) {
      height = Math.max(height, topOf(object));
    }
  }
  return height;
}
