import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { normalizeAppearance } from '../avatarParts';

// SLIME
export const SLIME = {
  feetY: -1.14,
  radius: 0.8,
  height: 1.05,
  meltEnd: 0.75,
  blobFrom: 0.25,
  hideAt: 0.85,
  pancake: 0.88,
  bulge: 0.35,
  wobble: 0.035,
  slide: 0.3,
  spinSpeed: 3,
  motionEase: 10,
  drops: { max: 22, spacing: 0.45, life: 1.8, minSize: 0.16, maxSize: 0.34, spread: 0.9, activeAt: 0.6 },
  wobbleSpeed: 9,
  roughness: 0.22,
};

const smooth = (from, to, x) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

// Wraps a character: the character melts toward its feet while a blob in the torso colour grows in its place.
// Flat splat patches and small cubes around the base: [x, z, width, depth, height, turn]
const SPLAT = [
  [0, 0, 2.3, 2.1, 0.07, 0.2],
  [0.95, 0.55, 0.9, 0.7, 0.1, 0.7],
  [-0.9, 0.7, 0.8, 0.9, 0.09, -0.5],
  [0.2, -1.05, 1.1, 0.6, 0.08, 1.2],
  [-1.15, -0.5, 0.6, 0.7, 0.1, 0.4],
];
const BITS = [
  [1.15, -0.2, 0.34, 0.5],
  [-0.85, 1.05, 0.26, 1.1],
  [0.55, 1.2, 0.2, 0.3],
  [-1.3, 0.1, 0.22, 0.9],
  [0.1, -1.4, 0.28, 0.2],
  [1.05, 0.95, 0.16, 1.4],
  [0.95, 0.35, 0.42, 0.1],
  [-0.9, -0.2, 0.38, 0.6],
  [0.3, 0.95, 0.36, 1.0],
  [-0.4, -1.0, 0.32, 0.4],
  [1.3, 0.55, 0.18, 0.8],
  [-1.1, 0.75, 0.2, 0.2],
  [0.75, -0.95, 0.24, 1.3],
  [-0.15, 1.4, 0.15, 0.7],
  [1.4, -0.75, 0.16, 0.5],
  [-1.45, -0.7, 0.18, 1.2],
];

// Torso colour first, then the other parts' colours
export function slimePalette(appearance) {
  const look = normalizeAppearance(appearance);
  return [look.torso.color, look.head.color, look.arms.color, look.legs.color,
    look.hat.shape === 'none' ? look.head.color : look.hat.color];
}

// One unit cube and a small set of materials are shared by every piece, instead of one geometry and material per mesh
const CUBE = new THREE.BoxGeometry(1, 1, 1);

function useSlimeMaterials(appearance) {
  const key = slimePalette(appearance).join();
  const materials = useMemo(() => key.split(',').map(color => new THREE.MeshStandardMaterial({ color, roughness: SLIME.roughness })), [key]);
  useEffect(() => () => materials.forEach(material => material.dispose()), [materials]);
  return materials;
}

// The blob's pieces only exist while the player's move effect is slime
export function Slimy({ appearance, meltRef, blobRef, enabled = true, children }) {
  const mats = useSlimeMaterials(appearance);
  const pick = index => mats[index % mats.length];
  return <>
    <group ref={meltRef}>{children}</group>
    {enabled && <group ref={blobRef} position={[0, SLIME.feetY, 0]} visible={false}>
      <mesh name="part-head" geometry={CUBE} material={pick(0)} dispose={null}
        position={[0, SLIME.height / 2, 0]} scale={[SLIME.radius * 1.7, SLIME.height, SLIME.radius * 1.7]} />
      <group name="splat">
        {SPLAT.map(([x, z, w, d, h, turn], index) => (
          <mesh key={`p${index}`} name="part-head" geometry={CUBE} material={pick(index === 0 ? 0 : index + 1)} dispose={null}
            position={[x, h / 2, z]} rotation={[0, turn, 0]} scale={[w, h, d]} />
        ))}
        {BITS.map(([x, z, size, turn], index) => (
          <mesh key={`b${index}`} name="part-head" geometry={CUBE} material={pick(index % 3 === 0 ? 0 : index)} dispose={null}
            position={[x, size / 2, z]} rotation={[0, turn, 0]} scale={[size, size, size]} />
        ))}
      </group>
    </group>}
  </>;
}

