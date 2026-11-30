// PARTS

export const MOVE_EFFECTS = [
  { id: 'squash', label: 'SQUASH' },
  { id: 'fade', label: 'FADE' },
  { id: 'fly', label: 'FLY' },
  { id: 'slime', label: 'SLIME' },
];

export const PART_ORDER = ['head', 'torso', 'arms', 'legs', 'hat'];

const ROUND_LIMB = [
  { id: 'cylinder', label: 'CYLINDER' },
  { id: 'box', label: 'RECTANGLE' },
  { id: 'rounded', label: 'CURVED EDGE RECTANGLE' },
  { id: 'bevel', label: 'BEVELED RECTANGLE' },
  { id: 'prism', label: 'TRIANGULAR' },
  { id: 'hexagon', label: 'HEXAGONAL' },
];

export const AVATAR_PARTS = {
  head: {
    label: 'HEAD',
    color: '#255255',
    options: [
      { id: 'box', label: 'SQUARE' },
      { id: 'sphere', label: 'CIRCLE' },
      { id: 'rounded', label: 'CURVED EDGE SQUARE' },
      { id: 'bevel', label: 'BEVELED' },
      { id: 'triangle', label: 'TRIANGLE' },
      { id: 'hexagon', label: 'HEXAGON' },
    ],
  },
  torso: {
    label: 'BODY',
    color: '#ff0000',
    options: [
      { id: 'diamond', label: 'DIAMOND' },
      { id: 'box', label: 'RECTANGLE' },
      { id: 'cylinder', label: 'CYLINDER' },
      { id: 'rounded', label: 'CURVED EDGE RECTANGLE' },
      { id: 'bevel', label: 'BEVELED RECTANGLE' },
      { id: 'triangle', label: 'TRIANGLE' },
      { id: 'hexagon', label: 'HEXAGON' },
    ],
  },
  arms: { label: 'ARMS', color: '#d9d9d9', options: ROUND_LIMB },
  legs: { label: 'LEGS', color: '#d9d9d9', options: ROUND_LIMB },
  hat: {
    label: 'HAT',
    color: '#d9d9d9',
    options: [
      { id: 'pyramid', label: 'PYRAMID' },
      { id: 'cone', label: 'CONE' },
      { id: 'dome', label: 'DOME' },
      { id: 'box', label: 'BLOCK' },
      { id: 'cylinder', label: 'TOP HAT' },
      { id: 'triangle', label: 'TRIANGLE' },
      { id: 'none', label: 'NO HAT' },
    ],
  },
};

export const DEFAULT_APPEARANCE = Object.fromEntries(PART_ORDER.map(part => [
  part, { shape: AVATAR_PARTS[part].options[0].id, color: AVATAR_PARTS[part].color },
]));

const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function normalizeAppearance(value) {
  const result = {};
  for (const part of PART_ORDER) {
    const given = value?.[part];
    const fallback = DEFAULT_APPEARANCE[part];
    const shapeOk = AVATAR_PARTS[part].options.some(option => option.id === given?.shape);
    result[part] = {
      shape: shapeOk ? given.shape : fallback.shape,
      color: isColor(given?.color) ? given.color.toLowerCase() : fallback.color,
    };
  }
  return result;
}

export function cycleShape(part, current, step) {
  const options = AVATAR_PARTS[part].options;
  const index = options.findIndex(option => option.id === current);
  return options[(index + step + options.length) % options.length].id;
}
