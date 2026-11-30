import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import Character from '../Avatar';
import { CAMERA, COLLISION, DIRECTIONS, HOP, PLAYER, TRAIL, VOICE } from './config';
import { voice } from '../../networking/voice';
import { clampCell, shortestAngle } from './helpers';
import { groundHeight } from './stacking';
import { resolveCollisions } from './collision';
import { HopAnimator } from './HopAnimator';
import { aberrateScreen } from '../../aberration';
import { Slimy, SLIME, applySlime, useSlimeDrops } from './slime';

// RIG
function useAvatarRig() {
  const root = useRef(null);
  const squash = useRef(null);
  const melt = useRef(null);
  const blob = useRef(null);
  return useMemo(() => ({
    root,
    squash,
    melt,
    blob,
    slime: 0,
    opacity: 1,
    head: null,
    apply({ x, z, lift, facing, squashXZ, squashY, opacity = 1, tilt = 0, talk = 0, slime = 0, slimeMotion = 0 }) {
      if (!root.current || !squash.current) return;
      if (!this.head) this.head = root.current.getObjectByName('part-head') || null;
      if (this.head) {
        this.head.scale.set(1 + VOICE.headWiden * talk, 1 - VOICE.headSquash * talk, 1 + VOICE.headWiden * talk);
      }
      root.current.position.set(x, lift, z);
      root.current.rotation.y = facing;
      squash.current.scale.set(squashXZ, squashY, squashXZ);
      squash.current.rotation.x = tilt;
      this.slime = slime;
      applySlime(melt.current, blob.current, slime, slimeMotion, performance.now() / 1000);
      if (opacity !== this.opacity) {
        this.opacity = opacity;
        root.current.traverse(node => {
          if (!node.isMesh) return;
          for (const material of [].concat(node.material)) {
            const transparent = opacity < 1;
            if (material.transparent !== transparent) {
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

function useTalk() {
  const smoothed = useRef(0);
  return (id, delta) => {
    const level = voice.level(id);
    const target = level > VOICE.talkThreshold ? Math.min(1, level / VOICE.talkFull) : 0;
    smoothed.current += (target - smoothed.current) * (1 - Math.exp(-VOICE.headSpeed * delta));
    return smoothed.current;
  };
}

const avatarRoots = new Map();

export function avatarFacing(id) {
  const avatar = avatarRoots.get(id);
  return avatar?.root.current ? avatar.root.current.rotation.y : null;
}

const isHead = event => /^part-(head|hat)$/.test(event.object?.name || '');

function AvatarRig({ rig, scale, appearance, playerId, onSelect, slimy }) {
  useLayoutEffect(() => {
    avatarRoots.set(playerId, { root: rig.root, scale, rig });
    return () => { avatarRoots.delete(playerId); };
  }, [playerId, scale]);
  const handlers = onSelect ? {
    onClick: event => {
      if (!isHead(event)) return;
      event.stopPropagation();
      onSelect(playerId, event.nativeEvent.clientX, event.nativeEvent.clientY);
    },
    onPointerOver: event => { if (isHead(event)) document.body.style.cursor = 'pointer'; },
    onPointerOut: () => { document.body.style.cursor = ''; },
  } : {};
  return (
    <group ref={rig.root} {...handlers}>
      <group ref={rig.squash}>
        <group position={[0, PLAYER.rootHeight * scale, 0]}>
          <group scale={PLAYER.baseScale * scale}>
            <Slimy appearance={appearance} meltRef={rig.melt} blobRef={rig.blob} enabled={slimy}><Character appearance={appearance} /></Slimy>
          </group>
        </group>
      </group>
    </group>
  );
}

// TRAIL
function pointBehind(path, distance) {
  let walked = 0;
  for (let index = path.length - 1; index > 0; index -= 1) {
    const from = path[index];
    const to = path[index - 1];
    const length = Math.hypot(from.x - to.x, from.z - to.z);
    if (walked + length >= distance) {
      const t = length > 0 ? (distance - walked) / length : 0;
      return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, f: to.f, strength: 1 };
    }
    walked += length;
  }
  return { ...path[0], strength: Math.min(1, walked / distance) };
}

function useTrail() {
  const rigs = TRAIL.ghosts.map(() => useAvatarRig());
  const state = useRef({
    points: [],
    ghosts: TRAIL.ghosts.map(() => ({ alpha: 0, x: 0, z: 0, f: 0, strength: 0 })),
  });
  const longest = Math.max(...TRAIL.ghosts.map(ghost => ghost.tiles));
  return useMemo(() => ({
    rigs,
    step({ x, z, facing, moving, delta, objects, reset }) {
      const s = state.current;
      const { points } = s;
      if (reset) { points.length = 0; s.ghosts.forEach(ghost => { ghost.alpha = 0; }); }
      if (moving) {
        const last = points[points.length - 1];
        if (!last) points.push({ x, z, f: facing });
        else {
          const gap = Math.hypot(x - last.x, z - last.z);
          if (gap > TRAIL.jump) { points.length = 0; s.ghosts.forEach(ghost => { ghost.alpha = 0; }); points.push({ x, z, f: facing }); }
          else if (gap >= TRAIL.sample) points.push({ x, z, f: facing });
        }
        const path = [...points, { x, z, f: facing }];
        TRAIL.ghosts.forEach((setting, index) => {
          Object.assign(s.ghosts[index], pointBehind(path, setting.tiles));
        });
        let kept = 0;
        for (let index = points.length - 1; index > 0; index -= 1) {
          kept += Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z);
          if (kept > longest + 1) { points.splice(0, index - 1); break; }
        }
      }
      let anyVisible = false;
      TRAIL.ghosts.forEach((setting, index) => {
        const ghost = s.ghosts[index];
        const target = moving ? setting.opacity * ghost.strength : 0;
        ghost.alpha += (target - ghost.alpha) * (1 - Math.exp(-(target > ghost.alpha ? TRAIL.rise : TRAIL.fall) * delta));
        const rig = rigs[index];
        const root = rig.root.current;
        if (!root) return;
        root.visible = ghost.alpha > 0.01;
        if (!root.visible) return;
        anyVisible = true;
        rig.apply({
          x: ghost.x, z: ghost.z, lift: groundHeight(ghost.x, ghost.z, objects),
          facing: ghost.f, squashXZ: 1, squashY: 1, opacity: ghost.alpha,
        });
      });
      if (!moving && !anyVisible) points.length = 0;
    },
  }), [rigs.length]);
}

function GhostAvatar({ rig, scale, appearance }) {
  useLayoutEffect(() => { if (rig.root.current) rig.root.current.visible = false; }, []);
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

// LOCAL
export function PlayerController({ bounds, localPlayer, objects, collide, gridMovement, teleport, onMove, onTeleport, posing, locked }) {
  const rig = useAvatarRig();
  const startX = localPlayer?.position?.[0] || 0;
  const startZ = localPlayer?.position?.[2] || 0;
  const [animator] = useState(() => new HopAnimator(startX, startZ));
  const ground = useRef(0);
  const talkOf = useTalk();
  const trail = useTrail();

  const position = useRef(new THREE.Vector3(startX, 0, startZ));
  const keys = useRef(new Set());
  const held = useRef([]);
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
  animator.pose = Boolean(posing);
  const lockedRef = useRef(false);
  lockedRef.current = Boolean(locked);
  useEffect(() => { if (locked) { keys.current.clear(); held.current = []; } }, [locked]);
  const drops = useSlimeDrops(appearance, avatarScale);
  const radius = COLLISION.playerRadius * avatarScale;

  // HELPERS
  function blockedAt(x, z) {
    if (!collide || !objects.length) return false;
    scratch.current.set(x, 0, z);
    return resolveCollisions(scratch.current, radius, objects);
  }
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

  // KEYBOARD
  useEffect(() => {
    function onKeyDown(event) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '') || document.querySelector('.avatar-editor') || lockedRef.current) return;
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

  // SYNC
  useLayoutEffect(() => {
    rig.apply({ x: startX, z: startZ, lift: 0, facing: 0, squashXZ: 1, squashY: 1 });
  }, []);

  useEffect(() => {
    if (localPlayer && keys.current.size === 0 && !animator.busy) {
      placeAt(localPlayer.position[0], localPlayer.position[2]);
    }
  }, [localPlayer?.position?.[0], localPlayer?.position?.[2]]);

  useEffect(() => {
    if (!teleport) return;
    const [cellX, cellZ] = nearestFreeCell(teleport.x, teleport.z);
    animator.warpTo(cellX, cellZ);
    aberrateScreen();
    onTeleport([cellX, 0, cellZ]);
  }, [teleport?.id]);

  useEffect(() => {
    if (!gridMovement) return;
    const [cellX, cellZ] = nearestFreeCell(position.current.x, position.current.z);
    placeAt(cellX, cellZ);
    onMove([cellX, 0, cellZ]);
  }, [gridMovement]);

  // GRID
  function startHop() {
    const direction = DIRECTIONS[held.current[held.current.length - 1]];
    if (!direction) return false;
    faceTarget.current = Math.atan2(direction[0], direction[1]);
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
        if (blockedAt(animator.x, animator.z)) {
          const [cellX, cellZ] = nearestFreeCell(animator.x, animator.z);
          animator.teleport(cellX, cellZ);
          onMove([cellX, 0, cellZ]);
        }
        if (!startHop()) break;
      }
      remaining = animator.advance(remaining);
    }
    animator.update(delta);
    position.current.set(animator.x, 0, animator.z);
  }

  // FREE
  function stepFree(delta, nowMs) {
    if (animator.busy) {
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
    if (collide && objects.length && resolveCollisions(pos, radius, objects)) {
      pos.x = clampCell(pos.x, bounds);
      pos.z = clampCell(pos.z, bounds);
      pushed = true;
    }
    if ((moving || pushed) && ((pushed && !moving) || nowMs - lastSent.current >= PLAYER.freeSendIntervalMs)) {
      lastSent.current = nowMs;
      onMove([pos.x, 0, pos.z]);
    }
    animator.track(pos.x, pos.z, moving);
    animator.update(delta);
  }

  // FRAME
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
      slime: animator.slime,
      slimeMotion: animator.slimeMotion,
      tilt: animator.tilt,
      talk: talkOf(localPlayer.id, delta),
    });
    if (animator.splatPending) {
      animator.splatPending = false;
      drops.burst({ x: position.current.x, z: position.current.z, y: ground.current, count: HOP.slime.burst });
    }
    if (animator.effect === 'slime') {
      drops.step({
        x: position.current.x, z: position.current.z, y: ground.current,
        active: animator.slime > SLIME.drops.activeAt && (held.current.length > 0 || animator.busy), delta,
      });
    } else drops.step({ x: 0, z: 0, y: 0, active: false, delta });
    if (animator.effect === 'fade') {
      trail.step({
        x: position.current.x, z: position.current.z, facing: facing.current,
        moving: held.current.length > 0 || animator.busy, delta, objects, reset: Boolean(animator.warp),
      });
    }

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

  return <>
    <AvatarRig rig={rig} scale={avatarScale} appearance={appearance} playerId={localPlayer.id} slimy={animator.effect === 'slime'} />
    {animator.effect === 'slime' && drops.node}
    {animator.effect === 'fade' && trail.rigs.map((ghost, index) => <GhostAvatar key={index} rig={ghost} scale={avatarScale} appearance={appearance} />)}
  </>;
}

// REMOTE
function RemotePlayer({ playerId, position, speed, scale, appearance, gridMovement, moveEffect, posing, objects, onSelect }) {
  const rig = useAvatarRig();
  const trail = useTrail();
  const movingNow = useRef(false);
  const [animator] = useState(() => new HopAnimator(position[0], position[2]));
  animator.effect = moveEffect || 'squash';
  animator.pose = Boolean(posing);
  const drops = useSlimeDrops(appearance, scale);
  const ground = useRef(0);
  const talkOf = useTalk();
  const queue = useRef([]);
  const lastCell = useRef([position[0], position[2]]);
  const glideTarget = useRef(new THREE.Vector3(position[0], 0, position[2]));
  const facing = useRef(0);
  const faceTarget = useRef(0);

  useLayoutEffect(() => {
    rig.apply({ x: position[0], z: position[2], lift: 0, facing: 0, squashXZ: 1, squashY: 1 });
  }, []);

  useEffect(() => {
    const [x, z] = [position[0], position[2]];
    glideTarget.current.set(x, 0, z);
    const [lastX, lastZ] = lastCell.current;
    const distance = Math.abs(x - lastX) + Math.abs(z - lastZ);
    if (distance < 1e-6) return;
    lastCell.current = [x, z];
    if (distance > PLAYER.remoteMaxHopDistance) {
      queue.current = [];
      animator.warpTo(x, z);
      return;
    }
    if (!gridMovement) return;
    queue.current.push([x, z]);
    if (queue.current.length > PLAYER.remoteQueueLimit) queue.current.shift();
  }, [position[0], position[2]]);

  useFrame((_, delta) => {
    movingNow.current = false;
    if (animator.warp) {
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
      movingNow.current = animator.busy || queue.current.length > 0;
    } else {
      const glide = 1 - Math.exp(-PLAYER.remoteGlide * delta);
      const dx = glideTarget.current.x - animator.x;
      const dz = glideTarget.current.z - animator.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.02) faceTarget.current = Math.atan2(dx, dz);
      animator.track(animator.x + dx * glide, animator.z + dz * glide, Math.abs(dx) + Math.abs(dz) > 0.02);
      animator.update(delta);
      movingNow.current = Math.abs(dx) + Math.abs(dz) > 0.02;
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
      slime: animator.slime,
      slimeMotion: animator.slimeMotion,
      tilt: animator.tilt,
      talk: talkOf(playerId, delta),
    });
    if (animator.splatPending) {
      animator.splatPending = false;
      drops.burst({ x: animator.x, z: animator.z, y: ground.current, count: HOP.slime.burst });
    }
    if (animator.effect === 'slime') {
      drops.step({
        x: animator.x, z: animator.z, y: ground.current,
        active: animator.slime > SLIME.drops.activeAt && movingNow.current, delta,
      });
    } else drops.step({ x: 0, z: 0, y: 0, active: false, delta });
    if (animator.effect === 'fade') {
      trail.step({
        x: animator.x, z: animator.z, facing: facing.current,
        moving: movingNow.current, delta, objects, reset: Boolean(animator.warp),
      });
    }
  });

  return <>
    <AvatarRig rig={rig} scale={scale} appearance={appearance} playerId={playerId} onSelect={onSelect} slimy={animator.effect === 'slime'} />
    {animator.effect === 'slime' && drops.node}
    {animator.effect === 'fade' && trail.rigs.map((ghost, index) => <GhostAvatar key={index} rig={ghost} scale={scale} appearance={appearance} />)}
  </>;
}

export function OtherPlayers({ players, myId, gridMovement, objects, onSelect }) {
  return players.filter(player => player.id !== myId && player.entered).map(player => (
    <RemotePlayer key={player.id} playerId={player.id} position={player.position} gridMovement={gridMovement}
      speed={player.settings?.speed || 4} scale={player.settings?.avatarScale || 1}
      appearance={player.settings?.appearance} moveEffect={player.settings?.moveEffect} posing={player.posing} objects={objects} onSelect={onSelect} />
  ));
}

export function NameTagTracker({ layer, lift = 0, bubble = false, feet = false }) {
  const point = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const container = layer.current;
    if (!container) return;
    for (const tag of container.children) {
      const avatar = avatarRoots.get(tag.dataset.id);
      if (!avatar?.root.current) { tag.style.visibility = 'hidden'; continue; }
      const { position } = avatar.root.current;
      if (feet) point.current.set(position.x, position.y, position.z).project(camera);
      else point.current.set(position.x, position.y + PLAYER.nameTagHeight * avatar.scale * (1 - HOP.slime.tagDrop * (avatar.rig.slime || 0)), position.z).project(camera);
      const x = (point.current.x * 0.5 + 0.5) * size.width;
      const y = (-point.current.y * 0.5 + 0.5) * size.height;
      tag.style.transform = `translate(${x}px, ${y - lift}px) translate(-50%, ${feet ? '0.6rem' : '-100%'})`;
      tag.style.visibility = point.current.z < 1 ? 'visible' : 'hidden';
      if (bubble || feet) continue;
      tag.style.opacity = avatar.rig.opacity;
      tag.classList.toggle('is-speaking', voice.level(tag.dataset.id) > VOICE.talkThreshold);
    }
  });
  return null;
}
