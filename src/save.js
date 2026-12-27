// Local save and settings (localStorage). No account, no server.
const SAVE_KEY = 'wrongdimension.save.v1';
const SETTINGS_KEY = 'wrongdimension.settings.v1';
const WORLD_VERSION = 1; // bump when terrain or placement changes, so old saves are ignored

const isCoarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function readSettings() {
  const defaults = { quality: isCoarse() ? 'low' : 'medium', sensitivity: 1, muted: false };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

export function writeSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
}

export function readSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    return s && s.world === WORLD_VERSION ? s : null;
  } catch {
    return null;
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, world: WORLD_VERSION, savedAt: Date.now() }));
  } catch { /* storage unavailable */ }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
