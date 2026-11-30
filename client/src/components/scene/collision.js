import { COLLISION, OBJECT, STACKING } from './config';
import { clamp } from './helpers';
import { modelHull } from './models';

// COLLISION

export function resolveCollisions(pos, radius, objects) {
  let moved = false;
  for (let pass = 0; pass < COLLISION.passes; pass += 1) {
    let hit = false;
    for (const object of objects) {
      if (object.shape === 'plane') continue;
      if (object.shape === 'sphere') { if (pushOutOfSphere(pos, radius, object)) hit = true; continue; }
      const polygon = worldPolygon(object);
      if (polygon ? pushOutOfPolygon(pos, radius, polygon) : pushOutOfSquare(pos, radius, object)) hit = true;
    }
    if (!hit) break;
    moved = true;
  }
  return moved;
}

// SHAPES
const ring = (count, radius) => Array.from({ length: count }, (_, index) => {
  const theta = (index / count) * Math.PI * 2;
  return [radius * Math.sin(theta), radius * Math.cos(theta)];
});

function localPolygon(object) {
  switch (object.shape) {
    case 'hexagon': return ring(6, OBJECT.hexagonRadius * object.scale);
    case 'pyramid': return ring(4, STACKING.pyramidRadius * object.scale);
    case 'model': {
      const hull = modelHull(object.modelId);
      return hull ? hull.map(([x, z]) => [x * object.scale, z * object.scale]) : null;
    }
    default: return null;
  }
}

function worldPolygon(object) {
  const local = localPolygon(object);
  if (!local) return null;
  const angle = object.rotation || 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return local.map(([x, z]) => [object.position[0] + x * cos + z * sin, object.position[2] - x * sin + z * cos]);
}

function pushOutOfPolygon(pos, radius, polygon) {
  let area = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const [ax, az] = polygon[index];
    const [bx, bz] = polygon[(index + 1) % polygon.length];
    area += ax * bz - bx * az;
  }
  const sign = area >= 0 ? 1 : -1;
  let inside = true;
  let best = null;
  for (let index = 0; index < polygon.length; index += 1) {
    const [ax, az] = polygon[index];
    const [bx, bz] = polygon[(index + 1) % polygon.length];
    const ex = bx - ax;
    const ez = bz - az;
    const length2 = ex * ex + ez * ez || 1e-12;
    const t = clamp(((pos.x - ax) * ex + (pos.z - az) * ez) / length2, 0, 1);
    const px = ax + ex * t;
    const pz = az + ez * t;
    const distance = Math.hypot(pos.x - px, pos.z - pz);
    if ((ex * (pos.z - az) - ez * (pos.x - ax)) * sign < 0) inside = false;
    if (!best || distance < best.distance) {
      const length = Math.sqrt(length2);
      best = { distance, px, pz, nx: (ez / length) * sign, nz: (-ex / length) * sign };
    }
  }
  if (!best) return false;
  if (inside) {
    pos.x = best.px + best.nx * radius;
    pos.z = best.pz + best.nz * radius;
    return true;
  }
  if (best.distance >= radius) return false;
  const scale = radius / Math.max(best.distance, 1e-9);
  pos.x = best.px + (pos.x - best.px) * scale;
  pos.z = best.pz + (pos.z - best.pz) * scale;
  return true;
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
    outX = (localX < 0 ? -1 : 1) * (halfX + radius);
    outZ = localZ;
  } else {
    outX = localX;
    outZ = (localZ < 0 ? -1 : 1) * (halfZ + radius);
  }
  pos.x = ox + outX * cos + outZ * sin;
  pos.z = oz - outX * sin + outZ * cos;
  return true;
}
