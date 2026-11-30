import { useEffect, useRef, useState } from 'react';
import './index.css';
import AvatarScene from './components/AvatarScene';
import SetupPage from './components/SetupPage';
import CustomisePage from './components/CustomisePage';
import UsernamePage from './components/UsernamePage';
import { DEFAULT_APPEARANCE, MOVE_EFFECTS, normalizeAppearance } from './components/avatarParts';
import Room from './components/Room';
import { connectSocket, sendMessage } from './networking/socket';
import { voice } from './networking/voice';
import { startUpdateCheck } from './updateCheck';
import { goAfter, installAberration } from './aberration';
import { CHAT } from './components/scene/config';

// VARIABLES
const BUTTONS = { create: 'Create Room', join: 'Join Room', back: 'Back' };
const INFO = {
  about: 'A shared 3D room for up to 4 people. Create a room or join one with a code, then build, explore and talk together.',
  hint: 'Click character to customise',
};
const TITLE = { left: ['S', 'P'], right: ['C', 'E'] };
const LOBBY = { codeLength: 6, joinTitle: 'JOIN ROOM', codePlaceholder: 'ROOM CODE' };
const TRANSITION = { durationMs: 380 };
const CIRCLE = { startScale: 0.03, durationMs: 320 };

const PLAYER = { speed: 4, avatarScale: 1, minSpeed: 2, maxSpeed: 8, minScale: 0.6, maxScale: 1.3, nameLength: 16 };
const STORAGE_KEY = 'sp_ce_avatar';

const SPACE_DEFAULTS = {
  floorSize: 40,
  backgroundColor: '#ffffff', floorColor: '#eeeeee',
  allowRotation: true, allowCollision: true, allowVoiceChat: true,
  guestsCanPlace: true, guestsCanDelete: true, snapToGrid: true, gridMovement: true, showGrid: true,
  brightness: 1, teleportCooldown: 5, infiniteVoid: false,
};
const SERVER_VERSION = 11;
const OUTDATED_SERVER = 'SERVER IS OUT OF DATE. STOP IT AND RUN node server.js AGAIN (NAMES, TELEPORT AND MOVE EFFECTS NEED THE NEW SERVER).';

// PROFILE
function loadProfile() {
  const clamp = (value, min, max, fallback) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return {
      speed: clamp(Number(saved?.speed), PLAYER.minSpeed, PLAYER.maxSpeed, PLAYER.speed),
      avatarScale: clamp(Number(saved?.avatarScale), PLAYER.minScale, PLAYER.maxScale, PLAYER.avatarScale),
      appearance: normalizeAppearance(saved?.appearance),
      name: typeof saved?.name === 'string' ? saved.name.slice(0, PLAYER.nameLength) : '',
      moveEffect: MOVE_EFFECTS.some(item => item.id === saved?.moveEffect) ? saved.moveEffect : 'squash',
    };
  } catch { return { speed: PLAYER.speed, avatarScale: PLAYER.avatarScale, appearance: DEFAULT_APPEARANCE, name: '', moveEffect: 'squash' }; }
}
function saveProfile(profile) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch {  }
}

// HOMEPAGE
function TopButtons({ onCreate, onJoin, connected }) {
  return <div className="top-buttons">
    <button className="menu-button" data-go onClick={onCreate} disabled={!connected}>{BUTTONS.create}</button>
    <button className="menu-button" data-go onClick={onJoin} disabled={!connected}>{BUTTONS.join}</button>
  </div>;
}
function LeftTitle() {
  return <div className="title-left">{TITLE.left.map((letter, i) => <span key={i}>{letter}</span>)}</div>;
}
function RightTitle() {
  return <div className="title-right">{TITLE.right.map((letter, i) => <span key={i}>{letter}</span>)}</div>;
}
function Title() { return <div className="title"><LeftTitle /><RightTitle /></div>; }
function Underscore() { return <div className="underscore" />; }
function Avatar({ scale, appearance, onSelect }) {
  return <AvatarScene scale={scale} appearance={appearance} onSelect={onSelect} />;
}
function ConnectionStatus({ status }) { return <div className="connection-status">Server: {status}</div>; }
function ErrorMessage({ error }) { return error ? <div className="error-message">{error}</div> : null; }

