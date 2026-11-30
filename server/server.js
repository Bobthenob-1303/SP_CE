const { WebSocketServer, WebSocket } = require('ws');
const crypto = require('node:crypto');
const http = require('node:http');

// VARIABLES
const SERVER = {
  port: Number(process.env.PORT) || 3000,
  version: 11,
  maxPlayers: 16,
  codeLength: 6,
  alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  maxObjects: 100,
  maxMessageBytes: 8192,
  maxUploadBytes: 4_500_000,
  roomIdleMinutes: 5,
  chatMaxChars: 200,
  chatMinGapMs: 300,
  idleCheckSeconds: 30,
};
const PLAYER = {
  minSpeed: 2,
  maxSpeed: 8,
  defaultSpeed: 4,
  minScale: 0.6,
  maxScale: 1.3,
  defaultScale: 1,
  maxMoveDistancePerSecond: 11,
  movementAllowance: 1.5,
  startPositions: [[-2, 0, 0], [2, 0, 0], [0, 0, -2], [0, 0, 2], [-2, 0, -2], [2, 0, -2], [-2, 0, 2], [2, 0, 2],
    [-4, 0, 0], [4, 0, 0], [0, 0, -4], [0, 0, 4], [-4, 0, -4], [4, 0, -4], [-4, 0, 4], [4, 0, 4]],
  minTeleportGapMs: 100,
  moveEffects: ['squash', 'fade', 'fly', 'slime'],
  defaultMoveEffect: 'squash',
  maxNameLength: 16,
  defaultName: 'PLAYER',
};
const OBJECT = {
  allowedShapes: ['cube', 'sphere', 'pyramid', 'hexagon', 'plane', 'wall', 'model'],
  defaultScale: 1,
  minScale: 0.3,
  maxScale: 8,
  heights: { cube: 1, sphere: 1, pyramid: 1.2, hexagon: 0.6, plane: 0.1, model: 1 },
  defaultColors: {
    cube: '#ed8358', sphere: '#6a9ddd', pyramid: '#9f81ce', hexagon: '#6fbf8b', plane: '#d9c36a', wall: '#8fb7d6',
  },
  planeTiles: [2, 400],
  defaultPlaneTiles: [4, 4],
  defaultWallTiles: [4, 3],
  wallThickness: 0.1,
  maxRotation: 1000,
  pyramidRadius: 0.7,
  stackEpsilon: 0.02,
};
const MODEL = {
  maxPerRoom: 12,
  maxBase64Chars: 4_200_000,
  maxNameLength: 40,
  magicBase64: 'Z2xURg',
};
const APPEARANCE = {
  shapes: {
    head: ['box', 'sphere', 'rounded', 'bevel', 'triangle', 'hexagon'],
    torso: ['diamond', 'box', 'cylinder', 'rounded', 'bevel', 'triangle', 'hexagon'],
    arms: ['cylinder', 'box', 'rounded', 'bevel', 'prism', 'hexagon'],
    legs: ['cylinder', 'box', 'rounded', 'bevel', 'prism', 'hexagon'],
    hat: ['pyramid', 'cone', 'dome', 'box', 'cylinder', 'triangle', 'none'],
  },
  colors: { head: '#255255', torso: '#ff0000', arms: '#d9d9d9', legs: '#d9d9d9', hat: '#d9d9d9' },
};
const SPACE = {
  defaults: {
    floorSize: 40,
    backgroundColor: '#ffffff',
    floorColor: '#eeeeee',
    allowRotation: true,
    allowCollision: true,
    allowVoiceChat: true,
    guestsCanPlace: true,
    guestsCanDelete: true,
    snapToGrid: true,
    gridMovement: true,
    showGrid: true,
    brightness: 1,
    teleportCooldown: 5,
    infiniteVoid: false,
  },
  ranges: { floorSize: [10, 400], brightness: [0.4, 1.6], teleportCooldown: [0, 60] },
  integers: ['floorSize', 'teleportCooldown'],
};

// STATE
const rooms = new Map();
const TAU = Math.PI * 2;

// HELPERS
function finiteNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function normalizeAngle(angle) {
  return ((angle % TAU) + TAU) % TAU;
}

