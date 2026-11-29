import { COLLISION, OBJECT, STACKING } from './config';
import { clamp } from './helpers';

// ==========================================
// PLAYER vs OBJECT COLLISION
// The player is a circle on the floor. Cubes and models are rotated squares, pyramids are rotated
// diamonds, spheres and hexagons are circles. Planes are flat floor tiles you can walk over.
// ==========================================

// Pushes the circle at `pos` (anything with x / z) out of every object. Returns true if it moved.
export function resolveCollisions(pos, radius, objects) {
  let moved = false;
  for (let pass = 0; pass < COLLISION.passes; pass += 1) {
    let hit = false;
    for (const object of objects) {
      if (object.shape === 'plane') continue;
      const round = object.shape === 'sphere' || object.shape === 'hexagon';
      if (round ? pushOutOfSphere(pos, radius, object) : pushOutOfSquare(pos, radius, object)) hit = true;
    }
    if (!hit) break;
    moved = true;
  }
  return moved;
}

function pushOutOfSphere(pos, radius, object) {
  const ox = object.position[0];
  const oz = object.position[2];
  const dx = pos.x - ox;
  const dz = pos.z - oz;
  const minDistance = 0.5 * object.scale + radius;
  const distance = Math.hypot(dx, dz);
  if (distance >= minDistance) return false;
  if (distance < 1e-6) {
    pos.x = ox + minDistance;
  } else {
    pos.x = ox + (dx / distance) * minDistance;
    pos.z = oz + (dz / distance) * minDistance;
  }
  return true;
}

// The cone's 4 base corners sit on the axes, so a pyramid is a square turned 45 degrees.
function pushOutOfSquare(pos, radius, object) {
  const ox = object.position[0];
  const oz = object.position[2];
  const pyramid = object.shape === 'pyramid';
  const wall = object.shape === 'wall';
  const halfX = wall ? object.size[0] / 2 : (pyramid ? STACKING.pyramidRadius / Math.SQRT2 : 0.5) * object.scale;
  const halfZ = wall ? OBJECT.wallThickness / 2 : halfX;
  const angle = (object.rotation || 0) + (pyramid ? Math.PI / 4 : 0);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // world -> object space
  const dx = pos.x - ox;
  const dz = pos.z - oz;
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const nearX = clamp(localX, -halfX, halfX);
  const nearZ = clamp(localZ, -halfZ, halfZ);
  const gapX = localX - nearX;
  const gapZ = localZ - nearZ;
  const distance = Math.hypot(gapX, gapZ);
  if (distance >= radius) return false;

  let outX;
  let outZ;
  if (distance > 1e-6) {
    outX = nearX + (gapX / distance) * radius;
    outZ = nearZ + (gapZ / distance) * radius;
  } else if (halfX - Math.abs(localX) < halfZ - Math.abs(localZ)) {
    // the centre is inside the square: leave through the nearest face
    outX = (localX < 0 ? -1 : 1) * (halfX + radius);
    outZ = localZ;
  } else {
    outX = localX;
    outZ = (localZ < 0 ? -1 : 1) * (halfZ + radius);
  }
  // object space -> world
  pos.x = ox + outX * cos + outZ * sin;
  pos.z = oz - outX * sin + outZ * cos;
  return true;
}
