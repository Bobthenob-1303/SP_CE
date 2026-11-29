import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import { OBJECT, POPOVER, ROOM, STACKING, TELEPORT } from './config';
import { clampCell, clampEdge, clamp, snapValue, wheelDelta } from './helpers';
import { objectHeight, restBase } from './stacking';
import { useModelScene } from './models';

// ==========================================
// FLOOR, LIGHTS AND SHARED OBJECTS
// ==========================================
export function Ground({ floorColor, showGrid, bounds }) {
  const gridColor = useMemo(() => {
    const color = new THREE.Color(floorColor);
    const { l } = color.getHSL({ h: 0, s: 0, l: 0 });
    return color.offsetHSL(0, 0, l > 0.5 ? -ROOM.gridContrast : ROOM.gridContrast).getHex();
  }, [floorColor]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.centre, 0, bounds.centre]} receiveShadow>
        <planeGeometry args={[bounds.size, bounds.size]} />
        <meshStandardMaterial color={floorColor} />
      </mesh>
      {showGrid && <gridHelper args={[bounds.size, bounds.size, gridColor, gridColor]}
        position={[bounds.centre, 0.008, bounds.centre]} />}
    </group>
  );
}

export function SceneLights({ brightness }) {
  return <>
    <ambientLight intensity={ROOM.lightIntensity * brightness} />
    <directionalLight position={ROOM.keyLightPosition} intensity={ROOM.keyLightIntensity * brightness} castShadow />
  </>;
}

export const shapeColor = object => object.color || OBJECT.colors[object.shape];

function ObjectGeometry({ shape, size }) {
  if (shape === 'sphere') return <sphereGeometry args={[0.5, OBJECT.sphereSegments, OBJECT.sphereSegments]} />;
  if (shape === 'pyramid') return <coneGeometry args={[STACKING.pyramidRadius, STACKING.heights.pyramid, 4]} />;
  if (shape === 'hexagon') return <cylinderGeometry args={[OBJECT.hexagonRadius, OBJECT.hexagonRadius, STACKING.heights.hexagon, 6]} />;
  if (shape === 'plane') return <boxGeometry args={[size?.[0] || 1, STACKING.heights.plane, size?.[1] || 1]} />;
  if (shape === 'wall') return <boxGeometry args={[size?.[0] || 1, size?.[1] || 1, OBJECT.wallThickness]} />;
  return <boxGeometry args={[1, 1, 1]} />;
}

// A custom model: sits on the object's base, and shows a pale box until the file has loaded.
function ModelBody({ model }) {
  const scene = useModelScene(model);
  return <group position={[0, -0.5, 0]}>
    {scene ? <primitive object={scene} /> : <mesh position={[0, 0.5, 0]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={OBJECT.colors.model} transparent opacity={0.4} />
    </mesh>}
  </group>;
}

// One placed object. Double click opens its panel, dragging moves it, the wheel rotates it.
function SharedObjectBase({ bounds, model, object, active, placing, snap, rotatable,
  onActivate, onHover, onUpdate, onSpin }) {
  const dragging = useRef(false);
  const dragPlane = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const point = useRef(new THREE.Vector3());
  const grabOffset = useRef(new THREE.Vector3());

  // While placing a new object, existing objects ignore the pointer so the hologram can go anywhere.
  function onPointerDown(event) {
    if (placing) return;
    event.stopPropagation();
    if (!active) onActivate(null); // pressing a different object closes the open panel
    dragging.current = true;
    event.target.setPointerCapture(event.pointerId);
    // Drag on a plane through the object, so raised objects follow the cursor.
    dragPlane.current.constant = -object.position[1];
    if (event.ray.intersectPlane(dragPlane.current, point.current)) {
      grabOffset.current.set(object.position[0] - point.current.x, 0, object.position[2] - point.current.z);
    }
  }
  function onPointerMove(event) {
    if (placing || !dragging.current) return;
    event.stopPropagation();
    if (!event.ray.intersectPlane(dragPlane.current, point.current)) return;
    const x = clampEdge(snapValue(point.current.x + grabOffset.current.x, snap), bounds);
    const z = clampEdge(snapValue(point.current.z + grabOffset.current.z, snap), bounds);
    onUpdate(object.id, { position: [x, object.position[1], z] });
  }
  function onPointerUp(event) {
    dragging.current = false;
    if (event?.target?.hasPointerCapture?.(event.pointerId)) {
      event.target.releasePointerCapture(event.pointerId);
    }
  }
  function onPointerOver(event) {
    if (placing) return;
    event.stopPropagation();
    onHover(object.id);
  }
  function onDoubleClick(event) {
    if (placing) return;
    event.stopPropagation();
    onActivate(object.id); // double click opens the edit panel
  }
  function onWheel(event) {
    if (placing || !rotatable) return;
    event.stopPropagation();
    onSpin(object.id, wheelDelta(event.nativeEvent));
  }

  return (
    <group position={object.position} scale={object.scale} rotation={[0, object.rotation || 0, 0]}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp} onLostPointerCapture={() => { dragging.current = false; }}
      onPointerOver={onPointerOver} onDoubleClick={onDoubleClick} onPointerOut={() => onHover(null)} onWheel={onWheel}>
      {object.shape === 'model'
        ? <ModelBody model={model} />
        : <mesh castShadow receiveShadow>
          <ObjectGeometry shape={object.shape} size={object.size} />
          <meshStandardMaterial color={active ? OBJECT.highlight : shapeColor(object)} />
        </mesh>}
    </group>
  );
}

// Memoised: an object only re-renders when it (or its props) changes, not every time a player moves.
export const SharedObject = memo(SharedObjectBase);

