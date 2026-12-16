// Time history for Insights: how long Focus, Timer and Stopwatch ran, day by day,
// with a log of sessions. Kept in localStorage under one key, for a year.
//
// The page reports what is running through track(kind, …) on every render; when that
// changes (start, pause, a phase ends, a mode switch) the time since the last report
// is added. Long runs are checkpointed every minute, so closing the tab loses at most
// a minute. A countdown never counts past its end, even if the tab was throttled.
//
// days:  { 'YYYY-MM-DD': { focus, timer, stopwatch (seconds), sessions, intents: { name: seconds } } }
// log:   [{ id, kind, label, intent, start, end (ms), secs, parts: { day: secs }, n }],
//        newest last; a pause shorter than MERGE_GAP joins two runs into one session.
//        `parts` is each day's share (so an entry can be taken off again), `n` the Focus
//        sessions it completed. Entries from before v3.3 have neither: see partsOf().
// minSecs: a new entry shorter than this is not kept (Settings → Insights).
// goals: { all, focus, timer, stopwatch } daily goals in minutes (absent: the default, 0: none).

const KEY = 'mtHistory';
const KEEP_DAYS = 366;
const MAX_LOG = 1500;
const MERGE_GAP = 2 * 60 * 1000;
const CHECKPOINT = 60 * 1000;

export const KINDS = ['focus', 'timer', 'stopwatch'];

let data = load();
const listeners = new Set();

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d === 'object' && d.days) {
      const log = Array.isArray(d.log) ? d.log : [];
      let next = d.nextId || 1;
      for (const e of log) e.id ||= next++;
      return { days: d.days, log, goals: d.goals || {}, first: d.first || null, nextId: next };
    }
  } catch {}
  return { days: {}, log: [], goals: {}, first: null, nextId: 1 };
}

let minSecs = 0;
/** Runs shorter than this (seconds) don't make an entry (Settings → Insights). */
export function setMinSecs(s) {
  minSecs = Math.max(0, s || 0);
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {}
  listeners.forEach((fn) => fn());
}

/** Calls fn after every change. */
export function onChange(fn) {
  listeners.add(fn);
}

export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function day(key) {
  return (data.days[key] ||= { focus: 0, timer: 0, stopwatch: 0, sessions: 0, intents: {} });
}

function prune() {
  const cutoff = dayKey(Date.now() - KEEP_DAYS * 864e5);
  for (const k of Object.keys(data.days)) if (k < cutoff) delete data.days[k];
  const cutMs = Date.now() - KEEP_DAYS * 864e5;
  data.log = data.log.filter((e) => e.end >= cutMs).slice(-MAX_LOG);
}

/** Adds a run from `start` to `end` (ms), split at midnight so each day gets its share. */
function add(kind, label, intent, start, end) {
  if (!(end > start)) return;
  const last = data.log[data.log.length - 1];
  const merge = last && last.kind === kind && last.label === label && start - last.end <= MERGE_GAP;
  // A short run on its own is most likely a slip (a start and a quick stop): not kept.
  if (!merge && (end - start) / 1000 < minSecs) return;
  const parts = {};
  let t = start;
  while (t < end) {
    const next = new Date(t);
    next.setHours(24, 0, 0, 0);
    const until = Math.min(end, next.getTime());
    const secs = (until - t) / 1000;
    const k = dayKey(t);
    const d = day(k);
    d[kind] += secs;
    if (kind === 'focus' && intent) d.intents[intent] = (d.intents[intent] || 0) + secs;
    parts[k] = (parts[k] || 0) + secs;
    t = until;
  }
  data.first ||= dayKey(start);
  if (merge) {
    last.parts = partsOf(last);
    for (const [k, s] of Object.entries(parts)) last.parts[k] = (last.parts[k] || 0) + s;
    last.end = end;
    last.secs += (end - start) / 1000;
  } else data.log.push({ id: data.nextId++, kind, label, intent, start, end, secs: (end - start) / 1000, parts, n: 0 });
  prune();
  save();
}

// The run being tracked: { kind, label, intent, start, until }.
let open = null;

/**
 * Reports what runs now. kind: 'focus' | 'timer' | 'stopwatch' | null. `until` caps a
 * countdown's run at its end time. Cheap: call it on every render.
 */
export function track(kind, { label = '', intent = '', until = Infinity } = {}, now = Date.now()) {
  if (open && (open.kind !== kind || open.label !== label || open.intent !== intent)) {
    add(open.kind, open.label, open.intent, open.start, Math.min(now, open.until));
    open = null;
  }
  if (!kind) return;
  if (!open) open = { kind, label, intent, start: now, until };
  open.until = until;
  if (now - open.start >= CHECKPOINT) {
    const end = Math.min(now, open.until);
    add(open.kind, open.label, open.intent, open.start, end);
    open.start = end;
  }
}