// level: 0 = normal, 1 = fully slime
export function applySlime(melt, blob, level, motion, seconds) {
  if (melt) {
    const melted = smooth(0, SLIME.meltEnd, level);
    const height = 1 - SLIME.pancake * melted;
    const width = 1 + SLIME.bulge * melted;
    melt.scale.set(width, height, width);
    melt.position.y = SLIME.feetY * (1 - height);
    melt.visible = level < SLIME.hideAt;
  }
  if (blob) {
    const grown = smooth(SLIME.blobFrom, 1, level);
    blob.visible = grown > 0.001;
    if (!blob.visible) return;
    const jelly = Math.sin(seconds * SLIME.wobbleSpeed) * SLIME.wobble * grown;
    blob.scale.set(grown * (1 + jelly), grown * (1 - jelly * 1.3), grown * (1.12 - jelly));
    const splat = blob.getObjectByName('splat');
    if (splat) {
      // the splat only slides back and forth (no rotation) while the slime is moving, and settles back to centre when it stops
      const data = blob.userData;
      const step = Math.min(Math.max(seconds - (data.seconds ?? seconds), 0), 0.1);
      data.seconds = seconds;
      data.phase = (data.phase || 0) + step * SLIME.spinSpeed * motion;
      splat.position.z = Math.sin(data.phase) * SLIME.slide * motion;
    }
  }
}

// DROPS
// Small cubes in the avatar's colours dropped behind a moving slime; they shrink away.
export function useSlimeDrops(appearance, scale) {
  const group = useRef(null);
  const mats = useSlimeMaterials(appearance);
  const palette = useRef(mats);
  palette.current = mats;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const pool = useMemo(() => Array.from({ length: SLIME.drops.max }, (_, index) => index), []);
  const state = useRef({ drops: pool.map(() => ({ age: Infinity, life: 1, size: 0, x: 0, z: 0, y: 0 })), next: 0, last: null, walked: 0, color: 0, live: 0 });
  const spawn = (x, z, y, spread) => {
    const s = state.current;
    const g = group.current;
    if (!g) return;
    const unit = scaleRef.current;
    const drop = s.drops[s.next];
    const mesh = g.children[s.next];
    s.next = (s.next + 1) % SLIME.drops.max;
    const size = (SLIME.drops.minSize + Math.random() * (SLIME.drops.maxSize - SLIME.drops.minSize)) * unit;
    const angle = Math.random() * Math.PI * 2;
    const reach = Math.sqrt(Math.random()) * spread * unit;
    Object.assign(drop, { age: 0, life: SLIME.drops.life * (0.7 + Math.random() * 0.6), size,
      x: x + Math.cos(angle) * reach, z: z + Math.sin(angle) * reach, y });
    mesh.material = palette.current[s.color % palette.current.length];
    s.live = true;
    s.color += 1;
    mesh.rotation.y = Math.random() * Math.PI;
  };
  const api = useMemo(() => ({
    burst({ x, z, y, count }) {
      for (let index = 0; index < count; index += 1) spawn(x, z, y, SLIME.drops.spread * 1.3);
    },
    step({ x, z, y, active, delta }) {
      const s = state.current;
      const g = group.current;
      if (!g) return;
      if (!active && !s.live) { s.last = null; s.walked = 0; return; }
      const unit = scaleRef.current;
      if (active) {
        if (s.last) {
          const gap = Math.hypot(x - s.last.x, z - s.last.z);
          if (gap > 3) s.walked = 0;
          else s.walked += gap;
          if (s.walked >= SLIME.drops.spacing * unit) {
            s.walked = 0;
            spawn(x, z, y, SLIME.drops.spread);
          }
        }
        s.last = { x, z };
      } else { s.last = null; s.walked = 0; }
      let any = false;
      s.drops.forEach((drop, index) => {
        const mesh = g.children[index];
        drop.age += delta;
        const left = 1 - drop.age / drop.life;
        mesh.visible = left > 0;
        if (!mesh.visible) return;
        any = true;
        const size = drop.size * Math.pow(left, 0.7);
        mesh.scale.setScalar(size);
        mesh.position.set(drop.x, drop.y + size / 2, drop.z);
      });
      s.live = any;
    },
  }), []);
  const node = <group ref={group}>
    {pool.map(index => (
      <mesh key={index} geometry={CUBE} material={mats[index % mats.length]} dispose={null} visible={false} />
    ))}
  </group>;
  return { node, step: api.step, burst: api.burst };
}
