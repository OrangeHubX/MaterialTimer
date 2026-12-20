// Settings persisted in localStorage, one key per setting, with types (BOOL, NUM with
// ranges, JSON_KEYS). A few keys were renamed in v3.1: RENAMED moves a stored value to
// its new key once, then forgets the old key.

const hour12Default = (() => {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
  } catch {
    return false;
  }
})();

const DEFAULTS = {
  seed: '#b5654a',
  theme: 'system', // 'system' | 'light' | 'dark'
  fontStyle: 'round', // 'round' | 'sharp'
  progressStyle: 'fill', // 'fill' | 'wave' (desktop only; compact windows always use fill)
  clock24: !hour12Default,
  clockSeconds: false,
  clockDate: true,
  clockFace: 'digital', // 'digital' | 'analog'
  analogNumbers: false,
  tickSound: false, // ticking in Clock mode
  tickVolume: 40, // 0..100
  miniClock: 'off', // 'off' | 'time' | 'datetime': a small clock in the other modes
  timeScale: 100, // digit size, percent
  swIndicatorOn: true, // the stopwatch indicator is shown
  swIndicator: 'pendulum', // 'pendulum' | 'wave' | 'dots' | 'ripple'
  swIndicatorIdle: false, // it stays when full screen hides the controls
  powerSave: false,
  powerSaveMinutes: 5,
  wakeLock: false,
  haptics: true, // vibration on taps and gestures
  notify: true, // a system notification when a timer ends while the app isn't in front
  lastMode: null,
  // Focus (Pomodoro)
  focusMinutes: 25,
  shortMinutes: 5,
  longMinutes: 15,
  cycleSessions: 4,
  autoStart: false,
  intention: '',
  // Timer
  customSeconds: 300,
  customName: 'Custom Timer',
  recentTimers: [], // [{ s: seconds, name }], newest first, at most 3
  // Alarm
  alarmSound: 'chime', // 'chime' | 'marimba' | 'beep' | 'classic'
  alarmVolume: 70, // 0..100
  alarmFade: true,
  // Night light
  nightLight: false,
  nightFrom: 21, // hour, local
  nightTo: 7,
  // Today's focus count: { date: 'YYYY-MM-DD', sessions, minutes }
  stats: null,
  minEntrySecs: 10, // Insights: a run shorter than this (seconds) makes no entry; 0 keeps all
  calmControls: true, // the face's controls fade while a mode runs and nothing is touched
};

const BOOL = new Set([
  'clock24',
  'clockSeconds',
  'clockDate',
  'swIndicatorOn',
  'swIndicatorIdle',
  'powerSave',
  'wakeLock',
  'autoStart',
  'alarmFade',
  'nightLight',
  'analogNumbers',
  'tickSound',
  'haptics',
  'notify',
  'calmControls',
]);

/** Keys with a fixed set of values (an imported value outside it is dropped). */
const ENUMS = {
  theme: ['system', 'light', 'dark'],
  fontStyle: ['round', 'sharp'],
  progressStyle: ['fill', 'wave'],
  clockFace: ['digital', 'analog'],
  miniClock: ['off', 'time', 'datetime'],
  swIndicator: ['pendulum', 'wave', 'dots', 'ripple'],
  alarmSound: ['chime', 'marimba', 'beep', 'classic'],
};

/** Numeric keys and their allowed range. */
const NUM = {
  powerSaveMinutes: [1, 30],
  focusMinutes: [5, 90],
  shortMinutes: [1, 30],
  longMinutes: [5, 60],
  cycleSessions: [2, 8],
  customSeconds: [0, 99 * 3600 + 59 * 60 + 59],
  alarmVolume: [0, 100],
  nightFrom: [0, 23],
  nightTo: [0, 23],
  tickVolume: [0, 100],
  timeScale: [70, 130],
  minEntrySecs: [0, 60],
};

const JSON_KEYS = new Set(['recentTimers', 'stats']);

/** Keys renamed in v3.1: old → new. */
const RENAMED = {
  showPendulum: 'swIndicatorOn',
  showPendulumIdle: 'swIndicatorIdle',
  psEnabled: 'powerSave',
  psMinutes: 'powerSaveMinutes',
};
try {
  for (const [from, to] of Object.entries(RENAMED)) {
    const v = localStorage.getItem(from);
    if (v !== null && localStorage.getItem(to) === null) localStorage.setItem(to, v);
    localStorage.removeItem(from);
  }
} catch {}

export const clampSetting = (key, v) => (NUM[key] ? Math.min(NUM[key][1], Math.max(NUM[key][0], Math.round(v))) : v);

function read(key) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
  } catch {}
  if (raw === null) return DEFAULTS[key];
  if (BOOL.has(key)) return raw === 'true';
  if (NUM[key]) {
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? clampSetting(key, n) : DEFAULTS[key];
  }
  if (JSON_KEYS.has(key)) {
    try {
      return JSON.parse(raw) ?? DEFAULTS[key];
    } catch {
      return DEFAULTS[key];
    }
  }
  return raw;
}

export const settings = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, read(k)]));

export function set(key, value) {
  value = clampSetting(key, value);
  if (!JSON_KEYS.has(key) && settings[key] === value) return;
  settings[key] = value;
  try {
    localStorage.setItem(key, JSON_KEYS.has(key) ? JSON.stringify(value) : String(value));
  } catch {}
  listeners.forEach((fn) => fn(key, value));
}

// ---- export and import (backup.js)

/** Keys that belong to this device, not to the user: left out of a backup. */
const LOCAL_KEYS = new Set(['lastMode', 'stats']);

/** The settings worth carrying to another device. */
export function exportSettings() {
  return Object.fromEntries(Object.keys(DEFAULTS).filter((k) => !LOCAL_KEYS.has(k)).map((k) => [k, settings[k]]));
}

/** `v` as a value of `key` (typed, in range, one of its values), or undefined when it isn't one. */
function validSetting(key, v) {
  if (!(key in DEFAULTS) || LOCAL_KEYS.has(key)) return undefined;
  if (BOOL.has(key)) return typeof v === 'boolean' ? v : undefined;
  if (NUM[key]) return Number.isFinite(v) ? clampSetting(key, v) : undefined;
  if (key === 'recentTimers') return Array.isArray(v) ? v.filter((t) => t && Number.isFinite(t.s) && t.s > 0).slice(0, 3).map((t) => ({ s: Math.round(t.s), name: typeof t.name === 'string' ? t.name : '' })) : undefined;
  if (typeof v !== 'string') return undefined;
  if (ENUMS[key] && !ENUMS[key].includes(v)) return undefined;
  return v;
}

/**
 * Writes imported settings straight to storage, without telling the page (it reloads
 * after an import). Values that don't fit are dropped; keys not in the file keep their
 * current value. Returns how many were written.
 */
export function storeSettings(obj) {
  let n = 0;
  for (const [key, raw] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
    const v = validSetting(key, raw);
    if (v === undefined) continue;
    try {
      localStorage.setItem(key, JSON_KEYS.has(key) ? JSON.stringify(v) : String(v));
      n++;
    } catch {}
  }
  return n;
}

const listeners = new Set();

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
