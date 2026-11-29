import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import Character from '../Avatar';
import { CAMERA, COLLISION, DIRECTIONS, PLAYER, VOICE } from './config';
import { voice } from '../../networking/voice';
import { clampCell, shortestAngle } from './helpers';
import { groundHeight } from './stacking';
import { resolveCollisions } from './collision';
import { HopAnimator } from './HopAnimator';

// ==========================================
// AVATAR RIG
// A rig is a few nested groups whose transforms are set straight from useFrame (no React
// re-render per frame):
//   root    -> position on the floor (+ hop height) and facing
//   squash  -> squash & stretch, pivoting at the floor
//   inner   -> lifts the model so its feet touch the floor, applies avatar size
// ==========================================
function useAvatarRig() {
  const root = useRef(null);
  const squash = useRef(null);
  return useMemo(() => ({
    root,
    squash,
    opacity: 1, // read by the name tag
    head: null,
    apply({ x, z, lift, facing, squashXZ, squashY, opacity = 1, tilt = 0, talk = 0 }) {
      if (!root.current || !squash.current) return;
      if (!this.head) this.head = root.current.getObjectByName('part-head') || null;
      if (this.head) { // talking: the head squashes a tiny bit
        this.head.scale.set(1 + VOICE.headWiden * talk, 1 - VOICE.headSquash * talk, 1 + VOICE.headWiden * talk);
      }
      root.current.position.set(x, lift, z);
      root.current.rotation.y = facing;
      squash.current.scale.set(squashXZ, squashY, squashXZ);
      squash.current.rotation.x = tilt;
      if (opacity !== this.opacity) { // fade effect: make every part see-through
        this.opacity = opacity;
        root.current.traverse(node => {
          if (!node.isMesh) return;
          for (const material of [].concat(node.material)) {
            const transparent = opacity < 1;
            if (material.transparent !== transparent) { // switching needs the shader rebuilt
              material.transparent = transparent;
              material.needsUpdate = true;
            }
            material.opacity = opacity;
          }
        });
      }
    },
  }), []);
}

// Smoothed 0-1 "how much is this player talking" for the head squash.
function useTalk() {
  const smoothed = useRef(0);
  return (id, delta) => {
    const level = voice.level(id);
    const target = level > VOICE.talkThreshold ? Math.min(1, level / VOICE.talkFull) : 0;
    smoothed.current += (target - smoothed.current) * (1 - Math.exp(-VOICE.headSpeed * delta));
    return smoothed.current;
  };
}

// Every avatar on screen, by player id, so the name tags can find where each one is.
const avatarRoots = new Map(); // id -> { root: ref to the avatar's group, scale, rig }

function AvatarRig({ rig, scale, appearance, playerId }) {
  useLayoutEffect(() => {
    avatarRoots.set(playerId, { root: rig.root, scale, rig });
    return () => { avatarRoots.delete(playerId); };
  }, [playerId, scale]);
  return (
    <group ref={rig.root}>
      <group ref={rig.squash}>
        <group position={[0, PLAYER.rootHeight * scale, 0]}>
          <group scale={PLAYER.baseScale * scale}><Character appearance={appearance} /></group>
        </group>
      </group>
    </group>
  );
}

