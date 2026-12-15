// Settings persisted in localStorage. The keys from v1.x (seed, theme, showPendulum,
// showPendulumIdle, psEnabled, psMinutes) are read as they were stored, so existing
// users keep their choices. Seeds from before the warm palette move to the nearest
// warm preset.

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
  showPendulum: true, // shows the stopwatch indicator (the v1.x key)
  swIndicator: 'pendulum', // 'pendulum' | 'wave' | 'dots' | 'ripple' ('breath' from v2.3 reads as 'ripple')
  showPendulumIdle: false,
  psEnabled: false,
  psMinutes: 5,
  wakeLock: false,
  haptics: true, // vibration on taps and gestures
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
};

const BOOL = new Set([
  'clock24',
  'clockSeconds',
  'clockDate',
  'showPendulum',
  'showPendulumIdle',
  'psEnabled',
  'wakeLock',
  'autoStart',
  'alarmFade',
  'nightLight',
  'analogNumbers',
  'tickSound',
  'haptics',
]);

/** Numeric keys and their allowed range. */
const NUM = {
  psMinutes: [1, 30],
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
};

const JSON_KEYS = new Set(['recentTimers', 'stats']);

/** Seeds of v1.x/v2.0 → the nearest warm preset. */
const SEED_MIGRATION = {
  '#4c8346': '#6f8f5c',
  '#1a6ca8': '#3d8590',
  '#006b5f': '#3d8590',
  '#b5264c': '#b05c76',
  '#6750a4': '#7d6bb0',
  '#b25e02': '#b8862b',
};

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
  if (key === 'seed') return SEED_MIGRATION[raw.toLowerCase()] || raw;
  // v2.3's Breathe indicator became Ripple in v3.0.
  if (key === 'swIndicator' && raw === 'breath') return 'ripple';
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

const listeners = new Set();

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
