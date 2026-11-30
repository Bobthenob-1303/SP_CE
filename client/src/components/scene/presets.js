// PRESETS
const files = import.meta.glob('../../assets/prefabs/models/*.glb', { query: '?url', import: 'default', eager: true });

export const PRESETS = Object.entries(files)
  .map(([path, url]) => {
    const name = path.split('/').pop().replace(/\.glb$/i, '');
    return { id: `preset-${name.replace(/[^a-zA-Z0-9-]/g, '-')}`, name, url };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const buffers = new Map();
export async function loadPresetBuffer(preset) {
  if (!buffers.has(preset.id)) buffers.set(preset.id, await (await fetch(preset.url)).arrayBuffer());
  return buffers.get(preset.id);
}