function floorBounds(size) {
  const min = -Math.floor((size - 1) / 2);
  return { min, max: min + size - 1 };
}
function roomBounds(room) {
  return floorBounds(room.space.floorSize);
}
function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function validXZ(position, bounds) {
  return Array.isArray(position) && position.length === 3 &&
    finiteNumber(position[0], bounds.min, bounds.max) &&
    position[1] === 0 &&
    finiteNumber(position[2], bounds.min, bounds.max);
}

function validObjectXZ(position, bounds) {
  return Array.isArray(position) && position.length === 3 &&
    finiteNumber(position[0], bounds.min - 0.5, bounds.max + 0.5) &&
    finiteNumber(position[2], bounds.min - 0.5, bounds.max + 0.5);
}

function send(socket, type, data = {}) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, ...data }));
}

function broadcast(room, type, data = {}) {
  for (const player of room.players) send(player, type, data);
}

function generateCode() {
  let code;
  do {
    code = Array.from({ length: SERVER.codeLength }, () =>
      SERVER.alphabet[crypto.randomInt(SERVER.alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

// ROOMS
function getRoom(socket) {
  const room = rooms.get(socket.roomCode);
  return room && room.players.has(socket) ? room : null;
}

// While the owner is in the Infinite Void, everyone else is frozen
function frozen(socket, room) {
  return room.space.infiniteVoid === true && !isOwner(socket, room);
}

function frozenNotice(socket, room) {
  if (!frozen(socket, room)) return false;
  send(socket, 'ERROR', { message: 'The room creator is in the Infinite Void. You are locked until they return.' });
  return true;
}

function isOwner(socket, room) {
  return room.ownerId === socket.playerId;
}

function cleanAppearance(value) {
  const result = {};
  for (const [part, shapes] of Object.entries(APPEARANCE.shapes)) {
    const given = value && typeof value === 'object' ? value[part] : undefined;
    result[part] = {
      shape: shapes.includes(given?.shape) ? given.shape : shapes[0],
      color: isColor(given?.color) ? given.color.toLowerCase() : APPEARANCE.colors[part],
    };
  }
  return result;
}

function cleanName(value) {
  const text = typeof value === 'string'
    ? value.replace(/[^\w .-]/g, '').replace(/\s+/g, ' ').trim().slice(0, PLAYER.maxNameLength).trim() : '';
  return text || PLAYER.defaultName;
}

function defaultSettings(name) {
  return {
    speed: PLAYER.defaultSpeed, avatarScale: PLAYER.defaultScale, appearance: cleanAppearance(),
    name: cleanName(name), moveEffect: PLAYER.defaultMoveEffect,
  };
}

function publicPlayers(room) {
  return [...room.players].map(socket => ({
    id: socket.playerId,
    position: socket.position,
    entered: socket.entered,
    settings: socket.settings,
    voice: socket.voice || { on: false, muted: false },
    posing: Boolean(socket.posing),
  }));
}

function roomUpdate(room) {
  broadcast(room, 'ROOM_UPDATE', {
    code: room.code,
    playerCount: room.players.size,
    maxPlayers: SERVER.maxPlayers,
    ownerId: room.ownerId,
    players: publicPlayers(room),
  });
}

function leaveRoom(socket) {
  const room = getRoom(socket);
  socket.roomCode = null;
  socket.entered = false;
  socket.voice = { on: false, muted: false };
  socket.posing = false;
  if (!room) return;
  room.players.delete(socket);
  if (room.players.size === 0) { rooms.delete(room.code); return; }
  let voidEnded = false;
  if (room.ownerId === socket.playerId) {
    // Ownership passes to someone already in the room if possible, and the Infinite Void ends with its owner
    const rest = [...room.players];
    room.ownerId = (rest.find(player => player.entered) || rest[0]).playerId;
    if (room.space.infiniteVoid) { room.space = { ...room.space, infiniteVoid: false }; voidEnded = true; }
  }
  roomUpdate(room);
  if (voidEnded) broadcast(room, 'SPACE_UPDATED', { space: room.space, by: null, ownerId: room.ownerId });
}

function joinRoom(socket, code, name) {
  const room = rooms.get(code);
  if (!room) return send(socket, 'ERROR', { message: 'Room does not exist.' });
  if (room.players.has(socket)) return;
  if (room.players.size >= SERVER.maxPlayers) {
    return send(socket, 'ERROR', { message: 'This room is full.' });
  }
  leaveRoom(socket);
  socket.roomCode = code;
  socket.entered = false;
  socket.posing = false;
  const bounds = roomBounds(room);
  const free = PLAYER.startPositions.find(spot => ![...room.players].some(other =>
    Math.hypot(other.position[0] - spot[0], other.position[2] - spot[2]) < 1)) || PLAYER.startPositions[0];
  socket.position = free.map((value, axis) => (axis === 1 ? 0 : clampNumber(value, bounds.min, bounds.max)));
  socket.lastMoveAt = Date.now();
  socket.settings = defaultSettings(name);
  room.players.add(socket);
  send(socket, 'JOINED_ROOM', {
    version: SERVER.version,
    code,
    playerId: socket.playerId,
    ownerId: room.ownerId,
    space: room.space,
    objects: room.objects,
    players: publicPlayers(room),
  });
  roomUpdate(room);
}

function createRoom(socket, name) {
  const code = generateCode();
  rooms.set(code, {
    code, ownerId: socket.playerId, players: new Set(), objects: [], models: new Map(), space: { ...SPACE.defaults },
    lastActive: Date.now(),
  });
  joinRoom(socket, code, name);
}

// PLAYERS
function updateSettings(socket, data) {
  const room = getRoom(socket);
  if (!room || socket.entered) return;
  if (!finiteNumber(data.speed, PLAYER.minSpeed, PLAYER.maxSpeed) ||
      !finiteNumber(data.avatarScale, PLAYER.minScale, PLAYER.maxScale)) return;
  socket.settings = { speed: data.speed, avatarScale: data.avatarScale, appearance: cleanAppearance(data.appearance),
    name: data.name === undefined ? socket.settings.name : cleanName(data.name),
    moveEffect: PLAYER.moveEffects.includes(data.moveEffect) ? data.moveEffect : socket.settings.moveEffect };
  roomUpdate(room);
}

// Changes an entered player's avatar and respawns them at the center of the map
function updateAvatar(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (frozen(socket, room)) return;
  if (!finiteNumber(data.speed, PLAYER.minSpeed, PLAYER.maxSpeed) ||
      !finiteNumber(data.avatarScale, PLAYER.minScale, PLAYER.maxScale)) return;
  socket.settings = { ...socket.settings, speed: data.speed, avatarScale: data.avatarScale,
    appearance: cleanAppearance(data.appearance),
    moveEffect: PLAYER.moveEffects.includes(data.moveEffect) ? data.moveEffect : socket.settings.moveEffect };
  socket.position = [0, 0, 0];
  socket.lastMoveAt = Date.now();
  roomUpdate(room);
  broadcast(room, 'PLAYER_MOVED', { playerId: socket.playerId, position: socket.position });
}

function enterRoom(socket) {
  const room = getRoom(socket);
  if (!room) return;
  socket.entered = true;
  socket.posing = false;
  socket.lastMoveAt = Date.now();
  send(socket, 'ENTERED_ROOM', {
    code: room.code,
    ownerId: room.ownerId,
    space: room.space,
    objects: room.objects,
    players: publicPlayers(room),
  });
  for (const model of room.models.values()) send(socket, 'MODEL_ADDED', { model });
  roomUpdate(room);
}

function teleportPlayer(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered || !validXZ(data.position, roomBounds(room))) return;
  if (frozen(socket, room)) return;
  const now = Date.now();
  const cooldownMs = room.space.teleportCooldown * 1000;
  const sinceLast = now - (socket.lastTeleportAt || 0);
  if (sinceLast < PLAYER.minTeleportGapMs) return;
  if (sinceLast < cooldownMs - 250) {
    return send(socket, 'ERROR', { message: 'Teleport is still cooling down.' });
  }
  socket.lastTeleportAt = now;
  socket.lastMoveAt = now;
  socket.position = [...data.position];
  broadcast(room, 'PLAYER_MOVED', { playerId: socket.playerId, position: socket.position });
}

function chatMessage(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered || typeof data.text !== 'string') return;
  const text = data.text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SERVER.chatMaxChars);
  if (!text) return;
  const now = Date.now();
  if (now - (socket.lastChatAt || 0) < SERVER.chatMinGapMs) return;
  socket.lastChatAt = now;
  const message = { id: crypto.randomUUID(), from: socket.playerId, name: socket.settings.name, text };
  if (data.to === undefined || data.to === null) return broadcast(room, 'CHAT', message);
  const target = [...room.players].find(player => player.playerId === data.to && player.entered && player !== socket);
  if (!target) return send(socket, 'ERROR', { message: 'That player is no longer in the room.' });
  const whisper = { ...message, to: target.playerId, toName: target.settings.name };
  send(target, 'CHAT', whisper);
  send(socket, 'CHAT', whisper);
}

function setVoice(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (typeof data.on !== 'boolean' || typeof data.muted !== 'boolean') return;
  if (data.on && !room.space.allowVoiceChat) {
    return send(socket, 'ERROR', { message: 'Voice chat is disabled in this space.' });
  }
  socket.voice = { on: data.on, muted: data.on && data.muted };
  broadcast(room, 'VOICE_STATE', { playerId: socket.playerId, voice: socket.voice });
}

function relayVoiceSignal(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered || !socket.voice?.on || !room.space.allowVoiceChat) return;
  if (typeof data.to !== 'string' || !data.signal || typeof data.signal !== 'object') return;
  const target = [...room.players].find(player => player.playerId === data.to && player.entered && player.voice?.on);
  if (target) send(target, 'VOICE_SIGNAL', { from: socket.playerId, signal: data.signal });
}

function setPose(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (data.on === true && frozen(socket, room)) return;
  socket.posing = data.on === true;
  broadcast(room, 'PLAYER_POSE', { playerId: socket.playerId, on: socket.posing });
}

function movePlayer(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered || !validXZ(data.position, roomBounds(room))) return;
  if (frozen(socket, room)) return;
  const now = Date.now();
  const delta = Math.max(0, (now - socket.lastMoveAt) / 1000);
  const distance = Math.hypot(data.position[0] - socket.position[0], data.position[2] - socket.position[2]);
  const limit = PLAYER.maxMoveDistancePerSecond * delta + PLAYER.movementAllowance;
  if (distance > limit) return;
  socket.lastMoveAt = now;
  socket.position = [...data.position];
  broadcast(room, 'PLAYER_MOVED', { playerId: socket.playerId, position: socket.position });
}