// ==========================================
// LOCAL PLAYER
// Grid movement: one hop per cell, four directions, the most recently pressed key wins.
// Free movement: smooth walking in any direction.
// ==========================================
export function PlayerController({ bounds, localPlayer, objects, collide, gridMovement, teleport, onMove, onTeleport }) {
  const rig = useAvatarRig();
  const startX = localPlayer?.position?.[0] || 0;
  const startZ = localPlayer?.position?.[2] || 0;
  const [animator] = useState(() => new HopAnimator(startX, startZ));
  const ground = useRef(0); // how high the floor is under the player (planes are slightly raised)
  const talkOf = useTalk();

  const position = useRef(new THREE.Vector3(startX, 0, startZ)); // where the player is on the floor
  const keys = useRef(new Set());                                 // direction keys currently down
  const held = useRef([]);                                        // the same keys, oldest first
  const facing = useRef(0);
  const faceTarget = useRef(0);
  const lastSent = useRef(0);
  const scratch = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const cameraGoal = useRef(new THREE.Vector3());

  const speed = localPlayer?.settings?.speed || 4;
  const avatarScale = localPlayer?.settings?.avatarScale || 1;
  const appearance = localPlayer?.settings?.appearance;
  animator.effect = localPlayer?.settings?.moveEffect || 'squash';
  const radius = COLLISION.playerRadius * avatarScale;

  // ---------- helpers ----------
  function blockedAt(x, z) {
    if (!collide || !objects.length) return false;
    scratch.current.set(x, 0, z);
    return resolveCollisions(scratch.current, radius, objects);
  }
  // The closest cell that is not inside an object (used when a block is dropped on the player).
  function nearestFreeCell(x, z) {
    const centreX = clampCell(Math.round(x), bounds);
    const centreZ = clampCell(Math.round(z), bounds);
    if (!blockedAt(centreX, centreZ)) return [centreX, centreZ];
    for (let ring = 1; ring <= 8; ring += 1) {
      let best = null;
      let bestDistance = Infinity;
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (let dz = -ring; dz <= ring; dz += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cellX = centreX + dx;
          const cellZ = centreZ + dz;
          if (cellX < bounds.min || cellX > bounds.max || cellZ < bounds.min || cellZ > bounds.max) continue;
          if (blockedAt(cellX, cellZ)) continue;
          const distance = dx * dx + dz * dz;
          if (distance < bestDistance) { best = [cellX, cellZ]; bestDistance = distance; }
        }
      }
      if (best) return best;
    }
    return [centreX, centreZ];
  }
  function placeAt(x, z) {
    animator.teleport(x, z);
    position.current.set(x, 0, z);
  }

  // ---------- keyboard ----------
  useEffect(() => {
    function onKeyDown(event) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '')) return;
      const key = event.key.toLowerCase();
      if (!DIRECTIONS[key]) return;
      event.preventDefault();
      keys.current.add(key);
      if (!held.current.includes(key)) held.current.push(key);
    }
    function onKeyUp(event) {
      const key = event.key.toLowerCase();
      keys.current.delete(key);
      held.current = held.current.filter(item => item !== key);
    }
    function onBlur() { keys.current.clear(); held.current = []; }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // ---------- syncing with the server ----------
  useLayoutEffect(() => { // first frame: put the avatar where it starts
    rig.apply({ x: startX, z: startZ, lift: 0, facing: 0, squashXZ: 1, squashY: 1 });
  }, []);

  useEffect(() => { // the server's position wins while standing still
    if (localPlayer && keys.current.size === 0 && !animator.busy) {
      placeAt(localPlayer.position[0], localPlayer.position[2]);
    }
  }, [localPlayer?.position?.[0], localPlayer?.position?.[2]]);

  useEffect(() => { // a teleport request from the red tile: jump to the nearest free cell there
    if (!teleport) return;
    const [cellX, cellZ] = nearestFreeCell(teleport.x, teleport.z);
    animator.warpTo(cellX, cellZ); // bounce / fade / drop in, depending on the move effect
    onTeleport([cellX, 0, cellZ]);
  }, [teleport?.id]);

  useEffect(() => { // switching grid movement on snaps the player to the nearest free cell
    if (!gridMovement) return;
    const [cellX, cellZ] = nearestFreeCell(position.current.x, position.current.z);
    placeAt(cellX, cellZ);
    onMove([cellX, 0, cellZ]);
  }, [gridMovement]);

  // ---------- grid movement ----------
  // Starts a hop in the direction being held. Returns false if there is nothing to do.
  function startHop() {
    const direction = DIRECTIONS[held.current[held.current.length - 1]];
    if (!direction) return false;
    faceTarget.current = Math.atan2(direction[0], direction[1]); // turn even if blocked
    const cellX = Math.round(animator.x) + direction[0];
    const cellZ = Math.round(animator.z) + direction[1];
    if (cellX < bounds.min || cellX > bounds.max || cellZ < bounds.min || cellZ > bounds.max) return false;
    if (blockedAt(cellX, cellZ)) return false;
    animator.start(cellX, cellZ, speed);
    onMove([cellX, 0, cellZ]);
    return true;
  }
  function stepGrid(delta) {
    let remaining = Math.min(delta, PLAYER.maxFrameSeconds);
    for (let guard = 0; remaining > 0 && guard < 4; guard += 1) {
      if (!animator.busy) {
        if (blockedAt(animator.x, animator.z)) { // a block landed on us: step out of it
          const [cellX, cellZ] = nearestFreeCell(animator.x, animator.z);
          animator.teleport(cellX, cellZ);
          onMove([cellX, 0, cellZ]);
        }
        if (!startHop()) break;
      }
      remaining = animator.advance(remaining); // leftover time flows into the next hop
    }
    animator.update(delta);
    position.current.set(animator.x, 0, animator.z);
  }

  // ---------- free movement ----------
  function stepFree(delta, nowMs) {
    if (animator.busy) { // the bounce after a teleport plays out first
      animator.advance(delta);
      animator.update(delta);
      position.current.set(animator.x, 0, animator.z);
      return;
    }
    const down = keys.current;
    const dx = Number(down.has('d') || down.has('arrowright')) - Number(down.has('a') || down.has('arrowleft'));
    const dz = Number(down.has('s') || down.has('arrowdown')) - Number(down.has('w') || down.has('arrowup'));
    const pos = position.current;
    const moving = dx !== 0 || dz !== 0;
    let pushed = false;
    if (moving) {
      const length = Math.hypot(dx, dz);
      pos.x = clampCell(pos.x + (dx / length) * speed * delta, bounds);
      pos.z = clampCell(pos.z + (dz / length) * speed * delta, bounds);
      faceTarget.current = Math.atan2(dx, dz);
    }
    // Runs every frame, so an object dropped onto the player also pushes them out.
    if (collide && objects.length && resolveCollisions(pos, radius, objects)) {
      pos.x = clampCell(pos.x, bounds);
      pos.z = clampCell(pos.z, bounds);
      pushed = true;
    }
    if ((moving || pushed) && ((pushed && !moving) || nowMs - lastSent.current >= PLAYER.freeSendIntervalMs)) {
      lastSent.current = nowMs;
      onMove([pos.x, 0, pos.z]);
    }
    animator.track(pos.x, pos.z, moving); // keep the animator in step in case grid movement is switched back on
    animator.update(delta);
  }

  // ---------- every frame ----------
  useFrame(({ camera, clock }, delta) => {
    if (gridMovement) stepGrid(delta);
    else stepFree(delta, clock.elapsedTime * 1000);

    facing.current += shortestAngle(facing.current, faceTarget.current) * Math.min(1, delta * PLAYER.turnSpeed);
    ground.current += (groundHeight(animator.x, animator.z, objects) - ground.current) * (1 - Math.exp(-20 * delta));
    rig.apply({
      x: position.current.x,
      z: position.current.z,
      lift: animator.lift * avatarScale + ground.current,
      facing: facing.current,
      squashXZ: animator.scaleXZ,
      squashY: animator.scaleY,
      opacity: animator.opacity,
      tilt: animator.tilt,
      talk: talkOf(localPlayer.id, delta),
    });

    // the camera follows the player on the floor (not the hop)
    look.current.copy(position.current);
    look.current.y += CAMERA.lookHeight;
    cameraGoal.current.set(
      position.current.x + CAMERA.followOffset[0],
      CAMERA.followOffset[1],
      position.current.z + CAMERA.followOffset[2],
    );
    camera.position.lerp(cameraGoal.current, 1 - Math.exp(-CAMERA.smoothing * delta));
    camera.lookAt(look.current);
  });

  return <AvatarRig rig={rig} scale={avatarScale} appearance={appearance} playerId={localPlayer.id} />;
}