/** Closes the open run (the page is being hidden or closed). */
export function flush(now = Date.now()) {
  if (!open) return;
  add(open.kind, open.label, open.intent, open.start, Math.min(now, open.until));
  open.start = Math.min(now, open.until);
}

/** Counts a finished session (a Focus phase or a timer that ran out). */
export function countSession(kind, t = Date.now()) {
  if (kind !== 'focus') return; // sessions are Focus phases; Timer and Stopwatch count time
  day(dayKey(t)).sessions += 1;
  const last = data.log[data.log.length - 1];
  if (last?.kind === 'focus' && t - last.end < CHECKPOINT) last.n = (last.n || 0) + 1;
  data.first ||= dayKey(t);
  save();
}

/** Seconds of a kind (or all) on a day, including the run still open. */
export function secondsOn(key, kind = 'all', now = Date.now()) {
  const d = data.days[key];
  let s = d ? (kind === 'all' ? d.focus + d.timer + d.stopwatch : d[kind] || 0) : 0;
  if (open && (kind === 'all' || kind === open.kind) && dayKey(now) === key) s += Math.max(0, (Math.min(now, open.until) - Math.max(open.start, new Date(now).setHours(0, 0, 0, 0))) / 1000);
  return s;
}

export const sessionsOn = (key) => data.days[key]?.sessions || 0;
export const intentsOn = (key) => data.days[key]?.intents || {};
export const log = () => data.log;
export const firstDay = () => data.first;
export const allDays = () => data.days;

/** Daily goals in minutes (the Android app's defaults); 0 turns a goal off. */
export const DEFAULT_GOALS = { all: 60, focus: 45, timer: 15, stopwatch: 15 };
export const goal = (kind) => (kind in data.goals ? data.goals[kind] : DEFAULT_GOALS[kind]) || 0;
export function setGoal(kind, minutes) {
  data.goals[kind] = Math.max(0, Math.round(minutes));
  save();
}

/** Each day's seconds of an entry; for an old entry, its span split at midnight. */
function partsOf(e) {
  if (e.parts) return e.parts;
  const parts = {};
  const span = e.end - e.start;
  let t = e.start;
  while (t < e.end) {
    const next = new Date(t);
    next.setHours(24, 0, 0, 0);
    const until = Math.min(e.end, next.getTime());
    parts[dayKey(t)] = span > 0 ? (e.secs * (until - t)) / span : e.secs;
    t = until;
  }
  if (!span) parts[dayKey(e.start)] = e.secs;
  return parts;
}

const intentOf = (e) => (e.intent !== undefined ? e.intent : e.kind === 'focus' ? e.label : '');

/** Adds (sign 1) or takes off (sign -1) an entry's time and sessions from its days. */
function apply(e, sign) {
  for (const [k, s] of Object.entries(partsOf(e))) {
    const d = day(k);
    d[e.kind] = Math.max(0, d[e.kind] + sign * s);
    const intent = intentOf(e);
    if (e.kind === 'focus' && intent) {
      const v = (d.intents[intent] || 0) + sign * s;
      if (v > 0.5) d.intents[intent] = v;
      else delete d.intents[intent];
    }
  }
  if (e.n) {
    const d = day(dayKey(e.end));
    d.sessions = Math.max(0, d.sessions + sign * e.n);
  }
}

/**
 * Deletes log entries (by id) and their time. Returns them, for restore(). A run that
 * is still open and adds to the newest of them starts over from now, so the deleted
 * time doesn't come back with its next checkpoint.
 */
export function remove(ids, now = Date.now()) {
  const set = new Set(ids);
  const newest = data.log[data.log.length - 1];
  const gone = [];
  data.log = data.log.filter((e) => {
    if (!set.has(e.id)) return true;
    apply(e, -1);
    gone.push(e);
    return false;
  });
  if (open && newest && set.has(newest.id) && open.kind === newest.kind && open.label === newest.label) open.start = Math.max(open.start, Math.min(now, open.until));
  if (gone.length) save();
  return gone;
}

/** Puts deleted entries back, time and all (Undo). */
export function restore(entries) {
  for (const e of entries) {
    apply(e, 1);
    data.log.push(e);
  }
  data.log.sort((a, b) => a.start - b.start);
  save();
}

/** The ids of entries shorter than `secs` (Settings → Insights → Remove short entries). */
export const shortIds = (secs) => data.log.filter((e) => e.secs < secs).map((e) => e.id);

export function clear() {
  open = open ? { ...open, start: Date.now() } : null;
  data = { days: {}, log: [], goals: data.goals, first: null, nextId: data.nextId }; // goals are settings, not history
  save();
}

/** Brings in v3.1's today line ({ date, sessions, minutes }) once. */
export function importToday(stats) {
  if (!stats || data.first || !stats.sessions) return;
  const d = day(stats.date);
  d.sessions = stats.sessions;
  d.focus = stats.minutes * 60;
  data.first = stats.date;
  save();
}
