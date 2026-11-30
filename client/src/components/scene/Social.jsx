import { useEffect, useRef, useState } from 'react';
import { CHAT, PEER_VOLUME } from './config';
import { voice } from '../../networking/voice';

const typing = event => /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '');

// PEER MENU
export function PeerMenu({ player, x, y, onClose, onWhisper }) {
  const [state, setState] = useState(() => voice.peerState(player.id));
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState('');
  const menu = useRef(null);
  useEffect(() => {
    const away = event => { if (!menu.current?.contains(event.target)) onClose(); };
    const key = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key); };
  }, []);
  const left = Math.max(8, Math.min(x + 12, window.innerWidth - 248));
  const top = Math.max(8, Math.min(y + 12, window.innerHeight - 190));
  function setMuted(muted) { voice.setPeerMuted(player.id, muted); setState(voice.peerState(player.id)); }
  function setGain(gain) { voice.setPeerGain(player.id, gain); setState(voice.peerState(player.id)); }
  function send(event) {
    event.preventDefault();
    const clean = text.trim();
    if (clean) onWhisper(player.id, clean);
    onClose();
  }
  return <div className="peer-menu" ref={menu} style={{ left, top }}>
    <h3>{player.settings?.name || 'PLAYER'}</h3>
    {composing
      ? <form className="peer-whisper" onSubmit={send}>
        <input autoFocus value={text} maxLength={CHAT.maxChars} autoComplete="off" spellCheck="false"
          placeholder="PRIVATE MESSAGE" onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') onClose(); event.stopPropagation(); }} />
        <button type="submit">SEND</button>
      </form>
      : <button onClick={() => setComposing(true)}>MESSAGE</button>}
    {!player.voice?.on && <p>VOICE IS OFF FOR THEM</p>}
    <button onClick={() => setMuted(!state.muted)}>{state.muted ? 'UNMUTE' : 'MUTE'}</button>
    <label>VOLUME: {Math.round(state.gain * 100)}%</label>
    <input type="range" min={PEER_VOLUME.min} max={PEER_VOLUME.max} step={PEER_VOLUME.step}
      value={state.gain} onChange={event => setGain(Number(event.target.value))} />
  </div>;
}

// CHAT
export function ChatBox({ messages, myId, onSend, onCustomise, editor, open, disabled }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const input = useRef(null);
  const list = useRef(null);

  useEffect(() => {
    function onKey(event) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || typing(event)) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fresh = messages.filter(message => now - message.at < CHAT.visibleMs);
  useEffect(() => {
    if (fresh.length === 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [fresh.length, messages.length]);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length, expanded]);

  function submit(event) {
    event.preventDefault();
    const clean = text.trim();
    if (clean) onSend(clean);
    setText('');
    input.current?.blur();
  }
  const shown = expanded ? messages : fresh;
  const classes = ['chat', expanded && 'expanded', (focused || expanded) && 'active', fresh.length > 0 && 'fresh'].filter(Boolean);
  return <>
  {!expanded && <div className="dock-stack">
  {editor}
  <button type="button" className={`customise-dock${open ? ' is-open' : ''}`} disabled={disabled} onClick={onCustomise} aria-expanded={Boolean(open)}>
    <span>CUSTOMISE</span>
    <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true"><path d="M1 9 L6 3 L11 9" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>
  </button>
  </div>}
  <aside className={classes.join(' ')} onClick={() => input.current?.focus()}>
    <div className="chat-head">
      <span>CHAT</span>
      <button type="button" className="chat-log" onClick={event => { event.stopPropagation(); setExpanded(value => !value); }}
        aria-label={expanded ? 'Close chat log' : 'Open chat log'}>{expanded ? '×' : 'LOG'}</button>
    </div>
    <div className="chat-list" ref={list}>
      {shown.map(message => message.to
        ? <p key={message.id} className={`whisper${message.from === myId ? ' mine' : ''}`}><b>{message.from === myId ? `YOU → ${message.toName}` : `${message.name} → YOU`}</b> {message.text}</p>
        : <p key={message.id} className={message.from === myId ? 'mine' : ''}><b>{message.name}</b> {message.text}</p>)}
    </div>
    <form onSubmit={submit}>
      <input ref={input} value={text} maxLength={CHAT.maxChars} autoComplete="off" spellCheck="false"
        placeholder={focused ? 'TYPE, THEN PRESS ENTER' : 'PRESS / TO CHAT'}
        onChange={event => setText(event.target.value)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onKeyDown={event => { if (event.key === 'Escape') { setText(''); event.currentTarget.blur(); } event.stopPropagation(); }} />
    </form>
  </aside>
  </>;
}
