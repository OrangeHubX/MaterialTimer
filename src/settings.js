// Settings persisted in localStorage. The keys from v1.x (seed, theme, showPendulum,
// showPendulumIdle, psEnabled, psMinutes) are read as they were stored, so existing
// users keep their choices.

const hour12Default = (() => {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
  } catch {
    return false;
  }
})();

const DEFAULTS = {
  seed: '#4c8346',
  theme: 'system', // 'system' | 'light' | 'dark'
  fontStyle: 'round', // 'round' | 'sharp'
  progressStyle: 'fill', // 'fill' | 'wave' (desktop only; compact windows always use fill)
  clock24: !hour12Default,
  clockSeconds: false,
  clockDate: true,
  showPendulum: true,
  showPendulumIdle: false,
  psEnabled: false,
  psMinutes: 5,
  wakeLock: false,
  lastMode: null,
};

const BOOL = new Set(['clock24', 'clockSeconds', 'clockDate', 'showPendulum', 'showPendulumIdle', 'psEnabled', 'wakeLock']);
const listeners = new Set();

function read(key) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
  } catch {}
  if (raw === null) return DEFAULTS[key];
  if (BOOL.has(key)) return raw === 'true';
  if (key === 'psMinutes') return Math.max(1, parseInt(raw, 10) || DEFAULTS.psMinutes);
  return raw;
}

export const settings = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, read(k)]));

export function set(key, value) {
  if (settings[key] === value) return;
  settings[key] = value;
  try {
    localStorage.setItem(key, String(value));
  } catch {}
  listeners.forEach((fn) => fn(key, value));
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