// SPACE SETTINGS
function validSpaceValue(key, value) {
  const fallback = SPACE.defaults[key];
  if (typeof fallback === 'boolean') return typeof value === 'boolean';
  if (typeof fallback === 'string') return isColor(value);
  const [min, max] = SPACE.ranges[key];
  if (SPACE.integers.includes(key) && !Number.isInteger(value)) return false;
  return finiteNumber(value, min, max);
}

function updateSpace(socket, data) {
  const room = getRoom(socket);
  if (!room) return;
  if (!isOwner(socket, room)) {
    return send(socket, 'ERROR', { message: 'Only the room creator can change space settings.' });
  }
  const changes = data.changes;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return;
  const next = { ...room.space };
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(SPACE.defaults, key) || !validSpaceValue(key, value)) return;
    next[key] = value;
  }
  const floorChanged = next.floorSize !== room.space.floorSize;
  const voidStarted = next.infiniteVoid && !room.space.infiniteVoid;
  room.space = next;
  if (voidStarted) {
    // Everyone else is locked, so any pose they were holding is dropped
    for (const player of room.players) {
      if (player.playerId === room.ownerId || !player.posing) continue;
      player.posing = false;
      broadcast(room, 'PLAYER_POSE', { playerId: player.playerId, on: false });
    }
  }
  if (!next.allowVoiceChat) {
    for (const player of room.players) {
      if (!player.voice?.on) continue;
      player.voice = { on: false, muted: false };
      broadcast(room, 'VOICE_STATE', { playerId: player.playerId, voice: player.voice });
    }
  }
  broadcast(room, 'SPACE_UPDATED', { space: room.space, by: socket.playerId });
  if (floorChanged) fitToFloor(room);
}
function fitToFloor(room) {
  const bounds = roomBounds(room);
  for (const player of room.players) {
    const x = clampNumber(player.position[0], bounds.min, bounds.max);
    const z = clampNumber(player.position[2], bounds.min, bounds.max);
    if (x === player.position[0] && z === player.position[2]) continue;
    player.position = [x, 0, z];
    broadcast(room, 'PLAYER_MOVED', { playerId: player.playerId, position: player.position });
  }
  const affected = new Set();
  for (const object of room.objects) {
    if (object.size && object.size.some(value => value > room.space.floorSize)) {
      object.size = object.size.map(value => Math.min(value, room.space.floorSize));
      affected.add(object);
    }
  }
  for (const object of room.objects) {
    const x = clampNumber(object.position[0], bounds.min - 0.5, bounds.max + 0.5);
    const z = clampNumber(object.position[2], bounds.min - 0.5, bounds.max + 0.5);
    if (x === object.position[0] && z === object.position[2]) continue;
    object.position[0] = x;
    object.position[2] = z;
    affected.add(object);
  }
  if (affected.size === 0) return;
  for (const object of settleObjects(room.objects)) affected.add(object);
  broadcastObjects(room, affected);
}

