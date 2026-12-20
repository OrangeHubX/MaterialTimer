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
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const pos = (x) => (Number.isFinite(x) && x > 0 ? x : 0);

let data = load();
const listeners = new Set();

function load() {
  try {
    const d = normalize(JSON.parse(localStorage.getItem(KEY)));
    if (d) return d;
  } catch {}
  return { days: {}, log: [], goals: {}, first: null, nextId: 1 };
}

/**
 * A store read from outside (localStorage, an imported file): only what has the
 * right shape is kept, and every entry gets an id. null when it isn't a store at all.
 */
function normalize(d) {
  if (!d || typeof d !== 'object' || !d.days || typeof d.days !== 'object') return null;
  const days = {};
  for (const [k, v] of Object.entries(d.days)) {
    if (!DAY_KEY.test(k) || !v || typeof v !== 'object') continue;
    const intents = {};
    for (const [name, s] of Object.entries(v.intents || {})) if (name && pos(s)) intents[name] = s;
    days[k] = { focus: pos(v.focus), timer: pos(v.timer), stopwatch: pos(v.stopwatch), sessions: Math.round(pos(v.sessions)), intents };
  }
  let next = Math.max(1, Math.round(pos(d.nextId)));
  const log = [];
  for (const e of Array.isArray(d.log) ? d.log : []) {
    if (!e || !KINDS.includes(e.kind) || !Number.isFinite(e.start) || !(e.end >= e.start) || !(e.secs >= 0)) continue;
    const entry = { id: Number.isInteger(e.id) && e.id > 0 ? e.id : 0, kind: e.kind, label: typeof e.label === 'string' ? e.label : '', start: e.start, end: e.end, secs: e.secs, n: Math.round(pos(e.n)) };
    if (typeof e.intent === 'string') entry.intent = e.intent;
    if (e.parts && typeof e.parts === 'object') {
      entry.parts = {};
      for (const [k, s] of Object.entries(e.parts)) if (DAY_KEY.test(k) && pos(s)) entry.parts[k] = s;
    }
    log.push(entry);
  }
  for (const e of log) next = Math.max(next, e.id + 1);
  for (const e of log) e.id ||= next++;
  log.sort((a, b) => a.start - b.start);
  const goals = {};
  for (const k of ['all', ...KINDS]) if (Number.isFinite(d.goals?.[k]) && d.goals[k] >= 0) goals[k] = Math.round(d.goals[k]);
  const first = typeof d.first === 'string' && DAY_KEY.test(d.first) ? d.first : null;
  return { days, log, goals, first, nextId: next };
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
  // The run still adds to an entry renamed meanwhile: it goes on under the new name.
  if (alias && last?.id === alias.id && kind === alias.kind && label === alias.label && intent === alias.intent) {
    label = last.label;
    intent = intentOf(last);
  } else alias = null;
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
// An entry renamed while the open run still adds to it: { id, kind, label, intent }
// (the run's own name), so the run keeps adding to it.
let alias = null;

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

/**
 * Renames an entry. A Focus entry's name is its intention, so its time moves to the
 * new one in each day's intentions. Returns the old { label, intent } (for Undo), or
 * null if nothing changed.
 */
export function rename(id, label, intent = undefined) {
  const e = data.log.find((x) => x.id === id);
  label = (label || '').trim();
  if (!e) return null;
  if (intent === undefined) intent = e.kind === 'focus' ? label : e.intent;
  if (label === e.label && intent === e.intent) return null;
  const before = { label: e.label, intent: e.intent };
  const newest = data.log[data.log.length - 1];
  if (open && newest === e && open.kind === e.kind && alias?.id !== id && open.label === e.label) alias = { id, kind: open.kind, label: open.label, intent: open.intent };
  apply(e, -1);
  e.label = label;
  if (intent === undefined) delete e.intent;
  else e.intent = intent;
  apply(e, 1);
  save();
  return before;
}

/** The ids of entries shorter than `secs` (Settings → Insights → Remove short entries). */
export const shortIds = (secs) => data.log.filter((e) => e.secs < secs).map((e) => e.id);

export function clear() {
  open = open ? { ...open, start: Date.now() } : null;
  data = { days: {}, log: [], goals: data.goals, first: null, nextId: data.nextId }; // goals are settings, not history
  save();
}

// ---- export and import (Settings → General → Your data)

/** The whole store, for a backup file: the run still open is written in first. */
export function exportData(now = Date.now()) {
  flush(now);
  return JSON.parse(JSON.stringify(data));
}

/** How much an imported store holds, for the import dialog; null when it isn't one. */
export function describe(d) {
  const n = normalize(d);
  return n && { sessions: n.log.length, first: n.first || Object.keys(n.days).sort()[0] || null };
}

/** Puts `d` in place of everything recorded (an import's Replace, or its Undo). */
export function replaceAll(d) {
  const n = normalize(d);
  if (!n) return false;
  open = null;
  data = n;
  prune();
  save();
  return true;
}

/**
 * Adds an imported store to this one. An entry with the same kind and start second as
 * one here is the same session, and is skipped. A day only the file has comes over
 * whole (it may hold time from before its log, which is capped); the entries added
 * put their time on the days both have. Goals come from the file.
 * Returns the number of sessions added, or -1 when `d` isn't a store.
 */
export function merge(d) {
  const o = normalize(d);
  if (!o) return -1;
  const copied = new Set();
  for (const [k, v] of Object.entries(o.days)) {
    if (data.days[k]) continue;
    data.days[k] = { ...v, intents: { ...v.intents } };
    copied.add(k);
  }
  const keyOf = (e) => `${e.kind}|${Math.round(e.start / 1000)}`;
  const have = new Set(data.log.map(keyOf));
  let added = 0;
  for (const e of o.log) {
    if (have.has(keyOf(e))) continue;
    const entry = { ...e, parts: { ...partsOf(e) }, id: data.nextId++ };
    const fresh = Object.fromEntries(Object.entries(entry.parts).filter(([k]) => !copied.has(k)));
    apply({ ...entry, parts: fresh, n: copied.has(dayKey(entry.end)) ? 0 : entry.n }, 1);
    data.log.push(entry);
    added++;
  }
  data.log.sort((a, b) => a.start - b.start);
  data.goals = o.goals;
  if (o.first && (!data.first || o.first < data.first)) data.first = o.first;
  prune();
  save();
  return added;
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
