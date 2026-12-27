// Character customisation: appearance choices that apply to the player model and are saved.
export const OPTIONS = {
  gender: ['male', 'female'],
  hairStyle: ['short', 'long', 'bun'],
  skin: ['#f1c7a5', '#c68c62', '#8d5a3b', '#5a3a28'],
  hair: ['#1a1410', '#4a2e1c', '#b8862f', '#6b6b6b', '#2a2a35'],
  jacket: ['#34523f', '#2f4f6f', '#7a2e2e', '#c9a227', '#444a52', '#e8e1d4', '#6a3f7a'],
  pants: ['#2c2f36', '#4a4236', '#1f2d3d', '#383838'],
  accessory: ['none', 'cap', 'sunglasses'],
};

export const DEFAULT_LOOK = {
  gender: 'male', hairStyle: 'short', skin: '#c08a62', hair: '#2a1b12',
  jacket: '#34523f', pants: '#2c2f36', accessory: 'none',
};

// Keeps only known values, so a corrupted or edited save can't break the model.
export function sanitizeLook(look) {
  const out = { ...DEFAULT_LOOK };
  if (!look || typeof look !== 'object') return out;
  for (const k of Object.keys(OPTIONS)) {
    if (OPTIONS[k].includes(look[k])) out[k] = look[k];
  }
  return out;
}

// Steps to the next (dir = 1) or previous (dir = -1) option, wrapping at the ends.
// A value that is not in the list (for example the default skin) starts from the first option.
export function cycle(look, key, dir = 1) {
  const list = OPTIONS[key];
  const i = list.indexOf(look[key]);
  const base = i < 0 ? 0 : i;
  const j = (base + dir + list.length) % list.length;
  return { ...look, [key]: list[j] };
}