// STACKING
function footprint(object) {
  const half = 0.5 * object.scale;
  let halfX = half;
  let halfZ = half;
  if (object.shape === 'plane') { halfX = object.size[0] / 2; halfZ = object.size[1] / 2; }
  if (object.shape === 'wall') { halfX = object.size[0] / 2; halfZ = OBJECT.wallThickness / 2; }
  return { x: object.position[0], z: object.position[2], halfX, halfZ, angle: object.rotation || 0 };
}

function rectAxes(rect) {
  const cos = Math.cos(rect.angle);
  const sin = Math.sin(rect.angle);
  return [[cos, -sin], [sin, cos]];
}

function footprintsOverlap(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const axesA = rectAxes(a);
  const axesB = rectAxes(b);
  for (const [ux, uz] of [...axesA, ...axesB]) {
    const reach = (rect, axes) =>
      rect.halfX * Math.abs(ux * axes[0][0] + uz * axes[0][1]) + rect.halfZ * Math.abs(ux * axes[1][0] + uz * axes[1][1]);
    if (Math.abs(dx * ux + dz * uz) >= reach(a, axesA) + reach(b, axesB) - OBJECT.stackEpsilon) return false;
  }
  return true;
}

function objectHeight(object) {
  if (object.shape === 'plane') return OBJECT.heights.plane;
  if (object.shape === 'wall') return object.size[1];
  return OBJECT.heights[object.shape] * object.scale;
}