// JOIN MENU
function JoinMenu({ onJoin, onBack }) {
  const [code, setCode] = useState('');
  function submit(event) {
    event.preventDefault();
    if (code.length === LOBBY.codeLength) onJoin(code);
  }
  return <div className="lobby-overlay"><form className="lobby-panel" onSubmit={submit}>
    <h2>{LOBBY.joinTitle}</h2>
    <input aria-label="Room code" value={code} maxLength={LOBBY.codeLength}
      placeholder={LOBBY.codePlaceholder}
      onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
    <button type="submit" data-go>{BUTTONS.join}</button>
    <button type="button" data-go onClick={onBack}>{BUTTONS.back}</button>
  </form></div>;
}

// PAGES
function UpdateNotice() { return <button className="error-message update-notice" onClick={() => window.location.reload()}>NEW VERSION READY — CLICK TO UPDATE</button>; }
function OutdatedNotice() { return <div className="error-message">{OUTDATED_SERVER}</div>; }
function InfoBox() {
  const [open, setOpen] = useState(true);
  const [clicks, setClicks] = useState(0);
  return <div className="home-info-wrap">
    <aside className={`home-info${open ? '' : ' collapsed'}`}>
      <p>{INFO.about}</p>
      <strong>{INFO.hint}</strong>
    </aside>
    <button key={clicks} className={`info-toggle${clicks ? ' pop' : ''}`}
      onClick={() => { setOpen(value => !value); setClicks(count => count + 1); }}
      aria-label={open ? 'Hide info' : 'Show info'} aria-expanded={open}>×</button>
  </div>;
}
function HomePage({ status, error, avatarScale, appearance, onCustomise, onCreate, onJoin, showJoin, onJoinCode, onBack }) {
  return <main className="app">
    <TopButtons connected={status === 'connected'} onCreate={onCreate} onJoin={onJoin} />
    <Title /><Avatar scale={avatarScale} appearance={appearance}
      onSelect={point => goAfter(document.querySelector('.avatar-container'), () => onCustomise(point))} /><Underscore />
    <ConnectionStatus status={status} />
    <InfoBox />
    {showJoin && <JoinMenu onJoin={onJoinCode} onBack={onBack} />}
    <ErrorMessage error={error} />
  </main>;
}
function RoomSetupPage(props) { return <SetupPage {...props} />; }
function RoomPage(props) { return <Room {...props} />; }
function WhiteTransition({ visible }) {
  return <div className={`white-transition${visible ? ' is-visible' : ''}`} aria-hidden="true" />;
}

