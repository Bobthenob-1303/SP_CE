// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// Every number, colour and label used by the 3D room lives in this file.
// ==========================================

// ---------- World ----------
export const ROOM = {
  maxPlayers: 4,            // must match the server
  gridContrast: 0.12,       // how much lighter / darker the grid is than the floor
  lightIntensity: 2.2,
  keyLightIntensity: 2.5,
  keyLightPosition: [5, 10, 5],
};

// ---------- Object catalogue ----------
// The ADD OBJECT menu is a grid. Add a model later by appending { shape, label } here
// (and an icon in RoomUI.jsx's ICONS); empty slots stay visible until they are filled.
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

// ---------- Teleport (hold SHIFT, click the red tile) ----------
export const TELEPORT = {
  size: 2,                  // the red tile is size x size cells
  color: '#ff2a2a',
  cooldownColor: '#777777', // the tile turns grey while teleport is cooling down
  opacity: 0.45,
  thickness: 0.06,
  lift: 0.04,               // how far the tile floats above the floor
};

// ---------- Camera ----------
export const CAMERA = {
  followOffset: [7, 7, 10],
  lookHeight: 0.8,
  smoothing: 5,
  fov: 48,
};

// ---------- Player ----------
export const PLAYER = {
  baseScale: 0.65,
  nameTagHeight: 2.7,        // how high above the avatar's centre the username floats (x avatar size)
  rootHeight: 0.9,           // height of the model's centre above the floor
  turnSpeed: 12,             // how fast the avatar turns to face its direction
  maxFrameSeconds: 0.1,      // longest frame the movement code will simulate
  freeSendIntervalMs: 50,    // free movement: how often the position is sent
  remoteGlide: 14,           // free movement: how quickly the other avatar glides to its position
  remoteQueueLimit: 4,       // grid movement: hops queued for the other avatar
  remoteMaxHopDistance: 1.01 // a bigger jump than this is a teleport, not a hop
};

// ---------- Crossy Road hop ----------
// A step is: crouch (squash) -> hop (stretch, arc through the air) -> landing squash -> bounce back.
// "squash" is a spring value: + is squashed flat, - is stretched tall, 0 is normal.
export const HOP = {
  crouchSeconds: 0.07,                // wind-up before a hop that starts from standing still
  hopSeconds: { min: 0.14, max: 0.5 },// a hop lasts 1 / move speed, kept inside this range
  hopHeight: 0.5,                     // peak height of the arc, in world units
  chainWindow: 0.06,                  // hop again within this long after landing = no wind-up
  squash: {
    crouch: 0.1,                      // how flat the wind-up squashes
    air: -0.06,                       // how tall the hop stretches
    land: 0.13,                       // how flat the landing squashes
  },
  teleport: {
    heightScale: 2,                   // squash: the bounce after a teleport is this many times a normal hop
    seconds: 0.45,                    // and takes this long
  },
  fade: {
    invisibleAfter: 3,                // seconds of constant moving until the player is fully invisible
    reappearSeconds: 1,               // seconds to fully reappear once they stop
    moveLinger: 0.15,                 // a pause shorter than this still counts as "moving"
    teleportOut: 0.2,                 // seconds fading out before a teleport
    teleportIn: 0.8                   // seconds fading in after it (at least 0.75)
  },
  fly: {
    height: 0.9,                      // how high a flying player hovers
    rise: 10,                         // how quickly they rise / settle (bigger = faster)
    linger: 0.15,                     // seconds they keep hovering after the last step
    lean: 0.35,                       // forward lean (radians) while moving
    dropHeight: 14,                   // teleport: how high above the tile they arrive from
    fallSeconds: 0.32,                // teleport: time spent falling
    impactSquash: 0.5,                // teleport: how flat the superhero landing is
    holdSeconds: 0.3,                 // teleport: time spent crouched before standing up
  },
  shape: { height: 1, width: 0.5 },   // scaleY = 1 - squash * height, scaleXZ = 1 + squash * width
  spring: {
    stiffness: 380,                   // higher = snappier
    damping: 16,                      // lower = more wobble
    maxStep: 1 / 120,                 // physics step in seconds
  },
};

