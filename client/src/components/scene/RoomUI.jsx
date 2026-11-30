import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CATALOGUE, LABELS, MODELS, OBJECT, ROOM } from './config';
import { degToRad, radToDeg } from './helpers';

// INTERFACE
export function RoomHeader({ room, isOwner, onLeave }) {
  const [open, setOpen] = useState(true);
  const [clicks, setClicks] = useState(0);
  return <>
    <header className={`room-header${open ? '' : ' collapsed'}`}>
      <div><strong>SP_CE</strong><span>ROOM: {room.code}</span>{isOwner && <span>· ADMIN</span>}</div>
      <div><span>{room.playerCount} / {ROOM.maxPlayers} CONNECTED</span><button onClick={onLeave}>{LABELS.leave}</button></div>
    </header>
    <button key={clicks} className={`header-toggle${clicks ? ' pop' : ''}`}
      onClick={() => { setOpen(value => !value); setClicks(count => count + 1); }}
      aria-label={open ? 'Hide header' : 'Show header'} aria-expanded={open}>×</button>
  </>;
}

function Face({ points, color, shade = 0 }) {
  return <>
    <polygon points={points} fill={color} />
    {shade > 0 && <polygon points={points} fill="#000" fillOpacity={shade} />}
  </>;
}
const ICONS = {
  cube: color => <>
    <Face points="32,10 52,21 32,32 12,21" color={color} />
    <Face points="12,21 32,32 32,54 12,43" color={color} shade={0.3} />
    <Face points="52,21 32,32 32,54 52,43" color={color} shade={0.55} />
  </>,
  sphere: color => <>
    <circle cx="32" cy="32" r="21" fill={color} />
    <path d="M32 11a21 21 0 0 1 0 42a14 21 0 0 0 0-42z" fill="#000" fillOpacity="0.4" />
    <circle cx="25" cy="24" r="5" fill="#fff" fillOpacity="0.55" />
  </>,
  pyramid: color => <>
    <Face points="32,8 54,50 32,58 10,50" color={color} />
    <Face points="32,8 54,50 32,58" color={color} shade={0.5} />
    <Face points="32,8 10,50 32,58" color={color} shade={0.2} />
  </>,
  hexagon: color => <>
    <Face points="32,14 50,24 50,34 32,44 14,34 14,24" color={color} />
    <Face points="14,24 32,34 32,50 14,40" color={color} shade={0.35} />
    <Face points="50,24 32,34 32,50 50,40" color={color} shade={0.55} />
    <Face points="32,14 50,24 32,34 14,24" color={color} shade={0} />
  </>,
  wall: color => <>
    <Face points="12,14 40,26 40,52 12,40" color={color} />
    <Face points="40,26 52,20 52,46 40,52" color={color} shade={0.5} />
    <Face points="12,14 24,8 52,20 40,26" color={color} shade={0.1} />
  </>,
  plane: color => <>
    <Face points="32,24 58,36 32,48 6,36" color={color} />
    <Face points="6,36 32,48 32,53 6,41" color={color} shade={0.4} />
    <Face points="58,36 32,48 32,53 58,41" color={color} shade={0.6} />
  </>,
  model: () => <>
    <polygon points="32,10 52,21 32,32 12,21" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
    <polyline points="12,21 12,43 32,54 52,43 52,21" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
    <polyline points="32,32 32,54" fill="none" stroke="#fff" strokeWidth="3" />
  </>,
  upload: () => <path d="M32 14v36M14 32h36" stroke="#fff" strokeWidth="6" fill="none" />,
};
function ObjectIcon({ shape, color }) {
  return <svg viewBox="0 0 64 64" className="catalogue-icon" aria-hidden="true">{ICONS[shape](color)}</svg>;
}

