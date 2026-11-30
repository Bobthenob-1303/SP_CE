import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { useStableCallback } from './scene/hooks';
import { CAMERA, CATALOGUE, LABELS, OBJECT } from './scene/config';
import { bufferToBase64, loadLibrary, readModelFile, removeFromLibrary, saveToLibrary } from './scene/models';
import { degToRad, floorBounds } from './scene/helpers';
import { Ground, PlacementGhost, PopoverTracker, SceneLights, SharedObject, TeleportMarker } from './scene/World';
import { NameTagTracker, OtherPlayers, PlayerController } from './scene/Players';
import { MoveKeys, Joystick, TeleportButton, useCoarsePointer, ObjectPopover, ObjectToolbar, RoomHeader, VoicePanel } from './scene/RoomUI';
import { ChatBox, PeerMenu } from './scene/Social';
import AvatarEditor from './AvatarEditor';
import { PRESETS, loadPresetBuffer } from './scene/presets';
import { voice, volumeAt } from '../networking/voice';
import { BUBBLE, CHAT, RENDER, VOICE } from './scene/config';

function loadColors() {
  try {
    const saved = JSON.parse(localStorage.getItem(OBJECT.colorStorageKey) || '{}');
    return Object.fromEntries(Object.entries(saved).filter(([, value]) => /^#[0-9a-f]{6}$/i.test(value)));
  } catch { return {}; }
}

// SCENE
function RoomScene({ bubbleLayer, teleporting, cooling, teleport, onTeleport, onTeleportRequest, nameLayer, objects, models, players, myId, space, active, placing, ghostColor, ghostRotation, panelRef,
  onActivate, onHover, onDismiss, onUpdateObject, onSpin, onGhostSpin, onPlace, onMove, onPeer, posing }) {
  const localPlayer = players.find(player => player.id === myId);
  const bounds = useMemo(() => floorBounds(space.floorSize), [space.floorSize]);
  const [dpr, setDpr] = useState(RENDER.startDpr);
  const pixelated = RENDER.pixelate;
  return <Canvas shadows="basic" dpr={pixelated ? 1 / RENDER.pixelSize : dpr}
    gl={{ powerPreference: 'high-performance', antialias: !pixelated }}
    camera={{ position: CAMERA.followOffset, fov: CAMERA.fov }} onPointerMissed={onDismiss}>
    {!pixelated && <PerformanceMonitor onChange={({ factor }) => setDpr(Math.min(RENDER.maxDpr, Math.max(RENDER.minDpr, Math.round((RENDER.minDpr + (RENDER.maxDpr - RENDER.minDpr) * factor) * 10) / 10)))} />}
    <color attach="background" args={[space.backgroundColor]} />
    <SceneLights brightness={space.brightness} />
    <Ground bounds={bounds} floorColor={space.floorColor} showGrid={space.showGrid} />

    {objects.map(object => <SharedObject key={object.id} bounds={bounds} object={object} model={models.get(object.modelId)}
      active={active?.id === object.id} placing={Boolean(placing) || teleporting}
      snap={space.snapToGrid} rotatable={space.allowRotation}
      onActivate={onActivate} onHover={onHover} onUpdate={onUpdateObject} onSpin={onSpin} />)}
    {active && <PopoverTracker object={active} panelRef={panelRef} />}
    {teleporting && <TeleportMarker bounds={bounds} disabled={cooling} onTeleport={onTeleportRequest} />}
    {placing && <PlacementGhost bounds={bounds} shape={placing} color={ghostColor} rotation={ghostRotation} snap={space.snapToGrid}
      rotatable={space.allowRotation} objects={objects} onPlace={onPlace} onSpin={onGhostSpin} />}

    <NameTagTracker layer={nameLayer} />
    <NameTagTracker layer={bubbleLayer} lift={BUBBLE.lift} bubble />
    <OtherPlayers players={players} myId={myId} gridMovement={space.gridMovement} objects={objects} onSelect={onPeer} />
    {localPlayer?.entered && <PlayerController bounds={bounds} localPlayer={localPlayer} objects={objects}
      collide={space.allowCollision} gridMovement={space.gridMovement} teleport={teleport}
      onMove={onMove} onTeleport={onTeleport} posing={posing} />}
  </Canvas>;
}

// ROOM
function Room({ room, objects, models, players, myId, ownerId, space, onAddObject, onUploadModel, onDuplicateObject, onUpdateObject,
  onDeleteObject, onMove, onPose, onAvatar, onTeleport, onLeave, error, voice: voiceState, onToggleVoice, onToggleMute, chat, onChat }) {
  const [peerMenu, setPeerMenu] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [placing, setPlacing] = useState(null);
  const [ghostRotation, setGhostRotation] = useState(0);
  const panelRef = useRef(null);
  const [shiftDown, setShiftDown] = useState(false);
  const [editing, setEditing] = useState(false);
  const coarse = useCoarsePointer();
  const [teleport, setTeleport] = useState(null);
  const [readyAt, setReadyAt] = useState(0);
  const [cooling, setCooling] = useState(false);
  const [flash, setFlash] = useState(0);
  const nameLayer = useRef(null);
  const bubbleLayer = useRef(null);
  const [, setBubbleTick] = useState(0);
  const bubbles = Object.values((chat || []).filter(message => Date.now() - message.at < CHAT.visibleMs)
    .reduce((byPlayer, message) => ({ ...byPlayer, [message.from]: message }), {}));
  useEffect(() => {
    const timers = (chat || []).filter(message => Date.now() - message.at < CHAT.visibleMs)
      .map(message => setTimeout(() => setBubbleTick(count => count + 1), CHAT.visibleMs - (Date.now() - message.at) + 30));
    return () => timers.forEach(clearTimeout);
  }, [chat]);
  const spinState = useRef(new Map());
  const latest = useRef(null);

  const [library, setLibrary] = useState([]);
  const [shapeColors, setShapeColors] = useState(loadColors);
  const placingShape = placing?.startsWith('model:') ? 'model' : placing;

  const active = objects.find(object => object.id === activeId) || null;
  const isOwner = myId === ownerId;
  const canPlace = isOwner || space.guestsCanPlace;
  const canDelete = isOwner || space.guestsCanDelete;

  // ACTIONS
  function spinObject(id, delta) {
    if (!space.allowRotation) return;
    const object = objects.find(item => item.id === id);
    if (!object) return;
    const previous = spinState.current.get(id);
    const now = performance.now();
    const base = previous && now - previous.at < 300 ? previous.value : (object.rotation || 0);
    const value = base + delta;
    spinState.current.set(id, { value, at: now });
    onUpdateObject(id, { rotation: value });
  }
  function spinGhost(delta) {
    if (space.allowRotation) setGhostRotation(rotation => rotation + delta);
  }
  const stableSpin = useStableCallback(spinObject);
  const stableUpdate = useStableCallback(onUpdateObject);
  function togglePlacing(shape) {
    setPlacing(current => (current === shape ? null : shape));
    setActiveId(null);
    setHoveredId(null);
  }
  const colorOf = shape => shapeColors[shape] || OBJECT.colors[shape];
  function place(x, z, keepPlacing) {
    const extra = { position: [x, 0, z], rotation: space.allowRotation ? ghostRotation : 0 };
    if (placingShape === 'model') {
      const id = placing.slice('model:'.length);
      const saved = library.find(item => item.id === id);
      const preset = PRESETS.find(item => item.id === id);
      if (!saved && !preset) return;
      (async () => {
        if (!models.has(id)) {
          const buffer = saved ? saved.buffer : await loadPresetBuffer(preset);
          onUploadModel({ id, name: (saved || preset).name, data: bufferToBase64(buffer) });
        }
        onAddObject('model', { ...extra, modelId: id });
      })();
    } else {
      onAddObject(placing, { ...extra, color: colorOf(placingShape) });
    }
    if (!keepPlacing) setPlacing(null);
  }
  function changeColor(shape, value) {
    setShapeColors(current => {
      const next = { ...current, [shape]: value };
      try { localStorage.setItem(OBJECT.colorStorageKey, JSON.stringify(next)); } catch {  }
      return next;
    });
  }
  async function uploadToLibrary(file) {
    const model = await readModelFile(file);
    await saveToLibrary(model);
    setLibrary(current => [...current, model]);
  }
  async function removeFromLibraryById(id) {
    await removeFromLibrary(id);
    setLibrary(current => current.filter(item => item.id !== id));
    setPlacing(current => (current === `model:${id}` ? null : current));
  }
  useEffect(() => { loadLibrary().then(setLibrary); }, []);

  // DROP
  const [dragging, setDragging] = useState(false);
  const [dropNote, setDropNote] = useState('');
  const uploadRef = useRef(uploadToLibrary);
  uploadRef.current = uploadToLibrary;
  useEffect(() => {
    let depth = 0;
    const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
    const onEnter = event => { if (!hasFiles(event)) return; event.preventDefault(); depth += 1; setDragging(true); };
    const onOver = event => { if (hasFiles(event)) event.preventDefault(); };
    const onLeave = event => { if (!hasFiles(event)) return; depth = Math.max(0, depth - 1); if (depth === 0) setDragging(false); };
    const onDrop = async event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...event.dataTransfer.files];
      const models = files.filter(file => /\.glb$/i.test(file.name));
      if (models.length === 0) { setDropNote('ONLY .GLB FILES CAN BE ADDED'); return; }
      const added = [];
      for (const file of models) {
        try { await uploadRef.current(file); added.push(file.name); } catch (problem) { setDropNote(String(problem.message || 'COULD NOT ADD THAT FILE').toUpperCase()); }
      }
      if (added.length) setDropNote(`ADDED TO CATALOGUE: ${added.join(', ')}`.toUpperCase());
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  useEffect(() => {
    if (!dropNote) return undefined;
    const timer = setTimeout(() => setDropNote(''), 4000);
    return () => clearTimeout(timer);
  }, [dropNote]);

  // KEYBOARD
  useEffect(() => {
    latest.current = { placing, hoveredId, activeId, spinObject, spinGhost };
  });
  useEffect(() => {
    function onKeyDown(event) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '')) return;
      const key = event.key.toLowerCase();
      const state = latest.current;
      if (key === 'escape') { setPlacing(null); setActiveId(null); return; }
      if (!state || (key !== 'q' && key !== 'e')) return;
      const step = (key === 'e' ? 1 : -1) * degToRad(OBJECT.rotateStepDegrees);
      if (state.placing) state.spinGhost(step);
      else {
        const target = state.hoveredId || state.activeId;
        if (target) state.spinObject(target, step);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    document.body.style.cursor = placing ? 'crosshair' : hoveredId ? 'grab' : '';
    return () => { document.body.style.cursor = ''; };
  }, [placing, hoveredId]);

  // TELEPORT TILE
  useEffect(() => {
    const typing = event => /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '') || Boolean(document.querySelector('.avatar-editor'));
    const down = event => { if (event.key === 'Shift' && !typing(event)) setShiftDown(true); };
    const up = event => { if (event.key === 'Shift') setShiftDown(false); };
    const off = () => setShiftDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, []);
  const teleporting = shiftDown && !placing;
  useEffect(() => { onPose?.(teleporting); return () => onPose?.(false); }, [teleporting]);

  // VOICE
  useEffect(() => { voice.sync(players, myId, space.allowVoiceChat); }, [players, myId, space.allowVoiceChat, voiceState.on]);
  const playersRef = useRef(players);
  playersRef.current = players;
  useEffect(() => {
    const timer = setInterval(() => {
      const all = playersRef.current;
      const me = all.find(player => player.id === myId);
      if (!me) return;
      for (const other of all) {
        if (other.id === myId) continue;
        const distance = Math.hypot(other.position[0] - me.position[0], other.position[2] - me.position[2]);
        voice.setVolume(other.id, volumeAt(distance));
      }
    }, VOICE.updateMs);
    return () => clearInterval(timer);
  }, [myId]);

  // COOLDOWN
  useEffect(() => {
    const wait = readyAt - Date.now();
    if (wait <= 0) { setCooling(false); return undefined; }
    setCooling(true);
    const timer = setTimeout(() => setCooling(false), wait);
    return () => clearTimeout(timer);
  }, [readyAt]);
  function requestTeleport(x, z) {
    const time = Date.now();
    if (time < readyAt) return;
    setTeleport({ id: (teleport?.id || 0) + 1, x, z });
    setReadyAt(time + space.teleportCooldown * 1000);
    if (coarse) setShiftDown(false);
    if (players.find(player => player.id === myId)?.settings?.moveEffect === 'fly') setFlash(count => count + 1);
  }

  useEffect(() => { if (!canPlace) setPlacing(null); }, [canPlace]);

  // HINTS
  let hint = null;
  if (placing) hint = LABELS.placing;
  else if ((hoveredId || activeId) && space.allowRotation) hint = LABELS.rotate;

  return <main className="shared-room">
    <RoomScene bubbleLayer={bubbleLayer} nameLayer={nameLayer} objects={objects} models={models} players={players} myId={myId} space={space}
      active={active} placing={placingShape} ghostColor={placingShape === 'model' ? '#ffffff' : colorOf(placingShape)} ghostRotation={ghostRotation} panelRef={panelRef}
      onActivate={setActiveId} onHover={setHoveredId} onDismiss={() => setActiveId(null)}
      onUpdateObject={stableUpdate} onSpin={stableSpin} onGhostSpin={spinGhost}
      teleporting={teleporting} cooling={cooling} teleport={teleport} onTeleport={onTeleport}
      onTeleportRequest={requestTeleport}
      posing={teleporting}
      onPlace={place} onMove={onMove} onPeer={placing || shiftDown ? undefined : (id, x, y) => setPeerMenu({ id, x, y })} />
    <div className="name-layer" ref={nameLayer}>
      {players.filter(player => player.entered).map(player => (
        <span key={player.id} data-id={player.id} className="name-tag">
          {player.settings?.name || 'PLAYER'}
          {player.voice?.on && <i className={`tag-voice${player.voice.muted ? ' is-muted' : ''}`}>{player.voice.muted ? 'MUTED' : 'MIC'}</i>}
        </span>
      ))}
    </div>
    <div className="name-layer bubble-layer" ref={bubbleLayer}>
      {bubbles.map(message => (
        <span key={message.id || `${message.from}-${message.at}`} data-id={message.from} className={`chat-bubble${message.to ? " is-whisper" : ""}`}><span>{message.text}</span></span>
      ))}
    </div>
    {dragging && <div className="drop-overlay"><span>DROP .GLB FILE TO ADD IT TO THE CATALOGUE</span></div>}
    {dropNote && !dragging && <div className="drop-note">{dropNote}</div>}
    {flash > 0 && <div key={flash} className="teleport-flash" />}
    <RoomHeader room={room} isOwner={isOwner} onLeave={onLeave} />
    {peerMenu && players.find(player => player.id === peerMenu.id) && <PeerMenu key={peerMenu.id + peerMenu.x}
      player={players.find(player => player.id === peerMenu.id)} x={peerMenu.x} y={peerMenu.y} onClose={() => setPeerMenu(null)} onWhisper={(id, text) => onChat(text, id)} />}
    <ChatBox messages={chat || []} myId={myId} onSend={onChat} open={editing}
      onCustomise={() => { window.dispatchEvent(new Event('blur')); setEditing(value => !value); }}
      editor={editing && <AvatarEditor initial={players.find(player => player.id === myId)?.settings || {}}
        onCancel={() => setEditing(false)} onConfirm={draft => { onAvatar(draft); setEditing(false); }} />} />
    <VoicePanel voice={voiceState} allowed={space.allowVoiceChat} onToggleVoice={onToggleVoice} onToggleMute={onToggleMute} />
    <ObjectToolbar extra={coarse && !placing ? <TeleportButton on={shiftDown} cooling={cooling} onToggle={() => setShiftDown(value => !value)} /> : null} placing={placing} disabled={!canPlace} onPick={togglePlacing}
      items={[...CATALOGUE.items, ...PRESETS.map(item => ({ shape: 'model', id: item.id, label: item.name, preset: true })),
        ...library.map(item => ({ shape: 'model', id: item.id, label: item.name }))]}
      colors={Object.fromEntries(CATALOGUE.items.map(item => [item.shape, colorOf(item.shape)]))}
      onColor={changeColor} onUpload={uploadToLibrary} onRemove={removeFromLibraryById} />
    {active && !placing && <ObjectPopover object={active} panelRef={panelRef}
      canRotate={space.allowRotation} canDelete={canDelete} canDuplicate={canPlace} floorSize={space.floorSize}
      onUpdate={onUpdateObject} onDuplicate={onDuplicateObject}
      onDelete={id => { onDeleteObject(id); setActiveId(null); }} />}
    <div className={`room-activity${error || hint ? '' : ' has-keys'}`}>{error || hint || (coarse ? null : <MoveKeys shiftDown={shiftDown} readyAt={readyAt} cooldownTotal={space.teleportCooldown} />)}</div>
    {coarse && <Joystick />}
  </main>;
}
export default Room;
