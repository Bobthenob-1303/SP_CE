import { useMemo, useRef, useState } from 'react';
import { MOVE_EFFECTS } from './avatarParts';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import Character from './Avatar';
import { ROOM } from './scene/config';

// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// ==========================================
const PREVIEW = {
  cameraPosition: [0, 1.1, 6.5],
  fov: 42,
  target: [0, 0.3, 0],
  ambientIntensity: 2,
  keyIntensity: 3,
  keyPosition: [5, 5, 5],
};
// Space preview: a small floor that grows with the floor size setting.
const FLOOR_PREVIEW = {
  smallest: 1.6,            // plane width (world units) at the minimum floor size
  largest: 8,               // plane width at the maximum floor size
  growSpeed: 8,             // how quickly the plane eases to a new size
  maxGridLines: 100,        // grid lines are capped so a huge floor stays readable
  gridContrast: 0.12,
  cameraPosition: [0, 8, 12],
  floorY: -0.9,             // height of the plane in the preview
  feetOffset: 0.9,          // distance from the character's centre down to its feet
  target: [0, -0.9, 0],
  avatarScale: 0.45,        // the character is shrunk so the floor can be seen beside it
};
const LABELS = {
  heading: 'BEFORE YOU ENTER',
  invite: 'INVITE CODE',
  enter: 'ENTER SPACE',
  back: 'BACK',
  tabAvatar: 'AVATAR SETTINGS',
  tabSpace: 'SPACE SETTINGS',
  adminNote: 'YOU CREATED THIS ROOM. YOU CONTROL THESE SETTINGS FOR EVERYONE.',
  guestNote: 'ONLY THE ROOM CREATOR CAN CHANGE THESE SETTINGS.',
};
const TABS = [
  { id: 'avatar', label: LABELS.tabAvatar },
  { id: 'space', label: LABELS.tabSpace },
];
// Personal settings: every player sets their own.
const AVATAR_SLIDERS = [
  { name: 'speed', label: 'MOVE SPEED', min: 2, max: 8, step: 0.5, digits: 1 },
  { name: 'avatarScale', label: 'AVATAR SIZE', min: 0.6, max: 1.3, step: 0.05, digits: 2 },
];
// Room settings: only the creator can change these.
const FLOOR_SIZE = {
  name: 'floorSize', label: 'FLOOR SIZE', min: 10, max: 400, step: 1,
  format: value => `${value} × ${value} TILES`,
};
const SPACE_COLORS = [
  { name: 'backgroundColor', label: 'BACKGROUND COLOR' },
  { name: 'floorColor', label: 'FLOOR COLOR' },
];
const SPACE_TOGGLES = [
  { name: 'allowRotation', label: 'ALLOW ROTATION' },
  { name: 'allowCollision', label: 'ALLOW COLLISION' },
  { name: 'allowVoiceChat', label: 'ALLOW VOICE CHAT' },
  { name: 'guestsCanPlace', label: 'GUESTS CAN PLACE OBJECTS' },
  { name: 'guestsCanDelete', label: 'GUESTS CAN DELETE OBJECTS' },
  { name: 'snapToGrid', label: 'SNAP OBJECTS TO GRID' },
  { name: 'gridMovement', label: 'GRID MOVEMENT' },
  { name: 'showGrid', label: 'SHOW GRID' },
];
const SPACE_SLIDERS = [
  { name: 'teleportCooldown', label: 'TELEPORT COOLDOWN', min: 0, max: 60, step: 1, format: value => `${value} SEC` },
  { name: 'brightness', label: 'ROOM BRIGHTNESS', min: 0.4, max: 1.6, step: 0.1, digits: 1 },
];

