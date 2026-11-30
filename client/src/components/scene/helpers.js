import { OBJECT } from './config';

// MATH
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const degToRad = degrees => (degrees * Math.PI) / 180;
export const radToDeg = radians => (radians * 180) / Math.PI;

export function snapValue(value, snap) {
  return snap ? Math.round(value / OBJECT.snapSize) * OBJECT.snapSize : value;
}
export function floorBounds(size) {
  const min = -Math.floor((size - 1) / 2);
  return { min, max: min + size - 1, size, centre: min + (size - 1) / 2 };
}
export const clampCell = (value, bounds) => clamp(value, bounds.min, bounds.max);
export const clampEdge = (value, bounds) => clamp(value, bounds.min - 0.5, bounds.max + 0.5);
export function wheelDelta(nativeEvent) {
  const raw = nativeEvent.deltaMode === 1 ? nativeEvent.deltaY * 33 : nativeEvent.deltaY;
  return clamp(raw, -OBJECT.wheelMaxDelta, OBJECT.wheelMaxDelta) * OBJECT.wheelRotateSpeed;
}
export function shortestAngle(from, to) {
  const difference = to - from;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}