// Admin-only: a small + in its own box beside the ADD OBJECT box, opening a tab with the Infinite Void switch
export function VoidMenu({ on, onToggle }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const root = useRef(null);
  useLayoutEffect(() => {
    const bar = document.querySelector('.room-toolbar');
    if (!bar) return undefined;
    const gap = 10;
    const update = () => {
      const box = bar.getBoundingClientRect();
      const bottom = window.innerHeight - box.bottom;
      // beside the toolbar on its right, or on its left when there is no room on the right (phones)
      if (window.innerWidth - box.right < 64) setPlace({ right: window.innerWidth - box.left + gap, bottom, height: box.height });
      else setPlace({ left: box.right + gap, bottom, height: box.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  if (!place) return null;
  return <div className="void-box" ref={root} style={place}>
    {open && <div className="void-tab">
      <button type="button" data-aberrate className={on ? 'is-active' : ''}
        onClick={() => { onToggle(!on); setOpen(false); }}>INFINITE VOID: {on ? 'ON' : 'OFF'}</button>
    </div>}
    <button type="button" data-aberrate className={`void-plus${open || on ? ' is-active' : ''}`} aria-expanded={open}
      aria-label="Admin tools" onClick={() => setOpen(value => !value)}>+</button>
  </div>;
}

export function ObjectToolbar({ placing, disabled, items, colors, onColor, onPick, onUpload, onRemove, extra }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const root = useRef(null);
  const fileInput = useRef(null);
  const slotCount = Math.max(CATALOGUE.columns * CATALOGUE.rows,
    Math.ceil((items.length + 1) / CATALOGUE.columns) * CATALOGUE.columns);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function onFile(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    setMessage('');
    try { await onUpload(file); } catch (error) { setMessage(error.message); }
  }

  function renderSlot(index) {
    if (index < items.length) {
      const item = items[index];
      const custom = item.shape === 'model' && !item.preset;
      const key = item.shape === 'model' ? `model:${item.id}` : item.shape;
      return <div key={key} className="catalogue-cell">
        <button type="button" title={item.label} className={`catalogue-slot${placing === key ? ' is-active' : ''}`}
          onClick={() => { onPick(key); setOpen(false); }}>
          {item.preset ? <span className="catalogue-label">{item.label}</span> : <ObjectIcon shape={item.shape} color={colors[item.shape]} />}
        </button>
        {!custom && !item.preset && <input type="color" className="catalogue-chip" title={`${item.label} COLOUR`}
          value={colors[item.shape]} onChange={event => onColor(item.shape, event.target.value)} />}
        {custom && <button type="button" className="catalogue-remove" title="REMOVE FROM LIBRARY"
          onClick={() => onRemove(item.id)}>×</button>}
        {custom && <span className="catalogue-name">{item.label}</span>}
      </div>;
    }
    if (index === items.length) {
      return <div key="upload" className="catalogue-cell">
        <button type="button" className="catalogue-slot is-upload" title={LABELS.uploadModel}
          onClick={() => fileInput.current?.click()}><ObjectIcon shape="upload" /></button>
      </div>;
    }
    return <div key={index} className="catalogue-slot is-empty" title={LABELS.emptySlot} />;
  }

  return <div className="room-toolbar" ref={root}>
    {open && <div className="catalogue" role="dialog" aria-label={LABELS.catalogueTitle}
      style={{ '--catalogue-columns': CATALOGUE.columns }}>
      <div className="catalogue-grid">
        {Array.from({ length: slotCount }, (_, index) => renderSlot(index))}
      </div>
      <p className="catalogue-help">{message || LABELS.catalogueHelp}</p>
      <input ref={fileInput} type="file" accept={MODELS.accept} hidden onChange={onFile} />
    </div>}
    <button type="button" data-aberrate disabled={disabled} aria-expanded={open}
      className={open || placing ? 'is-active' : ''}
      onClick={() => setOpen(value => !value)}>{LABELS.addObject}</button>
    {extra}
  </div>;
}

export function VoicePanel({ voice, allowed, onToggleVoice, onToggleMute }) {
  return <div className="voice-panel">
    <div className="voice-buttons">
      <button type="button" data-aberrate disabled={!allowed} className={voice.on ? 'is-active' : ''} onClick={onToggleVoice}
        title={allowed ? '' : 'The room creator has turned voice chat off'}>
        {voice.on ? 'VOICE CHAT: ON' : 'ENABLE VOICE CHAT'}
      </button>
      <button type="button" data-aberrate disabled={!allowed || !voice.on} className={voice.muted ? 'is-active' : ''} onClick={onToggleMute}>
        {voice.muted ? 'UNMUTE' : 'MUTE'}
      </button>
    </div>
    {(voice.error || !allowed) && <small className="voice-note">{voice.error || 'VOICE CHAT IS OFF IN THIS SPACE'}</small>}
  </div>;
}

// TOUCH CONTROLS
export function useCoarsePointer() {
  const query = '(pointer: coarse)';
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return undefined;
    const update = () => setCoarse(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return coarse;
}

function sendKey(type, key) { window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true })); }

export function Joystick() {
  const base = useRef(null);
  const knob = useRef(null);
  const down = useRef(new Set());
  const active = useRef(null);
  function setKeys(next) {
    down.current.forEach(key => { if (!next.has(key)) sendKey('keyup', key); });
    next.forEach(key => { if (!down.current.has(key)) sendKey('keydown', key); });
    down.current = next;
  }
  function drag(event) {
    const rect = base.current.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = event.clientX - (rect.left + radius);
    let dy = event.clientY - (rect.top + radius);
    const length = Math.hypot(dx, dy);
    if (length > radius) { dx = (dx / length) * radius; dy = (dy / length) * radius; }
    knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    const next = new Set();
    if (dx > radius * 0.35) next.add('d'); else if (dx < -radius * 0.35) next.add('a');
    if (dy > radius * 0.35) next.add('s'); else if (dy < -radius * 0.35) next.add('w');
    setKeys(next);
  }
  function stop(event) {
    if (active.current !== event.pointerId) return;
    active.current = null;
    knob.current.style.transform = '';
    setKeys(new Set());
  }
  useEffect(() => () => setKeys(new Set()), []);
  return <div className="joystick" ref={base} role="group" aria-label="Move"
    onPointerDown={event => { event.preventDefault(); active.current = event.pointerId; event.currentTarget.setPointerCapture?.(event.pointerId); drag(event); }}
    onPointerMove={event => { if (active.current === event.pointerId) drag(event); }}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onContextMenu={event => event.preventDefault()}>
    <div className="joystick-knob" ref={knob} />
  </div>;
}

export function TeleportButton({ on, cooling, onToggle }) {
  return <button type="button" className={`touch-teleport${on ? ' is-on' : ''}${cooling ? ' is-cooling' : ''}`}
    onClick={onToggle}>{on ? 'TAP FLOOR' : 'TELEPORT'}</button>;
}

export function MoveKeys({ shiftDown, readyAt = 0, cooldownTotal = 0 }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (readyAt <= Date.now()) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= readyAt) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [readyAt]);
  const cooldownLeft = Math.max(0, (readyAt - now) / 1000);
  return <div className="move-keys">
    <div className="move-keys-grid">
      <kbd className="key-w">W</kbd><kbd className="key-a">A</kbd><kbd className="key-s">S</kbd><kbd className="key-d">D</kbd>
    </div>
    <div className="shift-row">
      <kbd className={`key-shift${shiftDown ? ' is-down' : ''}${cooldownLeft > 0 ? ' is-cooling' : ''}`}>
        {LABELS.shiftKey}
        {cooldownLeft > 0 && <span className="cd-overlay" style={{ '--cd': Math.min(1, cooldownLeft / Math.max(cooldownTotal, 0.1)) }}>
          <b>{cooldownLeft.toFixed(1)}</b>
        </span>}
      </kbd>
      <small>{LABELS.teleportLabel}</small>
    </div>
  </div>;
}

export function ObjectPopover({ object, panelRef, canRotate, canDelete, canDuplicate, floorSize, onUpdate, onDelete, onDuplicate }) {
  const degrees = Math.round(radToDeg(object.rotation || 0));
  const plane = object.shape === 'plane' || object.shape === 'wall';
  const wall = object.shape === 'wall';
  const low = OBJECT.planeTiles[0];
  const high = Math.min(OBJECT.planeTiles[1], floorSize || OBJECT.planeTiles[1]);
  const tiles = object.size || (object.shape === 'wall' ? OBJECT.defaultWallTiles : OBJECT.defaultPlaneTiles);
  const setTiles = (axis, value) => onUpdate(object.id, { size: axis === 0 ? [value, tiles[1]] : [tiles[0], value] });
  return <div className="object-editor object-popover" ref={panelRef}>
    <h3>{object.shape.toUpperCase()}</h3>
    {object.shape !== 'model' && <label className="popover-color">COLOR
      <input type="color" value={object.color || OBJECT.colors[object.shape]}
        onChange={e => onUpdate(object.id, { color: e.target.value })} />
    </label>}
    {plane ? <>
      <label>WIDTH: {tiles[0]} {tiles[0] === 1 ? 'TILE' : 'TILES'}</label>
      <input type="range" min={low} max={high} step={1} value={tiles[0]}
        onChange={e => setTiles(0, Number(e.target.value))} />
      <label>{wall ? 'HEIGHT' : 'DEPTH'}: {tiles[1]} {tiles[1] === 1 ? 'TILE' : 'TILES'}</label>
      <input type="range" min={low} max={high} step={1} value={tiles[1]}
        onChange={e => setTiles(1, Number(e.target.value))} />
    </> : <>
      <label>SIZE: {object.scale.toFixed(1)}</label>
      <input type="range" min={OBJECT.minScale} max={OBJECT.maxScale} step={OBJECT.scaleStep}
        value={object.scale} onChange={e => onUpdate(object.id, { scale: Number(e.target.value) })} />
    </>}
    {canRotate && <>
      <label>ROTATION: {degrees}°</label>
      <input type="range" min={0} max={360} step={5} value={degrees}
        onChange={e => onUpdate(object.id, { rotation: degToRad(Number(e.target.value)) })} />
    </>}
    <button onClick={() => onDuplicate(object.id)} disabled={!canDuplicate}>{LABELS.duplicate}</button>
    <button onClick={() => onDelete(object.id)} disabled={!canDelete}>{LABELS.delete}</button>
  </div>;
}