function settleObjects(objects) {
  const changed = [];
  const surfaces = [];
  for (const object of objects) {
    const height = objectHeight(object);
    const print = footprint(object);
    const stacks = object.shape === 'cube' || object.shape === 'plane';
    let base = 0;
    for (const surface of surfaces) {
      if (!stacks && surface.shape !== 'plane') continue;
      if (surface.top > base && footprintsOverlap(print, surface.print)) base = surface.top;
    }
    if (stacks) surfaces.push({ print, top: base + height, shape: object.shape });
    const y = base + height / 2;
    if (Math.abs(object.position[1] - y) > 1e-9) { object.position[1] = y; changed.push(object); }
  }
  return changed;
}

function broadcastObjects(room, objects) {
  for (const object of objects) {
    broadcast(room, 'OBJECT_UPDATED', { object: { ...object, position: [...object.position] } });
  }
}

// OBJECTS
function addObject(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered || !OBJECT.allowedShapes.includes(data.shape)) return;
  if (frozenNotice(socket, room)) return;
  if (!isOwner(socket, room) && !room.space.guestsCanPlace) {
    return send(socket, 'ERROR', { message: 'The room creator has disabled placing objects.' });
  }
  if (room.objects.length >= SERVER.maxObjects) return send(socket, 'ERROR', { message: 'Object limit reached.' });
  let x = 0;
  let z = 0;
  if (data.position !== undefined) {
    if (!validObjectXZ(data.position, roomBounds(room))) return;
    x = data.position[0];
    z = data.position[2];
  }
  let color = OBJECT.defaultColors[data.shape];
  if (data.color !== undefined) {
    if (!isColor(data.color)) return;
    color = data.color.toLowerCase();
  }
  let modelId;
  if (data.shape === 'model') {
    if (typeof data.modelId !== 'string' || !room.models.has(data.modelId)) return;
    modelId = data.modelId;
    color = undefined;
  }
  let rotation = 0;
  if (data.rotation !== undefined && room.space.allowRotation) {
    if (!finiteNumber(data.rotation, -OBJECT.maxRotation, OBJECT.maxRotation)) return;
    rotation = normalizeAngle(data.rotation);
  }
  const object = {
    id: crypto.randomUUID(), shape: data.shape,
    position: [x, 0, z],
    scale: OBJECT.defaultScale,
    rotation,
  };
  if (color) object.color = color;
  if (modelId) object.modelId = modelId;
  if (data.shape === 'plane') object.size = [...OBJECT.defaultPlaneTiles];
  if (data.shape === 'wall') object.size = [...OBJECT.defaultWallTiles];
  room.objects.push(object);
  settleObjects(room.objects);
  broadcast(room, 'OBJECT_ADDED', { object });
}