// ==========================================
// HOVER PANEL TRACKER
// The panel is plain HTML outside the canvas; this keeps it glued above the active object.
// ==========================================
export function PopoverTracker({ object, panelRef }) {
  const projected = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const panel = panelRef.current;
    if (!panel) return;
    const top = object.position[1] + objectHeight(object) / 2;
    projected.current.set(object.position[0], top, object.position[2]).project(camera);
    const x = (projected.current.x * 0.5 + 0.5) * size.width;
    const y = (-projected.current.y * 0.5 + 0.5) * size.height;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const left = clamp(x - width / 2, POPOVER.edge, Math.max(POPOVER.edge, size.width - width - POPOVER.edge));
    const lowest = Math.max(POPOVER.top, size.height - height - POPOVER.bottom);
    const above = clamp(y - height - POPOVER.gap, POPOVER.top, lowest);
    panel.style.transform = `translate(${left}px, ${above}px)`;
    panel.style.visibility = projected.current.z < 1 ? 'visible' : 'hidden';
  });
  return null;
}

// ==========================================
// TELEPORT TILE
// While SHIFT is held a red 2 x 2 tile follows the cursor; clicking teleports the player to the
// cell under the cursor (which is inside the tile).
// ==========================================
export function TeleportMarker({ bounds, disabled, onTeleport }) {
  const tile = useRef(null);
  const cursor = useRef(null); // where the mouse is on the floor: { x, z }

  // The tile's first cell on one axis: its corners sit on grid lines and it stays on the floor.
  const firstCell = value => clamp(Math.floor(value), bounds.min, bounds.max - (TELEPORT.size - 1));
  // The cell the player lands on: the one under the cursor.
  const targetCell = value => clampCell(Math.round(value), bounds);

  useFrame(() => {
    if (!cursor.current || !tile.current) return;
    const middle = (TELEPORT.size - 1) / 2; // a 2 x 2 tile is centred between its two cells
    tile.current.position.set(firstCell(cursor.current.x) + middle, TELEPORT.lift, firstCell(cursor.current.z) + middle);
    tile.current.visible = true;
  });
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.centre, 0.03, bounds.centre]}
      onPointerMove={event => { event.stopPropagation(); cursor.current = { x: event.point.x, z: event.point.z }; }}
      onPointerDown={event => {
        if (event.nativeEvent.button !== 0) return;
        event.stopPropagation();
        if (disabled) return; // still cooling down
        onTeleport(targetCell(event.point.x), targetCell(event.point.z));
      }}>
      <planeGeometry args={[bounds.size + 1, bounds.size + 1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
    <group ref={tile} visible={false}>
      <mesh>
        <boxGeometry args={[TELEPORT.size, TELEPORT.thickness, TELEPORT.size]} />
        <meshBasicMaterial color={disabled ? TELEPORT.cooldownColor : TELEPORT.color} transparent opacity={TELEPORT.opacity} depthWrite={false} />
      </mesh>
      <mesh>
        <boxGeometry args={[TELEPORT.size, TELEPORT.thickness, TELEPORT.size]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        <Edges color={disabled ? TELEPORT.cooldownColor : TELEPORT.color} />
      </mesh>
    </group>
  </>;
}

// ==========================================
// PLACEMENT HOLOGRAM
// Follows the cursor and shows where the object will land, including on top of other
// objects. A click on the floor places it.
// ==========================================
export function PlacementGhost({ bounds, shape, color, rotation, snap, rotatable, objects, onPlace, onSpin }) {
  const ghost = useRef(null);
  const cursor = useRef(null); // last cell under the mouse: [x, z]
  const ghostSize = shape === 'wall' ? OBJECT.defaultWallTiles : OBJECT.defaultPlaneTiles;
  const height = objectHeight({ shape, scale: OBJECT.defaultScale, size: ghostSize });

  function toCell(point) {
    return [clampEdge(snapValue(point.x, snap), bounds), clampEdge(snapValue(point.z, snap), bounds)];
  }
  useFrame(() => {
    if (!cursor.current || !ghost.current) return;
    const [x, z] = cursor.current;
    const base = restBase({ shape, scale: OBJECT.defaultScale, rotation, size: ghostSize, position: [x, 0, z] }, objects);
    ghost.current.position.set(x, base + height / 2, z);
    ghost.current.visible = true;
  });

  return <>
    {/* Invisible floor that receives the mouse while placing */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.centre, 0.02, bounds.centre]}
      onPointerMove={event => { event.stopPropagation(); cursor.current = toCell(event.point); }}
      onPointerDown={event => {
        if (event.nativeEvent.button !== 0) return;
        event.stopPropagation();
        const [x, z] = toCell(event.point);
        onPlace(x, z, event.nativeEvent.shiftKey);
      }}
      onWheel={event => {
        if (!rotatable) return;
        event.stopPropagation();
        onSpin(wheelDelta(event.nativeEvent));
      }}>
      <planeGeometry args={[bounds.size + 1, bounds.size + 1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>

    <group ref={ghost} visible={false} rotation={[0, rotation, 0]}>
      <mesh>
        <ObjectGeometry shape={shape} size={ghostSize} />
        <meshBasicMaterial color={color} transparent opacity={OBJECT.ghostOpacity} depthWrite={false} />
      </mesh>
      {/* Outline: clean edges for the cube / pyramid, full wireframe for the sphere */}
      {shape === 'sphere'
        ? <mesh>
          <ObjectGeometry shape={shape} size={ghostSize} />
          <meshBasicMaterial color={color} wireframe />
        </mesh>
        : <mesh>
          <ObjectGeometry shape={shape} size={ghostSize} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          <Edges color={color} />
        </mesh>}
    </group>
  </>;
}
