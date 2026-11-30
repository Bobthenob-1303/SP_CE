// VARIABLES

// WORLD
export const ROOM = {
  maxPlayers: 16,
  gridContrast: 0.12,
  lightIntensity: 2.2,
  keyLightIntensity: 2.5,
  keyLightPosition: [5, 10, 5],
};

// CATALOGUE
export const CATALOGUE = {
  columns: 15,
  rows: 3,
  items: [
    { shape: 'cube', label: 'CUBE' },
    { shape: 'sphere', label: 'SPHERE' },
    { shape: 'pyramid', label: 'PYRAMID' },
    { shape: 'hexagon', label: 'HEXAGON' },
    { shape: 'plane', label: 'PLANE' },
    { shape: 'wall', label: 'VERTICAL PLANE' },
  ],
};

// TELEPORT
export const TELEPORT = {
  size: 2,
  color: '#ff2a2a',
  cooldownColor: '#777777',
  opacity: 0.45,
  thickness: 0.06,
  lift: 0.04,
};

// CAMERA
export const CAMERA = {
  followOffset: [7, 7, 10],
  lookHeight: 0.8,
  smoothing: 5,
  fov: 48,
};

// PLAYER
export const PLAYER = {
  baseScale: 0.65,
  nameTagHeight: 2.7,
  rootHeight: 0.9,
  turnSpeed: 12,
  maxFrameSeconds: 0.1,
  freeSendIntervalMs: 50,
  remoteGlide: 14,
  remoteQueueLimit: 4,
  remoteMaxHopDistance: 1.01
};

// HOP
export const HOP = {
  crouchSeconds: 0.07,
  hopSeconds: { min: 0.14, max: 0.5 },
  hopHeight: 0.5,
  chainWindow: 0.06,
  squash: {
    crouch: 0.1,
    air: -0.06,
    land: 0.13,
  },
  teleport: {
    heightScale: 2,
    seconds: 0.45,
  },
  fade: {
    bounce: 0.8,
    minOpacity: 0.5,
    invisibleAfter: 0.4,
    reappearSeconds: 1,
    moveLinger: 0.15,
    teleportOut: 0.2,
    teleportIn: 0.8
  },
  fly: {
    height: 0.9,
    rise: 10,
    linger: 0.15,
    lean: 0.35,
    dropHeight: 14,
    fallSeconds: 0.32,
    impactSquash: 0.5,
    holdSeconds: 0.3,
  },
  slime: {
    meltSeconds: 0.6,
    formSeconds: 0.45,
    splatHold: 0.35,
    teleportForm: 1.3,
    splatSquash: 0.55,
    burst: 12,
    linger: 0.12,
    pop: 0.1,
    tagDrop: 0.4,
    motionEase: 10,
  },
  shape: { height: 1, width: 0.5 },
  spring: {
    stiffness: 380,
    damping: 16,
    maxStep: 1 / 120,
  },
};

// OBJECTS
export const STACKING = {
  heights: { cube: 1, sphere: 1, pyramid: 1.2, hexagon: 0.6, plane: 0.1, model: 1 },
  pyramidRadius: 0.7,
  wallThickness: 0.1,
  epsilon: 0.02,
};
export const OBJECT = {
  colors: {
    cube: '#ed8358', sphere: '#6a9ddd', pyramid: '#9f81ce', hexagon: '#6fbf8b', plane: '#d9c36a', wall: '#8fb7d6', model: '#bbbbbb',
  },
  hexagonRadius: 0.5,
  planeTiles: [2, 400],
  defaultPlaneTiles: [4, 4],
  defaultWallTiles: [4, 3],
  wallThickness: 0.1,
  colorStorageKey: 'sp_ce_shape_colors',
  highlight: '#f1c84c',
  highlightMix: 0.5,
  sphereSegments: 24,
  defaultScale: 1,
  minScale: 0.3,
  maxScale: 8,
  scaleStep: 0.1,
  snapSize: 1,
  ghostOpacity: 0.3,
  rotateStepDegrees: 15,
  wheelRotateSpeed: 0.004,
  wheelMaxDelta: 120,
};

// HOVER PANEL
export const POPOVER = {
  gap: 16,
  edge: 8,
  top: 96,
  bottom: 100,
};

// COLLISION
export const COLLISION = {
  playerRadius: 0.42,
  passes: 3,
};

// CONTROLS
export const DIRECTIONS = {
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

// TEXT
export const LABELS = {
  move: 'MOVE',
  addObject: 'ADD OBJECT',
  catalogueTitle: 'OBJECTS',
  emptySlot: 'EMPTY SLOT',
  uploadModel: 'UPLOAD A .GLB MODEL',
  catalogueHelp: 'HOVER A SHAPE TO CHANGE ITS COLOR · + ADDS YOUR OWN .GLB MODEL (SAVED ON THIS DEVICE)',
  placing: 'CLICK TO PLACE · SHIFT+CLICK KEEP PLACING · SCROLL / Q E ROTATE · ESC CANCEL',
  rotate: 'SCROLL / Q E TO ROTATE · DRAG TO MOVE · DOUBLE CLICK FOR OPTIONS',
  leave: 'LEAVE',
  delete: 'DELETE',
  shiftKey: 'SHIFT',
  teleportLabel: 'TELEPORT',
  duplicate: 'DUPLICATE',
};

// MODELS
export const MODELS = {
  accept: '.glb,model/gltf-binary',
  maxBytes: 3 * 1024 * 1024,
  maxPerRoom: 12,
  database: 'sp_ce_models',
  fitSize: 1,
  nameLength: 40,
};

// RENDERING
export const RENDER = {
  startDpr: 1.25,
  minDpr: 0.75,
  maxDpr: 1.5,
  pixelate: true,
  pixelSize: 3,
};

// VOICE
export const VOICE = {
  curve: [[0, 1], [5, 1], [10, 0.95], [15, 0.8], [20, 0.7], [25, 0.5], [30, 0.3], [40, 0.1], [50, 0]],
  updateMs: 150,
  talkThreshold: 0.03,
  talkFull: 0.2,
  headSquash: 0.14,
  headWiden: 0.07,
  maxBitrate: 24000,
  headSpeed: 20,
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:global.stun.twilio.com:3478'] },
    ...(import.meta.env.VITE_TURN_URL
      ? [{ urls: import.meta.env.VITE_TURN_URL.split(','), username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS }]
      : [{
        urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
        username: 'openrelayproject',
        credential: 'openrelayproject',
      }]),
  ],
  connectSeconds: 12,
  retryLimit: 6,
};

// AFTERIMAGE
export const TRAIL = {
  ghosts: [
    { tiles: 1, opacity: 0.3 },
    { tiles: 2, opacity: 0.15 },
    { tiles: 3, opacity: 0.075 },
  ],
  sample: 0.1,
  jump: 2.5,
  rise: 8,
  fall: 2.5,
};

// PEER VOLUME
export const PEER_VOLUME = { min: 0, max: 2, step: 0.05 };

// CHAT
export const BUBBLE = { lift: 34 };

export const CHAT = {
  maxChars: 200,
  visibleMs: 5000,
  logLimit: 200,
};