function updateObject(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (frozenNotice(socket, room)) return;
  const object = room.objects.find(item => item.id === data.id);
  if (!object) return;
  if (data.scale !== undefined && (object.shape === 'plane' || object.shape === 'wall' ||
      !finiteNumber(data.scale, OBJECT.minScale, OBJECT.maxScale))) return;
  if (data.color !== undefined && (object.shape === 'model' || !isColor(data.color))) return;
  if (data.size !== undefined) {
    const low = OBJECT.planeTiles[0];
    const high = Math.min(OBJECT.planeTiles[1], room.space.floorSize);
    if ((object.shape !== 'plane' && object.shape !== 'wall') || !Array.isArray(data.size) || data.size.length !== 2 ||
        !data.size.every(value => Number.isInteger(value) && value >= low && value <= high)) return;
  }
  if (data.position !== undefined && !validObjectXZ(data.position, roomBounds(room))) return;
  if (data.rotation !== undefined) {
    if (!room.space.allowRotation) {
      return send(socket, 'ERROR', { message: 'Rotation is disabled in this space.' });
    }
    if (!finiteNumber(data.rotation, -OBJECT.maxRotation, OBJECT.maxRotation)) return;
  }
  if (data.scale !== undefined) object.scale = data.scale;
  if (data.color !== undefined) object.color = data.color.toLowerCase();
  if (data.size !== undefined) object.size = [...data.size];
  if (data.rotation !== undefined) object.rotation = normalizeAngle(data.rotation);
  if (data.position !== undefined) {
    object.position[0] = data.position[0];
    object.position[2] = data.position[2];
    room.objects.splice(room.objects.indexOf(object), 1);
    room.objects.push(object);
  }
  const affected = new Set(settleObjects(room.objects));
  affected.add(object);
  broadcastObjects(room, affected);
}

function uploadModel(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (frozenNotice(socket, room)) return;
  if (!isOwner(socket, room) && !room.space.guestsCanPlace) {
    return send(socket, 'ERROR', { message: 'The room creator has disabled placing objects.' });
  }
  const { id, name, data: file } = data;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(id)) return;
  if (room.models.has(id)) return;
  if (typeof file !== 'string' || file.length > MODEL.maxBase64Chars || !file.startsWith(MODEL.magicBase64) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(file)) {
    return send(socket, 'ERROR', { message: 'That model is not a valid .glb file or is too large.' });
  }
  if (room.models.size >= MODEL.maxPerRoom) {
    return send(socket, 'ERROR', { message: `A room can hold ${MODEL.maxPerRoom} custom models.` });
  }
  const label = typeof name === 'string' ? name.replace(/[^\w .()-]/g, '').slice(0, MODEL.maxNameLength) : '';
  const model = { id, name: label || 'MODEL', data: file };
  room.models.set(id, model);
  broadcast(room, 'MODEL_ADDED', { model });
}

function duplicateObject(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (frozenNotice(socket, room)) return;
  const source = room.objects.find(item => item.id === data.id);
  if (!source) return;
  if (!isOwner(socket, room) && !room.space.guestsCanPlace) {
    return send(socket, 'ERROR', { message: 'The room creator has disabled placing objects.' });
  }
  if (room.objects.length >= SERVER.maxObjects) return send(socket, 'ERROR', { message: 'Object limit reached.' });
  const position = [source.position[0], 0, source.position[2] - 1];
  if (!validObjectXZ(position, roomBounds(room))) {
    return send(socket, 'ERROR', { message: 'There is no room in front of that object.' });
  }
  const copy = { ...source, id: crypto.randomUUID(), position };
  if (source.size) copy.size = [...source.size];
  room.objects.push(copy);
  settleObjects(room.objects);
  broadcast(room, 'OBJECT_ADDED', { object: copy });
}

