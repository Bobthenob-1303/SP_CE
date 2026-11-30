import { useEffect, useMemo, useRef, useState } from 'react';
import { CAMERA } from './config';
import { avatarFacing } from './Players';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import voidImage from '../../assets/background/infinitevoid.jpg';

// INFINITE VOID BACKDROP
// The image is wrapped on a curved patch of a sphere that follows the camera.
// timings in ms: streaks start first, then the white flash rises (the view switches once it is fully white) and fades away
export const VOID_TIMING = { lead: 1500, rise: 1200, riseOff: 350 };

export const VOID = {
  radius: 70,
  centreBack: 0.3,
  spanX: 94,
  spanY: 59,
};

function curvedPatch() {
  const { radius, centreBack, spanX, spanY } = VOID;
  const phi = THREE.MathUtils.degToRad(spanX);
  const theta = THREE.MathUtils.degToRad(spanY);
  // centred on the camera's view direction (-z)
  const geometry = new THREE.SphereGeometry(radius, 56, 32, Math.PI * 1.5 - phi / 2, phi, Math.PI / 2 - theta / 2, theta);
  geometry.translate(0, 0, radius * centreBack);
  return geometry;
}

export default function VoidBackdrop() {
  const group = useRef(null);
  const [image, setImage] = useState(null);
  const geometry = useMemo(curvedPatch, []);

  useEffect(() => {
    let alive = true;
    new THREE.TextureLoader().load(voidImage, texture => {
      if (!alive) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.repeat.x = -1;
      texture.offset.x = 1;
      setImage(texture);
    });
    return () => { alive = false; };
  }, []);
  useEffect(() => () => image?.dispose(), [image]);
  useEffect(() => () => geometry.dispose(), []);

  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);
  });

  return <group ref={group}>
    {image && <mesh geometry={geometry} renderOrder={-1000} frustumCulled={false}>
      <meshBasicMaterial map={image} side={THREE.BackSide} depthWrite={false} toneMapped={false} fog={false} />
    </mesh>}
  </group>;
}

// STREAKS
// Tiny thin rectangles of light that sweep across the map in the direction the local player was facing when the void was switched on.
export const STREAKS = {
  count: 900,
  fullSeconds: 10,
  taperSeconds: 5,
  field: 70,
  minHeight: 0.2,
  maxHeight: 9,
  minLength: 1,
  maxLength: 3,
  width: 0.05,
  minSpeed: 20,
  maxSpeed: 45,
  fadeIn: 1,
  tint: [0.7, 0.88, 1],
};

export function VoidStreaks({ playerId }) {
  const mesh = useRef(null);
  const age = useRef(0);
  const angle = useRef(null);
  // unit vector from the scene towards the fixed follow camera, so the thin rectangles always face it
  const view = useMemo(() => new THREE.Vector3(...CAMERA.followOffset).normalize(), []);
  const data = useMemo(() => {
    const { count, field, minHeight, maxHeight, minLength, maxLength, minSpeed, maxSpeed, tint } = STREAKS;
    const fresh = Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * field,
      z: (Math.random() - 0.5) * field,
      y: minHeight + Math.random() * (maxHeight - minHeight),
      length: minLength + Math.random() * (maxLength - minLength),
      speed: minSpeed + Math.random() * (maxSpeed - minSpeed),
    }));
    const positions = new Float32Array(count * 12);
    const colors = new Float32Array(count * 12);
    const indices = new Uint16Array(count * 6);
    fresh.forEach((_, index) => {
      const strength = 0.5 + Math.random() * 0.5;
      for (let corner = 0; corner < 4; corner += 1) colors.set([tint[0] * strength, tint[1] * strength, tint[2] * strength], index * 12 + corner * 3);
      indices.set([0, 1, 2, 2, 1, 3].map(offset => offset + index * 4), index * 6);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return { fresh, positions, geometry };
  }, []);
  useEffect(() => () => data.geometry.dispose(), []);

  useFrame(({ camera }, delta) => {
    const step = Math.min(delta, 0.1);
    age.current += step;
    const object = mesh.current;
    if (!object) return;
    // full effect for the first 10 seconds, then 5 seconds of thinning out (fewer and dimmer) until nothing is left
    const taper = age.current <= STREAKS.fullSeconds ? 1 : Math.max(0, 1 - (age.current - STREAKS.fullSeconds) / STREAKS.taperSeconds);
    object.visible = taper > 0;
    if (!object.visible) return;
    const active = Math.ceil(STREAKS.count * taper);
    data.geometry.setDrawRange(0, active * 6);
    object.material.opacity = Math.min(1, age.current / STREAKS.fadeIn) * Math.sqrt(taper);

    // the direction is fixed when the void is switched on (the way the player is facing then) and never changes
    if (angle.current === null) angle.current = avatarFacing(playerId) ?? Math.atan2(CAMERA.followOffset[2], -CAMERA.followOffset[0]);
    const dx = Math.sin(angle.current);
    const dz = Math.cos(angle.current);
    // sideways in the picture: perpendicular to both the travel direction and the view
    const sx = dz * view.y;
    const sy = dx * view.z - dz * view.x;
    const sz = -dx * view.y;
    const sideLength = Math.hypot(sx, sy, sz) || 1;
    const half = STREAKS.width / 2 / sideLength;

    const focusX = camera.position.x - CAMERA.followOffset[0];
    const focusZ = camera.position.z - CAMERA.followOffset[2];
    const { field } = STREAKS;
    for (let index = 0; index < active; index += 1) {
      const streak = data.fresh[index];
      streak.x += dx * streak.speed * step;
      streak.z += dz * streak.speed * step;
      if (streak.x - focusX > field / 2) streak.x -= field; else if (streak.x - focusX < -field / 2) streak.x += field;
      if (streak.z - focusZ > field / 2) streak.z -= field; else if (streak.z - focusZ < -field / 2) streak.z += field;
      const base = index * 12;
      const tailX = streak.x - dx * streak.length;
      const tailZ = streak.z - dz * streak.length;
      const p = data.positions;
      p[base] = tailX - sx * half; p[base + 1] = streak.y - sy * half; p[base + 2] = tailZ - sz * half;
      p[base + 3] = tailX + sx * half; p[base + 4] = streak.y + sy * half; p[base + 5] = tailZ + sz * half;
      p[base + 6] = streak.x - sx * half; p[base + 7] = streak.y - sy * half; p[base + 8] = streak.z - sz * half;
      p[base + 9] = streak.x + sx * half; p[base + 10] = streak.y + sy * half; p[base + 11] = streak.z + sz * half;
    }
    data.geometry.attributes.position.needsUpdate = true;
  });

  return <mesh ref={mesh} geometry={data.geometry} frustumCulled={false}>
    <meshBasicMaterial vertexColors transparent opacity={0} depthWrite={false} side={THREE.DoubleSide}
      blending={THREE.AdditiveBlending} toneMapped={false} />
  </mesh>;
}
