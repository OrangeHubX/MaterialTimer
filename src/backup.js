// Export and import of the user's data (Settings → General → Your data), so they can
// carry on on another device: settings, Insights history and the timer list, in one
// JSON file. An import either merges the history with what is here or replaces it;
// settings and timers come from the file either way. The page reloads after an import
// (everything starts from the stored state), and the state from before is kept in
// sessionStorage for one Undo.
import * as hist from './history.js';
import { exportSettings, storeSettings } from './settings.js';
import { MAX_TIMERS } from './engine.js';

const APP = 'material-timer';
const FORMAT = 1;
const TIMERS_KEY = 'mtTimers';
const UNDO_KEY = 'mtImportUndo';
const DONE_KEY = 'mtImported';

function readTimers() {
  try {
    return JSON.parse(localStorage.getItem(TIMERS_KEY));
  } catch {
    return null;
  }
}

/**
 * The timer list from a file: at most MAX_TIMERS, each with a name and a length, all
 * reset (a running timer's end time means nothing on another device or day).
 */
function cleanTimers(t) {
  const used = new Set();
  const list = (Array.isArray(t?.timers) ? t.timers : [])
    .filter((x) => x && Number.isFinite(x.dur) && x.dur > 0)
    .slice(0, MAX_TIMERS)
    .map((x, i) => {
      let id = Number.isInteger(x.id) && x.id >= 0 && !used.has(x.id) ? x.id : i + 1000;
      while (used.has(id)) id++;
      used.add(id);
      const dur = Math.round(x.dur);
      return { id, name: typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 40) : `Timer ${i + 1}`, dur, remaining: dur, endAt: 0, running: false };
    });
  if (!list.length) return null;
  return { activeId: list.some((x) => x.id === t.activeId) ? t.activeId : list[0].id, timers: list };
}

/** Everything worth carrying over, as one object. */
export function backup(version) {
  return { app: APP, format: FORMAT, version, exportedAt: new Date().toISOString(), settings: exportSettings(), history: hist.exportData(), timers: readTimers() };
}

/** Saves the backup as material-timer-YYYY-MM-DD.json. */
export function download(data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const d = new Date();
  const a = document.createElement('a');
  a.href = url;
  a.download = `material-timer-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Reads a file's text as a backup. Returns { data, summary } or null when it isn't
 * one of ours (or is from a newer version of the format).
 */
export function parse(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || data.app !== APP || !(data.format >= 1 && data.format <= FORMAT)) return null;
  const h = data.history ? hist.describe(data.history) : null;
  const timers = cleanTimers(data.timers);
  return {
    data,
    summary: {
      sessions: h?.sessions || 0,
      first: h?.first || null,
      timers: timers?.timers.length || 0,
      settings: data.settings && typeof data.settings === 'object' ? Object.keys(data.settings).length : 0,
      exportedAt: Date.parse(data.exportedAt) || null,
    },
  };
}

/**
 * Brings a backup in: mode 'merge' adds its history to this device's, 'replace' puts it
 * in place. Settings and timers come from the file. Keeps what was here for undo()
 * and notes the import for the snackbar after the reload. The caller reloads.
 */
export function restore(data, mode, version) {
  try {
    sessionStorage.setItem(UNDO_KEY, JSON.stringify(backup(version)));
  } catch {}
  let added = 0;
  if (mode === 'merge') added = Math.max(0, hist.merge(data.history || {}));
  else hist.replaceAll(data.history || { days: {} }) || hist.replaceAll({ days: {} });
  storeSettings(data.settings);
  const timers = cleanTimers(data.timers);
  try {
    if (timers) localStorage.setItem(TIMERS_KEY, JSON.stringify(timers));
    else if (mode === 'replace') localStorage.removeItem(TIMERS_KEY);
    sessionStorage.setItem(DONE_KEY, JSON.stringify({ mode, added, sessions: hist.log().length }));
  } catch {}
}

/** What the import before the last reload did, once (for its snackbar); null otherwise. */
export function takeImportNote() {
  try {
    const note = JSON.parse(sessionStorage.getItem(DONE_KEY));
    sessionStorage.removeItem(DONE_KEY);
    return note;
  } catch {
    return null;
  }
}

/** Puts back what was here before the last import. The caller reloads. */
export function undo() {
  let before = null;
  try {
    before = JSON.parse(sessionStorage.getItem(UNDO_KEY));
    sessionStorage.removeItem(UNDO_KEY);
  } catch {}
  if (!before) return false;
  hist.replaceAll(before.history || { days: {} });
  storeSettings(before.settings);
  try {
    if (before.timers) localStorage.setItem(TIMERS_KEY, JSON.stringify(before.timers));
    else localStorage.removeItem(TIMERS_KEY);
  } catch {}
  return true;
}