// ==========================================
// THE OTHER PLAYER
// The server only tells us which cell they are in, so each new cell becomes a hop here.
// In free movement mode their position is smoothed instead.
// ==========================================
function RemotePlayer({ playerId, position, speed, scale, appearance, gridMovement, moveEffect, objects }) {
  const rig = useAvatarRig();
  const [animator] = useState(() => new HopAnimator(position[0], position[2]));
  animator.effect = moveEffect || 'squash';
  const ground = useRef(0);
  const talkOf = useTalk();
  const queue = useRef([]);                                       // cells still to hop to
  const lastCell = useRef([position[0], position[2]]);
  const glideTarget = useRef(new THREE.Vector3(position[0], 0, position[2]));
  const facing = useRef(0);
  const faceTarget = useRef(0);

  useLayoutEffect(() => {
    rig.apply({ x: position[0], z: position[2], lift: 0, facing: 0, squashXZ: 1, squashY: 1 });
  }, []);

  useEffect(() => { // a new position arrived from the server
    const [x, z] = [position[0], position[2]];
    glideTarget.current.set(x, 0, z);
    const [lastX, lastZ] = lastCell.current;
    const distance = Math.abs(x - lastX) + Math.abs(z - lastZ);
    if (distance < 1e-6) return;
    lastCell.current = [x, z];
    if (distance > PLAYER.remoteMaxHopDistance) { // too far to be a single hop: someone teleported
      queue.current = [];
      animator.warpTo(x, z);
      return;
    }
    if (!gridMovement) return;
    queue.current.push([x, z]);
    if (queue.current.length > PLAYER.remoteQueueLimit) queue.current.shift();
  }, [position[0], position[2]]);

  useFrame((_, delta) => {
    if (animator.warp) { // a teleport arrival is playing
      animator.advance(delta);
      animator.update(delta);
    } else if (gridMovement) {
      let remaining = Math.min(delta, PLAYER.maxFrameSeconds);
      for (let guard = 0; remaining > 0 && guard < 4; guard += 1) {
        if (!animator.busy) {
          const next = queue.current.shift();
          if (!next) break;
          faceTarget.current = Math.atan2(next[0] - animator.x, next[1] - animator.z);
          animator.start(next[0], next[1], speed);
        }
        remaining = animator.advance(remaining);
      }
      animator.update(delta);
    } else {
      const glide = 1 - Math.exp(-PLAYER.remoteGlide * delta);
      const dx = glideTarget.current.x - animator.x;
      const dz = glideTarget.current.z - animator.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.02) faceTarget.current = Math.atan2(dx, dz);
      animator.track(animator.x + dx * glide, animator.z + dz * glide, Math.abs(dx) + Math.abs(dz) > 0.02);
      animator.update(delta);
    }
    facing.current += shortestAngle(facing.current, faceTarget.current) * Math.min(1, delta * PLAYER.turnSpeed);
    ground.current += (groundHeight(animator.x, animator.z, objects) - ground.current) * (1 - Math.exp(-20 * delta));
    rig.apply({
      x: animator.x,
      z: animator.z,
      lift: animator.lift * scale + ground.current,
      facing: facing.current,
      squashXZ: animator.scaleXZ,
      squashY: animator.scaleY,
      opacity: animator.opacity,
      tilt: animator.tilt,
      talk: talkOf(playerId, delta),
    });
  });

  return <AvatarRig rig={rig} scale={scale} appearance={appearance} playerId={playerId} />;
}