// MAIN BODY
function App() {
  const socketRef = useRef(null);
  const timersRef = useRef([]);
  const [status, setStatus] = useState('connecting');
  const [page, setPage] = useState('home');
  const [fade, setFade] = useState(true);
  const [room, setRoom] = useState(null);
  const [myId, setMyId] = useState(null);
  const [players, setPlayers] = useState([]);
  const [chat, setChat] = useState([]);
  const [objects, setObjects] = useState([]);
  const [models, setModels] = useState(() => new Map());
  const [settings, setSettings] = useState(loadProfile);
  const [outdated, setOutdated] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [space, setSpace] = useState({ ...SPACE_DEFAULTS });
  const [ownerId, setOwnerId] = useState(null);
  const [showJoin, setShowJoin] = useState(false);
  const [pending, setPending] = useState(null);
  const [circle, setCircle] = useState(null);
  const [error, setError] = useState('');
  const [voiceUi, setVoiceUi] = useState({ on: false, muted: false, error: '' });
  useEffect(() => {
    if (!error) return undefined;
    const timer = setTimeout(() => setError(''), 3500);
    return () => clearTimeout(timer);
  }, [error]);
  const pageRef = useRef('home');
  const transitioningRef = useRef(false);
  const settingsRef = useRef(settings);
  const myIdRef = useRef(null);

  function navigate(nextPage) {
    if (transitioningRef.current || pageRef.current === nextPage) return;
    transitioningRef.current = true;
    setFade(true);
    const timer = window.setTimeout(() => {
      pageRef.current = nextPage;
      setPage(nextPage);
      const afterPaint = window.setTimeout(() => {
        setFade(false);
        const finish = window.setTimeout(() => { transitioningRef.current = false; }, TRANSITION.durationMs);
        timersRef.current.push(finish);
      }, 30);
      timersRef.current.push(afterPaint);
    }, TRANSITION.durationMs);
    timersRef.current.push(timer);
  }

  useEffect(() => {
    const initialFade = window.setTimeout(() => setFade(false), 50);
    timersRef.current.push(initialFade);
    return () => timersRef.current.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    let active = true;
    const socket = connectSocket(message => {
      if (!active) return;
      switch (message.type) {
        case 'JOINED_ROOM':
          setChat([]);
          setRoom({ code: message.code, playerCount: message.players?.length || 1 });
          setPlayers(message.players || []);
          setObjects(message.objects || []);
          setMyId(message.playerId);
          myIdRef.current = message.playerId;
          voice.configure({ myId: message.playerId });
          setOwnerId(message.ownerId);
          setSpace({ ...SPACE_DEFAULTS, ...message.space });
          sendMessage(socketRef.current, 'SET_PLAYER_SETTINGS', settingsRef.current);
          setOutdated(!message.space || message.version !== SERVER_VERSION);
          setError('');
          setShowJoin(false);
          navigate('setup');
          break;
        case 'ROOM_UPDATE':
          setRoom(current => current?.code === message.code
            ? { ...current, playerCount: message.playerCount } : current);
          setPlayers(message.players || []);
          if (message.ownerId) setOwnerId(message.ownerId);
          break;
        case 'SPACE_UPDATED':
          if (message.ownerId) setOwnerId(message.ownerId);
          if (message.by !== myIdRef.current) setSpace({ ...SPACE_DEFAULTS, ...message.space });
          break;
        case 'ENTERED_ROOM':
          setSpace({ ...SPACE_DEFAULTS, ...message.space });
          if (message.ownerId) setOwnerId(message.ownerId);
          setObjects(message.objects || []);
          setPlayers(message.players || []);
          navigate('room');
          break;
        case 'VOICE_STATE':
          setPlayers(current => current.map(player => player.id === message.playerId
            ? { ...player, voice: message.voice } : player));
          if (!message.voice.on) voice.closePeer(message.playerId);
          break;
        case 'VOICE_SIGNAL': voice.handleSignal(message.from, message.signal); break;
        case 'PLAYER_MOVED':
          setPlayers(current => current.map(player => player.id === message.playerId
            ? { ...player, position: message.position } : player));
          break;
        case 'PLAYER_POSE':
          setPlayers(current => current.map(player => player.id === message.playerId
            ? { ...player, posing: message.on } : player));
          break;
        case 'MODEL_ADDED':
          setModels(current => new Map(current).set(message.model.id, message.model));
          break;
        case 'OBJECT_ADDED': setObjects(current => [...current, message.object]); break;
        case 'OBJECT_UPDATED': setObjects(current => current.map(object =>
          object.id === message.object.id ? message.object : object)); break;
        case 'OBJECT_DELETED': setObjects(current => current.filter(object => object.id !== message.id)); break;
        case 'CHAT':
          setChat(current => [...current.slice(-(CHAT.logLimit - 1)), { id: message.id, from: message.from, name: message.name, text: message.text, to: message.to, toName: message.toName, at: Date.now() }]);
          break;
        case 'LEFT_ROOM':
          stopVoice();
          setChat([]);
          setRoom(null); setObjects([]); setModels(new Map()); setPlayers([]); setMyId(null); setOwnerId(null);
          myIdRef.current = null;
          navigate('home');
          break;
        case 'ERROR': setError(message.message); break;
        default: break;
      }
    }, newStatus => {
      if (!active) return;
      setStatus(newStatus);
      if (newStatus === 'disconnected' || newStatus === 'error') {
        stopVoice();
        setRoom(null); setObjects([]); setModels(new Map()); setPlayers([]); setChat([]); setMyId(null); setOwnerId(null); myIdRef.current = null;
        setSpace({ ...SPACE_DEFAULTS });
        navigate('home');
      }
    });
    socketRef.current = socket;
    voice.configure({ sendSignal: (to, signal) => sendMessage(socketRef.current, 'VOICE_SIGNAL', { to, signal }) });
    return () => {
      active = false;
      socket.close();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, []);

  // ROOM ACTIONS
  function createRoom() { setError(''); setPending({ type: 'create' }); navigate('username'); }
  function joinRoom(code) { setError(''); setPending({ type: 'join', code }); setShowJoin(false); navigate('username'); }
  function submitUsername(name) {
    const next = { ...settingsRef.current, name };
    settingsRef.current = next;
    setSettings(next);
    saveProfile({ speed: next.speed, avatarScale: next.avatarScale, appearance: next.appearance, name, moveEffect: next.moveEffect });
    setError('');
    if (pending?.type === 'join') sendMessage(socketRef.current, 'JOIN_ROOM', { code: pending.code, name });
    else sendMessage(socketRef.current, 'CREATE_ROOM', { name });
  }
  // VOICE
  function stopVoice() {
    voice.stop();
    setVoiceUi({ on: false, muted: false, error: '' });
  }
  async function toggleVoice() {
    if (voiceUi.on) {
      stopVoice();
      sendMessage(socketRef.current, 'SET_VOICE', { on: false, muted: false });
      return;
    }
    try {
      await voice.start();
      setVoiceUi({ on: true, muted: false, error: '' });
      sendMessage(socketRef.current, 'SET_VOICE', { on: true, muted: false });
    } catch (problem) {
      voice.stop();
      const denied = problem?.name === 'NotAllowedError' || problem?.name === 'SecurityError';
      setVoiceUi({ on: false, muted: false, error: denied ? 'MICROPHONE ACCESS WAS DENIED' : (problem?.message || 'NO MICROPHONE FOUND').toUpperCase() });
    }
  }
  function toggleMute() {
    if (!voiceUi.on) return;
    const muted = !voiceUi.muted;
    voice.setMuted(muted);
    setVoiceUi(current => ({ ...current, muted }));
    sendMessage(socketRef.current, 'SET_VOICE', { on: true, muted });
  }
  useEffect(() => startUpdateCheck(() => setUpdateReady(true)), []);
  useEffect(() => installAberration(), []);
  useEffect(() => {
    if (updateReady && page === 'home') window.location.reload();
  }, [updateReady, page]);
  useEffect(() => {
    if (!space.allowVoiceChat && voiceUi.on) stopVoice();
  }, [space.allowVoiceChat]);

  function leaveRoom() {
    stopVoice();
    setChat([]);
    sendMessage(socketRef.current, 'LEAVE_ROOM');
    setRoom(null); setObjects([]); setModels(new Map()); setPlayers([]); setMyId(null); setOwnerId(null); setError('');
    myIdRef.current = null;
    navigate('home');
  }
  function sendChat(text, to) { sendMessage(socketRef.current, 'CHAT', to ? { text, to } : { text }); }
  function openJoinMenu() { setShowJoin(true); setError(''); }
  function closeJoinMenu() { setShowJoin(false); setError(''); }
  function changeSettings(name, value) {
    const next = { ...settingsRef.current, [name]: value };
    settingsRef.current = next;
    setSettings(next);
    saveProfile({ speed: next.speed, avatarScale: next.avatarScale, appearance: next.appearance, name: next.name, moveEffect: next.moveEffect });
    sendMessage(socketRef.current, 'SET_PLAYER_SETTINGS', next);
  }
  function changeAppearance(part, changes) {
    const current = settingsRef.current;
    const next = { ...current, appearance: { ...current.appearance, [part]: { ...current.appearance[part], ...changes } } };
    settingsRef.current = next;
    setSettings(next);
    saveProfile({ speed: next.speed, avatarScale: next.avatarScale, appearance: next.appearance, name: next.name, moveEffect: next.moveEffect });
    sendMessage(socketRef.current, 'SET_PLAYER_SETTINGS', next);
  }
  function resetAppearance() {
    const next = { ...settingsRef.current, appearance: DEFAULT_APPEARANCE };
    settingsRef.current = next;
    setSettings(next);
    saveProfile({ speed: next.speed, avatarScale: next.avatarScale, appearance: next.appearance, name: next.name, moveEffect: next.moveEffect });
  }
  function applyAvatar(draft) {
    const next = { ...settingsRef.current, speed: draft.speed, avatarScale: draft.avatarScale,
      appearance: draft.appearance, moveEffect: draft.moveEffect };
    settingsRef.current = next;
    setSettings(next);
    saveProfile({ speed: next.speed, avatarScale: next.avatarScale, appearance: next.appearance, name: next.name, moveEffect: next.moveEffect });
    sendMessage(socketRef.current, 'UPDATE_AVATAR', next);
  }
  function openCustomise({ x, y }) {
    if (transitioningRef.current || pageRef.current !== 'home') return;
    transitioningRef.current = true;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    setCircle({ x, y, radius, grow: false });
    requestAnimationFrame(() => requestAnimationFrame(() => setCircle(current => current && { ...current, grow: true })));
  }
  function circleDone() {
    pageRef.current = 'customise';
    setPage('customise');
    window.setTimeout(() => { setCircle(null); transitioningRef.current = false; }, 60);
  }
  function changeSpace(name, value) {
    setSpace(current => ({ ...current, [name]: value }));
    sendMessage(socketRef.current, 'SET_SPACE_SETTINGS', { changes: { [name]: value } });
  }
  function enterRoom() {
    sendMessage(socketRef.current, 'SET_PLAYER_SETTINGS', settingsRef.current);
    sendMessage(socketRef.current, 'ENTER_ROOM');
  }

  // WORLD ACTIONS
  function addObject(shape, extra = {}) { setError(''); sendMessage(socketRef.current, 'ADD_OBJECT', { shape, ...extra }); }
  function duplicateObject(id) { setError(''); sendMessage(socketRef.current, 'DUPLICATE_OBJECT', { id }); }
  function uploadModel(model) { sendMessage(socketRef.current, 'UPLOAD_MODEL', model); }
  function updateObject(id, changes) { setError(''); sendMessage(socketRef.current, 'UPDATE_OBJECT', { id, ...changes }); }
  function deleteObject(id) { setError(''); sendMessage(socketRef.current, 'DELETE_OBJECT', { id }); }
  function teleportPlayer(position) { sendMessage(socketRef.current, 'PLAYER_TELEPORT', { position }); }
  function setPose(on) { sendMessage(socketRef.current, 'PLAYER_POSE', { on }); }
  function movePlayer(position) { sendMessage(socketRef.current, 'PLAYER_MOVE', { position }); }

  // MAIN RENDER
  return <>
    {page === 'home' && <HomePage status={status} error={error} avatarScale={settings.avatarScale}
      appearance={settings.appearance} onCustomise={openCustomise}
      onCreate={createRoom} onJoin={openJoinMenu} showJoin={showJoin}
      onJoinCode={joinRoom} onBack={closeJoinMenu} />}
    {page === 'username' && <UsernamePage initial={settings.name} error={error} onSubmit={submitUsername}
      onBack={() => { setError(''); navigate('home'); }} />}
    {page === 'customise' && <CustomisePage appearance={settings.appearance}
      onChange={changeAppearance} onReset={resetAppearance} onBack={() => navigate('home')} />}
    {circle && <div className="circle-reveal" onTransitionEnd={event => { if (event.propertyName === 'transform') circleDone(); }}
      style={{ left: circle.x, top: circle.y, width: circle.radius * 2, height: circle.radius * 2,
        transform: `translate(-50%, -50%) scale(${circle.grow ? 1 : CIRCLE.startScale})`,
        transition: circle.grow ? `transform ${CIRCLE.durationMs}ms ease-in` : 'none' }} />}
    {page === 'setup' && room && <RoomSetupPage room={room} settings={settings}
      onSettingsChange={changeSettings} space={space} isOwner={myId === ownerId}
      onSpaceChange={changeSpace} onEnter={enterRoom} onBack={leaveRoom} />}
    {page === 'room' && room && <RoomPage room={room} objects={objects} models={models} onUploadModel={uploadModel} onDuplicateObject={duplicateObject}
      players={players} myId={myId} ownerId={ownerId} space={space} onAddObject={addObject}
      onUpdateObject={updateObject} onDeleteObject={deleteObject}
      onMove={movePlayer} onPose={setPose} onAvatar={applyAvatar} onVoid={on => changeSpace('infiniteVoid', on)} onTeleport={teleportPlayer} onLeave={leaveRoom} error={error}
      voice={voiceUi} onToggleVoice={toggleVoice} onToggleMute={toggleMute} chat={chat} onChat={sendChat} />}
    {outdated && page !== 'home' && <OutdatedNotice />}
    {updateReady && page !== 'home' && <UpdateNotice />}
    <WhiteTransition visible={fade} />
  </>;
}
export default App;
