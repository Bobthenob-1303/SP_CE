import { useEffect, useRef, useState } from 'react';
import { CATALOGUE, LABELS, MODELS, OBJECT, ROOM } from './config';
import { degToRad, radToDeg } from './helpers';

// ==========================================
// ROOM INTERFACE (plain HTML on top of the canvas)
// ==========================================
export function RoomHeader({ room, isOwner, onLeave }) {
  return <header className="room-header">
    <div><strong>SP_CE</strong><span>ROOM: {room.code}</span>{isOwner && <span>· ADMIN</span>}</div>
    <div><span>{room.playerCount} / {ROOM.maxPlayers} CONNECTED</span><button onClick={onLeave}>{LABELS.leave}</button></div>
  </header>;
}

// Icons for the catalogue: flat drawings tinted with the shape's colour. Each face is a colour
// plus a black overlay (0 = full colour, 1 = black) so the three sides read as light and shade.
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

// The ADD OBJECT button and its grid of objects. Hover a slot to change that object's colour.
// `items` = built-in shapes followed by your uploaded models.
export function ObjectToolbar({ placing, disabled, items, colors, onColor, onPick, onUpload, onRemove }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const root = useRef(null);
  const fileInput = useRef(null);
  const slotCount = Math.max(CATALOGUE.columns * CATALOGUE.rows,
    Math.ceil((items.length + 1) / CATALOGUE.columns) * CATALOGUE.columns);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => { // click outside or Esc closes the catalogue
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
      const custom = item.shape === 'model';
      const key = custom ? `model:${item.id}` : item.shape;
      return <div key={key} className="catalogue-cell">
        <button type="button" title={item.label} className={`catalogue-slot${placing === key ? ' is-active' : ''}`}
          onClick={() => { onPick(key); setOpen(false); }}>
          <ObjectIcon shape={item.shape} color={colors[item.shape]} />
        </button>
        {!custom && <input type="color" className="catalogue-chip" title={`${item.label} COLOUR`}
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
    <button type="button" disabled={disabled} aria-expanded={open}
      className={open || placing ? 'is-active' : ''}
      onClick={() => setOpen(value => !value)}>{LABELS.addObject}</button>
  </div>;
}

// Voice chat controls, under the ADD OBJECT button: turn voice chat on / off, and mute.
export function VoicePanel({ voice, allowed, onToggleVoice, onToggleMute }) {
  return <div className="voice-panel">
    <div className="voice-buttons">
      <button type="button" disabled={!allowed} className={voice.on ? 'is-active' : ''} onClick={onToggleVoice}
        title={allowed ? '' : 'The room creator has turned voice chat off'}>
        {voice.on ? 'VOICE CHAT: ON' : 'ENABLE VOICE CHAT'}
      </button>
      <button type="button" disabled={!allowed || !voice.on} className={voice.muted ? 'is-active' : ''} onClick={onToggleMute}>
        {voice.muted ? 'UNMUTE' : 'MUTE'}
      </button>
    </div>
    {(voice.error || !allowed) && <small className="voice-note">{voice.error || 'VOICE CHAT IS OFF IN THIS SPACE'}</small>}
  </div>;
}

// W / A S D laid out like a keyboard.
export function MoveKeys({ shiftDown, readyAt = 0, cooldownTotal = 0 }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { // counts the teleport cooldown down (only this small component re-renders)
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

// Floating panel for the object under the cursor: colour, size (or tile size for planes), rotation, delete.
export function ObjectPopover({ object, panelRef, canRotate, canDelete, canDuplicate, onUpdate, onDelete, onDuplicate }) {
  const degrees = Math.round(radToDeg(object.rotation || 0));
  const plane = object.shape === 'plane' || object.shape === 'wall';
  const wall = object.shape === 'wall';
  const [low, high] = OBJECT.planeTiles;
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