function deleteObject(socket, data) {
  const room = getRoom(socket);
  if (!room || !socket.entered) return;
  if (frozenNotice(socket, room)) return;
  if (!isOwner(socket, room) && !room.space.guestsCanDelete) {
    return send(socket, 'ERROR', { message: 'The room creator has disabled deleting objects.' });
  }
  const i = room.objects.findIndex(item => item.id === data.id);
  if (i < 0) return;
  room.objects.splice(i, 1);
  broadcast(room, 'OBJECT_DELETED', { id: data.id });
  broadcastObjects(room, settleObjects(room.objects));
}

// MESSAGES
function validRoomCode(code) {
  return typeof code === 'string' && new RegExp(`^[A-Z]{${SERVER.codeLength}}$`).test(code);
}
function handleMessage(socket, data) {
  const active = getRoom(socket);
  if (active) active.lastActive = Date.now();
  switch (data.type) {
    case 'CREATE_ROOM': return createRoom(socket, data.name);
    case 'JOIN_ROOM':
      if (!validRoomCode(data.code)) return send(socket, 'ERROR', { message: 'Invalid room code.' });
      return joinRoom(socket, data.code, data.name);
    case 'LEAVE_ROOM': leaveRoom(socket); return send(socket, 'LEFT_ROOM');
    case 'SET_PLAYER_SETTINGS': return updateSettings(socket, data);
    case 'SET_SPACE_SETTINGS': return updateSpace(socket, data);
    case 'ENTER_ROOM': return enterRoom(socket);
    case 'UPDATE_AVATAR': return updateAvatar(socket, data);
    case 'PLAYER_MOVE': return movePlayer(socket, data);
    case 'PLAYER_TELEPORT': return teleportPlayer(socket, data);
    case 'PLAYER_POSE': return setPose(socket, data);
    case 'CHAT': return chatMessage(socket, data);
    case 'SET_VOICE': return setVoice(socket, data);
    case 'VOICE_SIGNAL': return relayVoiceSignal(socket, data);
    case 'UPLOAD_MODEL': return uploadModel(socket, data);
    case 'ADD_OBJECT': return addObject(socket, data);
    case 'UPDATE_OBJECT': return updateObject(socket, data);
    case 'DUPLICATE_OBJECT': return duplicateObject(socket, data);
    case 'DELETE_OBJECT': return deleteObject(socket, data);
    default: return send(socket, 'ERROR', { message: 'Unknown action.' });
  }
}

// IDLE ROOMS
function closeIdleRooms() {
  const limit = SERVER.roomIdleMinutes * 60_000;
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (now - room.lastActive < limit) continue;
    const players = [...room.players];
    rooms.delete(room.code);
    for (const player of players) {
      player.roomCode = null;
      player.entered = false;
      player.posing = false;
      player.voice = { on: false, muted: false };
      send(player, 'ERROR', { message: `Room closed after ${SERVER.roomIdleMinutes} minutes of inactivity.` });
      send(player, 'LEFT_ROOM');
    }
    room.players.clear();
    room.objects.length = 0;
    room.models.clear();
  }
}
setInterval(closeIdleRooms, SERVER.idleCheckSeconds * 1000);

// SERVER
const httpServer = http.createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/plain' });
  response.end('SP_CE server is running');
});
const wss = new WebSocketServer({ server: httpServer, maxPayload: SERVER.maxUploadBytes });
httpServer.listen(SERVER.port);
wss.on('connection', socket => {
  socket.playerId = crypto.randomUUID();
  socket.roomCode = null;
  socket.entered = false;
  socket.position = [0, 0, 0];
  socket.settings = defaultSettings();
  socket.voice = { on: false, muted: false };
  socket.on('message', raw => {
    let data;
    try { data = JSON.parse(raw.toString()); }
    catch { return send(socket, 'ERROR', { message: 'Invalid message.' }); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    if (raw.length > SERVER.maxMessageBytes && data.type !== 'UPLOAD_MODEL') return;
    handleMessage(socket, data);
  });
  socket.on('close', () => leaveRoom(socket));
  socket.on('error', error => console.error(error.message));
});
console.log(`SP_CE server running on port ${SERVER.port}`);
