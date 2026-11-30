import { useEffect, useMemo, useRef, useState } from 'react';
import { MOVE_EFFECTS } from './avatarParts';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import Character from './Avatar';
import { Slimy, applySlime } from './scene/slime';
import { ROOM, RENDER as PIXEL } from './scene/config';

// VARIABLES
const PREVIEW = {
  cameraPosition: [0, 1.1, 6.5],
  fov: 42,
  target: [0, 0.3, 0],
  ambientIntensity: 2,
  keyIntensity: 3,
  keyPosition: [5, 5, 5],
};
const FLOOR_PREVIEW = {
  smallest: 1.6,
  largest: 8,
  growSpeed: 8,
  maxGridLines: 100,
  gridContrast: 0.12,
  cameraPosition: [0, 8, 12],
  floorY: -0.9,
  feetOffset: 0.9,
  target: [0, -0.9, 0],
  avatarScale: 0.45,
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
const AVATAR_SLIDERS = [
  { name: 'speed', label: 'MOVE SPEED', min: 2, max: 8, step: 0.5, digits: 1 },
  { name: 'avatarScale', label: 'AVATAR SIZE', min: 0.6, max: 1.3, step: 0.05, digits: 2 },
];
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

// COMPONENTS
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
const DEMO = { feetY: -1.14, hop: 0.35, crouch: 0.07, air: -0.04, land: 0.09, flyHeight: 1.2 };
const DEMO_SECONDS = { squash: 0.5, fade: 2, fly: 5.8, slime: 2.6 };
const ease = x => x * x * (3 - 2 * x);
const span = (t, from, to) => Math.min(Math.max((t - from) / (to - from), 0), 1);
function demoPose(effect, t) {
  if (effect === 'slime') return { lift: 0, squash: 0, opacity: 1, slime: ease(span(t, 0, 0.5)) - ease(span(t, 2, 2.6)) };
  if (effect === 'fade') return { lift: 0, squash: 0, opacity: Math.abs(1 - ease(span(t, 0, 1)) - ease(span(t, 1, 2))) };
  if (effect === 'fly') {
    const up = ease(span(t, 0, 0.4)) - ease(span(t, 5.4, 5.8));
    return { lift: DEMO.flyHeight * up + 0.05 * up * Math.sin(t * 4), squash: 0, opacity: 1 };
  }
  if (t < 0.1) return { lift: 0, squash: DEMO.crouch * (t / 0.1), opacity: 1 };
  if (t < 0.35) {
    const p = (t - 0.1) / 0.25;
    return { lift: DEMO.hop * Math.sin(Math.PI * p), squash: DEMO.crouch + (DEMO.air - DEMO.crouch) * ease(Math.min(p * 3, 1)), opacity: 1 };
  }
  const q = (t - 0.35) / 0.15;
  return { lift: 0, squash: DEMO.land * (1 - ease(q)), opacity: 1 };
}
function Motion({ demo, appearance, children }) {
  const group = useRef(null);
  const melt = useRef(null);
  const blob = useRef(null);
  const run = useRef({ t: Infinity, effect: 'squash', shown: 1, rest: true });
  const lastId = useRef(demo?.id);
  useEffect(() => {
    if (!demo || demo.id === lastId.current) return;
    lastId.current = demo.id;
    run.current = { t: 0, effect: demo.effect, shown: run.current.shown, rest: false };
  }, [demo?.id]);
  useFrame((_, delta) => {
    const r = run.current;
    if (r.rest && r.shown === 1) return;
    let pose = { lift: 0, squash: 0, opacity: 1, slime: 0 };
    if (r.t < DEMO_SECONDS[r.effect]) {
      r.t += Math.min(delta, 0.05);
      pose = demoPose(r.effect, Math.min(r.t, DEMO_SECONDS[r.effect]));
    } else r.rest = true;
    if (!group.current) return;
    applySlime(melt.current, blob.current, pose.slime || 0, 0, performance.now() / 1000);
    group.current.position.y = DEMO.feetY + pose.lift;
    group.current.scale.set(1 + pose.squash * 0.5, 1 - pose.squash, 1 + pose.squash * 0.5);
    if (pose.opacity !== r.shown) {
      r.shown = pose.opacity;
      group.current.traverse(object => {
        [].concat(object.material || []).forEach(material => {
          material.transparent = pose.opacity < 1;
          material.opacity = pose.opacity;
          material.needsUpdate = true;
        });
      });
    }
  });
  return <group ref={group} position={[0, DEMO.feetY, 0]}><group position={[0, -DEMO.feetY, 0]}><Slimy appearance={appearance} meltRef={melt} blobRef={blob}>{children}</Slimy></group></group>;
}
function CharacterPreview({ settings, space, showSpace, demo }) {
  const background = showSpace ? space.backgroundColor : null;
  const avatarScale = settings.avatarScale * (showSpace ? FLOOR_PREVIEW.avatarScale : 1);
  const avatarY = showSpace ? FLOOR_PREVIEW.floorY + FLOOR_PREVIEW.feetOffset * avatarScale : 0;
  return (
    <section className="setup-preview" aria-label="Character preview">
      <Canvas dpr={PIXEL.pixelate ? 1 / PIXEL.pixelSize : undefined} gl={{ antialias: !PIXEL.pixelate }}
        camera={{ position: showSpace ? FLOOR_PREVIEW.cameraPosition : PREVIEW.cameraPosition, fov: PREVIEW.fov }}>
        {background && <color attach="background" args={[background]} />}
        <ambientLight intensity={PREVIEW.ambientIntensity} />
        <directionalLight position={PREVIEW.keyPosition} intensity={PREVIEW.keyIntensity} />
        <group position={[0, avatarY, 0]} scale={avatarScale}><Motion demo={demo} appearance={settings.appearance}><Character appearance={settings.appearance} /></Motion></group>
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
      <div className="setup-header"><h1>{LABELS.heading}</h1></div>
      <SetupTabs tab={tab} onChange={onTabChange} />
      {tab === 'avatar'
        ? <AvatarPanel settings={settings} onChange={onSettingsChange} />
        : <SpacePanel space={space} isOwner={isOwner} onChange={onSpaceChange} />}
      <InviteCode code={code} />
      <p className="setup-help">Share this code with up to {ROOM.maxPlayers - 1} other people. Your room stays available while someone is connected.</p>
      <p className="setup-player-count">CONNECTED: {playerCount} / {ROOM.maxPlayers}</p>
      <div className="setup-actions">
        <button data-go onClick={onEnter}>{LABELS.enter}</button>
        <button data-go onClick={onBack}>{LABELS.back}</button>
      </div>
    </section>
  );
}
function SetupPage({ room, settings, onSettingsChange, space, isOwner, onSpaceChange, onEnter, onBack }) {
  const [tab, setTab] = useState('avatar');
  const [demo, setDemo] = useState(null);
  const changeSettings = (name, value) => {
    if (name === 'moveEffect') setDemo(previous => ({ effect: value, id: (previous?.id || 0) + 1 }));
    onSettingsChange(name, value);
  };
  return (
    <main className="setup-page">
      <CharacterPreview key={tab} settings={settings} space={space} showSpace={tab === 'space'} demo={demo} />
      <SetupMenu code={room.code} settings={settings} onSettingsChange={changeSettings}
        space={space} isOwner={isOwner} onSpaceChange={onSpaceChange}
        onEnter={onEnter} onBack={onBack} playerCount={room.playerCount}
        tab={tab} onTabChange={setTab} />
    </main>
  );
}
export { AvatarPanel, CharacterPreview };
export default SetupPage;