export function OtherPlayers({ players, myId, gridMovement, objects }) {
  return players.filter(player => player.id !== myId && player.entered).map(player => (
    <RemotePlayer key={player.id} playerId={player.id} position={player.position} gridMovement={gridMovement}
      speed={player.settings?.speed || 4} scale={player.settings?.avatarScale || 1}
      appearance={player.settings?.appearance} moveEffect={player.settings?.moveEffect} objects={objects} />
  ));
}

// Keeps each username (plain HTML in `layer`, see Room.jsx) floating above its avatar's head.
export function NameTagTracker({ layer }) {
  const point = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const container = layer.current;
    if (!container) return;
    for (const tag of container.children) {
      const avatar = avatarRoots.get(tag.dataset.id);
      if (!avatar?.root.current) { tag.style.visibility = 'hidden'; continue; }
      const { position } = avatar.root.current;
      point.current.set(position.x, position.y + PLAYER.nameTagHeight * avatar.scale, position.z).project(camera);
      const x = (point.current.x * 0.5 + 0.5) * size.width;
      const y = (-point.current.y * 0.5 + 0.5) * size.height;
      tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      tag.style.visibility = point.current.z < 1 ? 'visible' : 'hidden';
      tag.style.opacity = avatar.rig.opacity;
      tag.classList.toggle('is-speaking', voice.level(tag.dataset.id) > VOICE.talkThreshold);
    }
  });
  return null;
}
