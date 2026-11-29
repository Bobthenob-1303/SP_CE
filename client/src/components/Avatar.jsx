import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { normalizeAppearance } from './avatarParts';

/* ==========================================
   VARIABLES — EDIT EVERYTHING HERE
========================================== */

// CHARACTER
const AVATAR = {
  position: [0, -0.1, 0],
  rotation: [0, 0, 0],
  scale: 0.8,
};

// Where each part sits and how big it is (width, height, depth).
const HEAD = { position: [0, 1.7, 0], size: [1.2, 1, 0.8] };
const TORSO = { position: [0, 0.45, 0], size: [0.92, 1, 0.92] };
const ARM = { position: [0.9, 0.45, 0], size: [0.36, 1, 0.36] };   // the left arm is the mirror image
const LEG = { position: [0.4, -0.8, 0], size: [0.4, 1, 0.4] };
const HAT = { size: [1.2, 0.8, 1.2], flatSize: [0.9, 0.6, 0.9] }; // sits on top of the head

// Shape details
const SHAPE = {
  roundSegments: 24,
  cornerRadius: 0.28,     // curved edges: fraction of the thinnest side
  bevelRadius: 0.2,       // beveled edges: fraction of the thinnest side
  cornerDetail: 6,        // how smooth the curved corners are
  highlight: '#ffffff',   // glow on the part being hovered in the customiser
  highlightStrength: 0.25,
};

/* ==========================================
   SHAPE BUILDER
   Returns a geometry already scaled to `size` and centred on the origin.
========================================== */
function makeGeometry(kind, [w, h, d]) {
  const thinnest = Math.min(w, d);
  switch (kind) {
    case 'sphere': return new THREE.SphereGeometry(1, SHAPE.roundSegments, 16).scale(w / 2, h / 2, d / 2);
    case 'cylinder': return new THREE.CylinderGeometry(0.5, 0.5, 1, SHAPE.roundSegments).scale(w, h, d);
    case 'prism': return new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateY(Math.PI).scale(w * 1.15, h, d * 1.15);
    case 'hexagon': return new THREE.CylinderGeometry(0.5, 0.5, 1, 6).scale(w, h, d);
    case 'diamond': return new THREE.BoxGeometry(w, h, d).rotateY(Math.PI / 4);
    case 'rounded':
      return new RoundedBoxGeometry(w, h, d, SHAPE.cornerDetail, thinnest * SHAPE.cornerRadius);
    case 'bevel':
      return new RoundedBoxGeometry(w, h, d, 1, thinnest * SHAPE.bevelRadius);
    case 'triangle': { // a triangle seen from the front, with depth
      const outline = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2),
        new THREE.Vector2(0, h / 2)]);
      return new THREE.ExtrudeGeometry(outline, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
    }
    case 'pyramid': return new THREE.ConeGeometry(0.5, 1, 4).rotateY(Math.PI / 4).scale(w, h, d);
    case 'cone': return new THREE.ConeGeometry(0.5, 1, SHAPE.roundSegments).scale(w, h, d);
    case 'dome': return new THREE.SphereGeometry(0.5, SHAPE.roundSegments, 12, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(w, h * 2, d).translate(0, -h / 2, 0);
    default: return new THREE.BoxGeometry(w, h, d); // 'box'
  }
}

/* ==========================================
   PARTS
========================================== */
function PartMesh({ part, kind, size, color, position, highlight, onHover }) {
  const geometry = useMemo(() => makeGeometry(kind, size), [kind, size.join(',')]);
  const handlers = onHover ? {
    onPointerOver: event => { event.stopPropagation(); onHover(part); },
    onPointerOut: () => onHover(null),
  } : {};
  return (
    <mesh name={`part-${part}`} position={position} geometry={geometry} {...handlers}>
      <meshStandardMaterial color={color} emissive={SHAPE.highlight}
        emissiveIntensity={highlight ? SHAPE.highlightStrength : 0} />
    </mesh>
  );
}

/* ==========================================
   COMPLETE CHARACTER
   appearance: { head, torso, arms, legs, hat } each { shape, color }
   onPartHover / highlight are only used by the customisation page.
========================================== */
export function Character({ appearance, onPartHover, highlight }) {
  const look = useMemo(() => normalizeAppearance(appearance), [appearance]);
  const common = part => ({ part, highlight: highlight === part, onHover: onPartHover });
  const hatSize = look.hat.shape === 'pyramid' || look.hat.shape === 'cone' ? HAT.size : HAT.flatSize;
  const headTop = HEAD.position[1] + HEAD.size[1] / 2;
  return (
    <group position={AVATAR.position} rotation={AVATAR.rotation} scale={AVATAR.scale}>
      <PartMesh {...common('head')} kind={look.head.shape} size={HEAD.size} color={look.head.color}
        position={HEAD.position} />
      <PartMesh {...common('torso')} kind={look.torso.shape} size={TORSO.size} color={look.torso.color}
        position={TORSO.position} />
      <PartMesh {...common('arms')} kind={look.arms.shape} size={ARM.size} color={look.arms.color}
        position={ARM.position} />
      <PartMesh {...common('arms')} kind={look.arms.shape} size={ARM.size} color={look.arms.color}
        position={[-ARM.position[0], ARM.position[1], ARM.position[2]]} />
      <PartMesh {...common('legs')} kind={look.legs.shape} size={LEG.size} color={look.legs.color}
        position={LEG.position} />
      <PartMesh {...common('legs')} kind={look.legs.shape} size={LEG.size} color={look.legs.color}
        position={[-LEG.position[0], LEG.position[1], LEG.position[2]]} />
      {look.hat.shape !== 'none' && <PartMesh {...common('hat')} kind={look.hat.shape} size={hatSize}
        color={look.hat.color} position={[0, headTop + hatSize[1] / 2, 0]} />}
    </group>
  );
}

export default Character;

// Where a part is in the world (for placing UI beside it): its position, scaled and lifted like the model.
const PART_ANCHORS = {
  head: HEAD.position,
  torso: TORSO.position,
  arms: ARM.position,
  legs: LEG.position,
  hat: [0, HEAD.position[1] + HEAD.size[1] / 2 + HAT.size[1] / 2, 0],
};
export function partAnchor(part) {
  return PART_ANCHORS[part].map((value, axis) => value * AVATAR.scale + AVATAR.position[axis]);
}
