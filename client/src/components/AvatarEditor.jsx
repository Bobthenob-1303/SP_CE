import { useState } from 'react';
import { AvatarPanel, CharacterPreview } from './SetupPage';
import { AVATAR_PARTS, PART_ORDER, cycleShape, normalizeAppearance } from './avatarParts';

// AVATAR EDITOR
// The setup page's avatar options, available from inside the room. Nothing applies until CONFIRM CHANGES.
const LABELS = {
  heading: 'CUSTOMISE',
  confirm: 'CONFIRM CHANGES',
  cancel: 'CANCEL',
  note: 'CONFIRMING RESPAWNS YOU AT THE CENTER OF THE MAP.',
};

function PartRow({ part, look, onChange }) {
  const config = AVATAR_PARTS[part];
  const option = config.options.find(item => item.id === look[part].shape) || config.options[0];
  const step = direction => onChange(part, { shape: cycleShape(part, look[part].shape, direction) });
  return (
    <div className="editor-part">
      <span className="editor-part-name">{config.label}</span>
      <button type="button" aria-label={`Previous ${config.label} shape`} onClick={() => step(-1)}>‹</button>
      <span className="editor-part-shape">{option.label}</span>
      <button type="button" aria-label={`Next ${config.label} shape`} onClick={() => step(1)}>›</button>
      <input type="color" aria-label={`${config.label} color`} value={look[part].color}
        onChange={event => onChange(part, { color: event.target.value })} />
    </div>
  );
}

export default function AvatarEditor({ initial, onConfirm, onCancel }) {
  const [draft, setDraft] = useState(() => ({
    speed: initial.speed,
    avatarScale: initial.avatarScale,
    moveEffect: initial.moveEffect,
    appearance: normalizeAppearance(initial.appearance),
  }));
  const [demo, setDemo] = useState(null);
  const change = (name, value) => {
    if (name === 'moveEffect') setDemo(previous => ({ effect: value, id: (previous?.id || 0) + 1 }));
    setDraft(current => ({ ...current, [name]: value }));
  };
  const changePart = (part, changes) => setDraft(current => ({
    ...current,
    appearance: { ...current.appearance, [part]: { ...current.appearance[part], ...changes } },
  }));
  return (
    <div className="setup-page avatar-editor" role="dialog" aria-label={LABELS.heading}
      onKeyDown={event => { if (event.key === 'Escape') onCancel(); event.stopPropagation(); }}>
      <CharacterPreview settings={draft} space={{}} showSpace={false} demo={demo} />
      <section className="setup-menu">
        <AvatarPanel settings={draft} onChange={change} />
        <div className="editor-parts">
          {PART_ORDER.map(part => <PartRow key={part} part={part} look={draft.appearance} onChange={changePart} />)}
        </div>
        <p className="setup-help">{LABELS.note}</p>
        <div className="setup-actions">
          <button type="button" data-go onClick={() => onConfirm(draft)}>{LABELS.confirm}</button>
          <button type="button" data-go onClick={onCancel}>{LABELS.cancel}</button>
        </div>
      </section>
    </div>
  );
}