// ==========================================
// COMPONENTS
// ==========================================
function previewWidth(size) {
  const t = Math.sqrt((size - FLOOR_SIZE.min) / (FLOOR_SIZE.max - FLOOR_SIZE.min));
  return FLOOR_PREVIEW.smallest + (FLOOR_PREVIEW.largest - FLOOR_PREVIEW.smallest) * t;
}
function FloorPreview({ space }) {
  const group = useRef(null);
  const width = previewWidth(space.floorSize);
  const gridColor = useMemo(() => {
    const color = new THREE.Color(space.floorColor);
    const { l } = color.getHSL({ h: 0, s: 0, l: 0 });
    return color.offsetHSL(0, 0, l > 0.5 ? -FLOOR_PREVIEW.gridContrast : FLOOR_PREVIEW.gridContrast).getHex();
  }, [space.floorColor]);
  const lines = Math.min(space.floorSize, FLOOR_PREVIEW.maxGridLines);
  useFrame((_, delta) => {
    if (!group.current) return;
    const next = THREE.MathUtils.damp(group.current.scale.x, width, FLOOR_PREVIEW.growSpeed, delta);
    group.current.scale.set(next, 1, next);
  });
  return (
    <group ref={group} position={[0, FLOOR_PREVIEW.floorY, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial color={space.floorColor} />
      </mesh>
      {space.showGrid && <gridHelper key={lines} args={[1, lines, gridColor, gridColor]} position={[0, 0.002, 0]} />}
    </group>
  );
}
function CharacterPreview({ settings, space, showSpace }) {
  const background = showSpace ? space.backgroundColor : null;
  const avatarScale = settings.avatarScale * (showSpace ? FLOOR_PREVIEW.avatarScale : 1);
  const avatarY = showSpace ? FLOOR_PREVIEW.floorY + FLOOR_PREVIEW.feetOffset * avatarScale : 0;
  return (
    <section className="setup-preview" aria-label="Character preview">
      <Canvas camera={{ position: showSpace ? FLOOR_PREVIEW.cameraPosition : PREVIEW.cameraPosition, fov: PREVIEW.fov }}>
        {background && <color attach="background" args={[background]} />}
        <ambientLight intensity={PREVIEW.ambientIntensity} />
        <directionalLight position={PREVIEW.keyPosition} intensity={PREVIEW.keyIntensity} />
        <group position={[0, avatarY, 0]} scale={avatarScale}><Character appearance={settings.appearance} /></group>
        {showSpace && <FloorPreview space={space} />}
        <OrbitControls target={showSpace ? FLOOR_PREVIEW.target : PREVIEW.target} enablePan={false} enableZoom={false} />
      </Canvas>
    </section>
  );
}
function InviteCode({ code }) {
  return (
    <div className="setup-code-row">
      <div>
        <small>{LABELS.invite}</small>
        <strong className="setup-code">{code}</strong>
      </div>
      <button type="button" onClick={() => navigator.clipboard?.writeText(code)}>
        COPY
      </button>
    </div>
  );
}
function SettingSlider({ label, value, name, config, disabled, onChange }) {
  return (
    <label className="setup-setting">
      <span>{label} <strong>{config.format ? config.format(value) : Number(value).toFixed(config.digits)}</strong></span>
      <input type="range" min={config.min} max={config.max} step={config.step}
        value={value} disabled={disabled} onChange={event => onChange(name, Number(event.target.value))} />
    </label>
  );
}
function ColorField({ label, name, value, disabled, onChange }) {
  return (
    <label className="setup-color">
      <span>{label}</span>
      <input type="color" value={value} disabled={disabled}
        onChange={event => onChange(name, event.target.value)} />
    </label>
  );
}
function ToggleField({ label, name, value, disabled, onChange }) {
  return (
    <label className="setup-toggle">
      <input type="checkbox" checked={value} disabled={disabled}
        onChange={event => onChange(name, event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
function SetupTabs({ tab, onChange }) {
  return (
    <div className="setup-tabs" role="tablist">
      {TABS.map(item => (
        <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
          className={`setup-tab${tab === item.id ? ' is-active' : ''}`}
          onClick={() => onChange(item.id)}>{item.label}</button>
      ))}
    </div>
  );
}
function AvatarPanel({ settings, onChange }) {
  return (
    <div className="setup-panel" role="tabpanel">
      {AVATAR_SLIDERS.map(config => (
        <SettingSlider key={config.name} name={config.name} label={config.label}
          value={settings[config.name]} config={config} onChange={onChange} />
      ))}
      <div className="setup-setting move-effects">
        <span>MOVE EFFECT <strong>{MOVE_EFFECTS.find(item => item.id === settings.moveEffect)?.label}</strong></span>
        <div className="effect-buttons" role="radiogroup" aria-label="Move effect">
          {MOVE_EFFECTS.map(item => (
            <button key={item.id} type="button" role="radio" aria-checked={settings.moveEffect === item.id}
              className={`effect-button${settings.moveEffect === item.id ? ' is-active' : ''}`}
              onClick={() => onChange('moveEffect', item.id)}>{item.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
function SpacePanel({ space, isOwner, onChange }) {
  return (
    <div className="setup-panel" role="tabpanel">
      <p className="setup-note">{isOwner ? LABELS.adminNote : LABELS.guestNote}</p>
      <SettingSlider name={FLOOR_SIZE.name} label={FLOOR_SIZE.label} value={space.floorSize}
        config={FLOOR_SIZE} disabled={!isOwner} onChange={onChange} />
      <div className="setup-field-grid">
        {SPACE_COLORS.map(config => (
          <ColorField key={config.name} name={config.name} label={config.label}
            value={space[config.name]} disabled={!isOwner} onChange={onChange} />
        ))}
      </div>
      <div className="setup-field-grid">
        {SPACE_TOGGLES.map(config => (
          <ToggleField key={config.name} name={config.name} label={config.label}
            value={space[config.name]} disabled={!isOwner} onChange={onChange} />
        ))}
      </div>
      {SPACE_SLIDERS.map(config => (
        <SettingSlider key={config.name} name={config.name} label={config.label}
          value={space[config.name]} config={config} disabled={!isOwner} onChange={onChange} />
      ))}
    </div>
  );
}
function SetupMenu({ code, settings, onSettingsChange, space, isOwner, onSpaceChange,
  onEnter, onBack, playerCount, tab, onTabChange }) {
  return (
    <section className="setup-menu">
      <div className="setup-header"><span>SP_CE / SETUP</span><h1>{LABELS.heading}</h1></div>
      <SetupTabs tab={tab} onChange={onTabChange} />
      {tab === 'avatar'
        ? <AvatarPanel settings={settings} onChange={onSettingsChange} />
        : <SpacePanel space={space} isOwner={isOwner} onChange={onSpaceChange} />}
      <InviteCode code={code} />
      <p className="setup-help">Share this code with up to {ROOM.maxPlayers - 1} other people. Your room stays available while someone is connected.</p>
      <p className="setup-player-count">CONNECTED: {playerCount} / {ROOM.maxPlayers}</p>
      <div className="setup-actions">
        <button onClick={onEnter}>{LABELS.enter}</button>
        <button onClick={onBack}>{LABELS.back}</button>
      </div>
    </section>
  );
}
function SetupPage({ room, settings, onSettingsChange, space, isOwner, onSpaceChange, onEnter, onBack }) {
  const [tab, setTab] = useState('avatar');
  return (
    <main className="setup-page">
      <CharacterPreview key={tab} settings={settings} space={space} showSpace={tab === 'space'} />
      <SetupMenu code={room.code} settings={settings} onSettingsChange={onSettingsChange}
        space={space} isOwner={isOwner} onSpaceChange={onSpaceChange}
        onEnter={onEnter} onBack={onBack} playerCount={room.playerCount}
        tab={tab} onTabChange={setTab} />
    </main>
  );
}
export default SetupPage;
