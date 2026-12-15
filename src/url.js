// Bookmarkable state. The address bar always describes what is on screen, so a
// bookmark (or a shared link) opens the same mode and timer:
//   ?mode=clock | ?mode=focus&focus=50&short=10&long=20&sessions=4 | ?t=10m&name=Tea | ?mode=stopwatch
// A link never starts a timer by itself: browsers block sound until the user
// interacts, so a timer started on load could end in silence.

const MODE_IN = { clock: 'clock', focus: 'pomodoro', pomodoro: 'pomodoro', timer: 'custom', custom: 'custom', stopwatch: 'stopwatch' };
const MODE_OUT = { clock: 'clock', pomodoro: 'focus', custom: 'timer', stopwatch: 'stopwatch' };

/** '10m', '90s', '1h30m', '1:30' (m:ss), '1:02:03' (h:mm:ss), '25' (minutes) → seconds, or null. */
export function parseDuration(text) {
  if (text == null) return null;
  const s = String(text).trim().toLowerCase();
  if (!s) return null;
  let secs = null;
  if (/^\d+(\.\d+)?$/.test(s)) secs = parseFloat(s) * 60;
  else if (/^\d+(:\d{1,2}){1,2}$/.test(s)) {
    const p = s.split(':').map(Number);
    secs = p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2];
  } else {
    const m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?:in)?)?(?:(\d+)s)?$/.exec(s);
    if (m && (m[1] || m[2] || m[3])) secs = (parseFloat(m[1] || 0) * 3600) + (parseFloat(m[2] || 0) * 60) + parseInt(m[3] || 0, 10);
  }
  if (secs === null || !Number.isFinite(secs)) return null;
  secs = Math.round(secs);
  return secs > 0 && secs < 100 * 3600 ? secs : null;
}

/** 5400 → '1h30m', 90 → '1m30s', 600 → '10m'. */
export function formatDuration(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${s ? `${s}s` : ''}` || '0s';
}

/** Human label: 90 → '1 min 30 s', 600 → '10 min', 5400 → '1 h 30 min'. */
export function durationLabel(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') || '0 s';
}

const int = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};

/** Reads the query string: { mode, seconds, name, focus, short, long, sessions }, each possibly undefined. */
export function readUrl(search = location.search) {
  const q = new URLSearchParams(search);
  const out = {};
  const seconds = parseDuration(q.get('t'));
  if (seconds) {
    out.mode = 'custom';
    out.seconds = seconds;
  }
  const mode = MODE_IN[(q.get('mode') || '').toLowerCase()];
  if (mode && !out.mode) out.mode = mode;
  const name = q.get('name');
  if (name && name.trim()) out.name = name.trim().slice(0, 32);
  for (const k of ['focus', 'short', 'long', 'sessions']) {
    const n = int(q.get(k));
    if (n !== null) out[k] = n;
  }
  return out;
}

/** The query string for a state. Defaults are left out, so links stay short. */
export function queryFor({ mode, customDur, customName, focusMinutes, shortMinutes, longMinutes, cycleSessions }) {
  const q = new URLSearchParams();
  if (mode === 'custom' && customDur > 0) {
    q.set('t', formatDuration(customDur));
    if (customName && customName !== 'Custom Timer') q.set('name', customName);
  } else {
    q.set('mode', MODE_OUT[mode] || 'clock');
    if (mode === 'pomodoro') {
      if (focusMinutes !== 25) q.set('focus', focusMinutes);
      if (shortMinutes !== 5) q.set('short', shortMinutes);
      if (longMinutes !== 15) q.set('long', longMinutes);
      if (cycleSessions !== 4) q.set('sessions', cycleSessions);
    }
  }
  return `?${q.toString()}`;
}

let last = '';
/** Puts the state in the address bar without adding history entries. */
export function writeUrl(query) {
  if (query === last) return;
  last = query;
  try {
    history.replaceState(history.state, '', `${location.pathname}${query}${location.hash}`);
  } catch {}
}

/** The absolute link for the current state. */
export const linkFor = (query) => `${location.origin}${location.pathname}${query}`;