// ---------- Objects ----------
export const STACKING = {
  // Cubes and planes rest on cubes and planes; everything else rests on planes (or the floor).
  heights: { cube: 1, sphere: 1, pyramid: 1.2, hexagon: 0.6, plane: 0.1, model: 1 }, // must match the server
  pyramidRadius: 0.7,
  wallThickness: 0.1,       // must match the server
  epsilon: 0.02,            // footprints must overlap by more than this to stack
};
export const OBJECT = {
  colors: { // default colour of each shape (must match the server); custom models keep their own
    cube: '#ed8358', sphere: '#6a9ddd', pyramid: '#9f81ce', hexagon: '#6fbf8b', plane: '#d9c36a', wall: '#8fb7d6', model: '#bbbbbb',
  },
  hexagonRadius: 0.5,
  planeTiles: [2, 400],     // width / depth of a plane in whole tiles (must match the server)
  defaultPlaneTiles: [4, 4], // new planes start this size
  defaultWallTiles: [4, 3],  // new walls: [width, height] in tiles
  wallThickness: 0.1,
  colorStorageKey: 'sp_ce_shape_colors',
  highlight: '#f1c84c',     // colour of the object whose panel is open
  sphereSegments: 24,
  defaultScale: 1,
  minScale: 0.3,
  maxScale: 3,
  scaleStep: 0.1,
  snapSize: 1,              // grid cells are 1 unit wide
  ghostOpacity: 0.3,        // opacity of the placement hologram
  rotateStepDegrees: 15,    // Q / E key step
  wheelRotateSpeed: 0.004,  // radians per wheel pixel
  wheelMaxDelta: 120,
};

// ---------- Hover panel (rotate / scale) ----------
export const POPOVER = {
  gap: 16,                  // px between the object and its panel
  edge: 8,                  // px kept free at the sides of the screen
  top: 96,                  // keeps the panel below the room header
  bottom: 100,              // keeps the panel above the toolbar
};

// ---------- Collision ----------
export const COLLISION = {
  playerRadius: 0.42,       // footprint radius at avatar scale 1
  passes: 3,
};

// ---------- Controls ----------
export const DIRECTIONS = { // key -> [dx, dz] in grid cells
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

// ---------- Text ----------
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

// ---------- Custom models ----------
// .glb (binary glTF) is the format to use: one self-contained file with meshes, materials and textures.
export const MODELS = {
  accept: '.glb,model/gltf-binary',
  maxBytes: 3 * 1024 * 1024,
  maxPerRoom: 6,             // must match the server
  database: 'sp_ce_models',  // browser storage that remembers your uploaded models
  fitSize: 1,                // every model is scaled so its longest side is this many tiles
  nameLength: 40,
};

// ---------- Rendering ----------
export const RENDER = {
  startDpr: 1.25,   // render scale to begin with (1 = one pixel per CSS pixel)
  minDpr: 0.75,     // lowest the game will drop to when the frame rate is poor
  maxDpr: 1.5,      // and the highest it will climb to (retina screens would otherwise render 2x)
};

// ---------- Voice chat ----------
export const VOICE = {
  // [distance in tiles, volume]. Volume is blended between these points; past the last one nobody can be heard.
  curve: [[0, 1], [5, 1], [10, 0.95], [15, 0.8], [20, 0.7], [25, 0.5], [30, 0.3], [40, 0.1], [50, 0]],
  updateMs: 150,                      // how often volumes are recalculated
  talkThreshold: 0.03,                // microphone level (0-1) above which someone counts as talking
  talkFull: 0.2,                      // level at which the head squash is at its strongest
  headSquash: 0.14,                   // how much the head flattens when talking (0.14 = 14%)
  headWiden: 0.07,                   // and how much wider it gets
  maxBitrate: 24000,                  // voice bitrate in bits per second (low = light on CPU and network)
  headSpeed: 20,                      // how quickly the head follows the voice (bigger = snappier)
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};
