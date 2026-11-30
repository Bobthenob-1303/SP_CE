import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import Character, { partAnchor } from './Avatar';
import { AVATAR_PARTS, MOVE_EFFECTS, cycleShape, normalizeAppearance } from './avatarParts';
import { RENDER as PIXEL } from './scene/config';

// VARIABLES
const VIEW = {
  cameraPosition: [0, 0.8, 7.5],
  fov: 40,
  target: [0, 0.6, 0],
  ambientIntensity: 2,
  keyIntensity: 3,
  keyPosition: [5, 5, 5],
  minPolar: 60,
  maxPolar: 105,
  rotateSpeed: 0.6,
};
const PANEL = {
  sideOffset: 90,
  edge: 12,
};
const SQUASH = {
  amount: 0.22,
  bulge: 0.6,
  stiffness: 320,
  damping: 14,
  feetY: -1.14,
};
const LABELS = {
  title: 'CHARACTER',
  back: 'BACK',
  reset: 'RESET',
  hint: 'HOVER A PART · CLICK ‹ › TO CHANGE ITS SHAPE · DRAG TO TURN',
};

// SQUASH
function SquashBounce({ trigger, children }) {
  const group = useRef(null);
  const spring = useRef({ squash: 0, velocity: 0 });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    spring.current.squash = SQUASH.amount;
    spring.current.velocity = 0;
  }, [trigger]);
  useFrame((_, delta) => {
    const state = spring.current;
    const step = Math.min(delta, 0.033);
    state.velocity += (-SQUASH.stiffness * state.squash - SQUASH.damping * state.velocity) * step;
    state.squash += state.velocity * step;
    if (group.current) group.current.scale.set(1 + state.squash * SQUASH.bulge, 1 - state.squash, 1 + state.squash * SQUASH.bulge);
  });
  return <group ref={group} position={[0, SQUASH.feetY, 0]}>
    <group position={[0, -SQUASH.feetY, 0]}>{children}</group>
  </group>;
}

// 3D PART
function PanelTracker({ part, panelRef }) {
  const point = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const panel = panelRef.current;
    if (!panel || !part) return;
    const [x, y, z] = partAnchor(part);
    point.current.set(x, y, z).project(camera);
    const screenX = (point.current.x * 0.5 + 0.5) * size.width;
    const screenY = (-point.current.y * 0.5 + 0.5) * size.height;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    let left = screenX + PANEL.sideOffset;
    if (left + width > size.width - PANEL.edge) left = screenX - PANEL.sideOffset - width;
    left = Math.max(PANEL.edge, left);
    const top = Math.min(Math.max(PANEL.edge, screenY - height / 2), size.height - height - PANEL.edge);
    panel.style.transform = `translate(${left}px, ${top}px)`;
    panel.style.visibility = 'visible';
  });
  return null;
}

// PANEL
function PartPanel({ part, look, panelRef, onChange }) {
  const config = AVATAR_PARTS[part];
  const index = config.options.findIndex(option => option.id === look[part].shape);
  const option = config.options[index];
  const step = direction => onChange(part, { shape: cycleShape(part, look[part].shape, direction) });
  return (
    <div className="part-panel" ref={panelRef} style={{ visibility: 'hidden' }}>
      <div className="part-controls">
        <button type="button" aria-label="Previous shape" onClick={() => step(-1)}>‹</button>
        <input type="color" aria-label={`${config.label} color`} value={look[part].color}
          onChange={event => onChange(part, { color: event.target.value })} />
        <button type="button" aria-label="Next shape" onClick={() => step(1)}>›</button>
      </div>
      <small className="part-caption">{config.label} · {option.label}</small>
    </div>
  );
}

// PAGE
function CustomisePage({ appearance, moveEffect, onMoveEffect, onChange, onReset, onBack }) {
  const [focus, setFocus] = useState(null);
  const [hovered, setHovered] = useState(null);
  const panelRef = useRef(null);
  const [bounce, setBounce] = useState(0);
  const look = normalizeAppearance(appearance);
  const change = (part, changes) => {
    onChange(part, changes);
    if (changes.shape) setBounce(count => count + 1);
  };

  useEffect(() => {
    function onKeyDown(event) {
      if (!focus || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '')) return;
      change(focus, { shape: cycleShape(focus, look[focus].shape, event.key === 'ArrowRight' ? 1 : -1) });
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <main className="customise-page">
      <header className="customise-header">
        <button type="button" data-go onClick={onBack}>{LABELS.back}</button>
        <h1>{LABELS.title}</h1>
        <button type="button" onClick={onReset}>{LABELS.reset}</button>
      </header>
      <Canvas className="customise-canvas" dpr={PIXEL.pixelate ? 1 / PIXEL.pixelSize : undefined}
        gl={{ antialias: !PIXEL.pixelate }} camera={{ position: VIEW.cameraPosition, fov: VIEW.fov }}
        onPointerMissed={() => {  }}>
        <ambientLight intensity={VIEW.ambientIntensity} />
        <directionalLight position={VIEW.keyPosition} intensity={VIEW.keyIntensity} />
        <SquashBounce trigger={bounce}>
          <Character appearance={look} onPartHover={part => { setHovered(part); if (part) setFocus(part); }} highlight={hovered} />
        </SquashBounce>
        {focus && <PanelTracker part={focus} panelRef={panelRef} />}
        <OrbitControls target={VIEW.target} enablePan={false} enableZoom={false}
          rotateSpeed={VIEW.rotateSpeed} minPolarAngle={(VIEW.minPolar * Math.PI) / 180}
          maxPolarAngle={(VIEW.maxPolar * Math.PI) / 180} />
      </Canvas>
      {focus && <PartPanel key={focus} part={focus} look={look} panelRef={panelRef} onChange={change} />}
      <div className="customise-style">
        <span>TELEPORT STYLE</span>
        <div className="effect-buttons" role="radiogroup" aria-label="Teleport style">
          {MOVE_EFFECTS.map(item => (
            <button key={item.id} type="button" role="radio" aria-checked={moveEffect === item.id}
              className={`effect-button${moveEffect === item.id ? ' is-active' : ''}`}
              onClick={() => onMoveEffect(item.id)}>{item.label}</button>
          ))}
        </div>
      </div>
      <p className="customise-hint">{LABELS.hint}</p>
    </main>
  );
}
export default CustomisePage;
