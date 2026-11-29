import { OBJECT } from './config';

// ==========================================
// SMALL MATH HELPERS
// ==========================================
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const degToRad = degrees => (degrees * Math.PI) / 180;
export const radToDeg = radians => (radians * 180) / Math.PI;

// The grid is one cell wide; with snapping on, positions jump from cell to cell.
export function snapValue(value, snap) {
  return snap ? Math.round(value / OBJECT.snapSize) * OBJECT.snapSize : value;
}
// The floor is size x size tiles. Tile centres are whole numbers from min to max (same maths as the server).
export function floorBounds(size) {
  const min = -Math.floor((size - 1) / 2);
  return { min, max: min + size - 1, size, centre: min + (size - 1) / 2 };
}
export const clampCell = (value, bounds) => clamp(value, bounds.min, bounds.max);
// Objects may overhang the outermost tile by half a cell.
export const clampEdge = (value, bounds) => clamp(value, bounds.min - 0.5, bounds.max + 0.5);
// Mouse wheel / trackpad movement -> radians to rotate.
export function wheelDelta(nativeEvent) {
  const raw = nativeEvent.deltaMode === 1 ? nativeEvent.deltaY * 33 : nativeEvent.deltaY;
  return clamp(raw, -OBJECT.wheelMaxDelta, OBJECT.wheelMaxDelta) * OBJECT.wheelRotateSpeed;
}
// Shortest signed angle from `from` to `to` (so avatars turn the short way round).
export function shortestAngle(from, to) {
  const difference = to - from;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}
