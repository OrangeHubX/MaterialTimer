// Time keeping. Every running state is stored as timestamps and the display is
// derived from Date.now(), so a throttled background tab or a Picture-in-Picture
// window never drifts: a late tick only means a late repaint.

import { settings } from './settings.js';

// Pomodoro lengths come from settings (Settings → Focus), read when a phase starts.
const shortBreak = () => settings.shortMinutes * 60;
const longBreak = () => settings.longMinutes * 60;
export const cycleLength = () => settings.cycleSessions;

export const state = {
  mode: 'clock', // 'clock' | 'pomodoro' | 'custom' | 'stopwatch'
  running: false,
  // pomodoro
  focusDur: settings.focusMinutes * 60,
  isBreak: false,
  sessions: 0,
  phaseTotal: settings.focusMinutes * 60, // the full length of the current Focus phase
  // pomodoro + custom: seconds left while paused; endAt (ms) while running
  remaining: settings.focusMinutes * 60,
  endAt: 0,
  customDur: settings.customSeconds,
  customName: settings.customName || 'Custom Timer',
  // stopwatch: elapsed ms while paused; startAt (ms) while running
  swElapsed: 0,
  swStartAt: 0,
  laps: [], // stopwatch: the elapsed ms at each lap, oldest first
  // Several timers (Timer mode). Empty while there is one. The timer on the face lives
  // in the fields above (customName, customDur, remaining, endAt, running); its entry
  // here (activeId) is only brought up to date when another one takes the face.
  timers: [], // [{ id, name, dur, remaining, endAt, running }]
  activeId: 0,
};

export const MAX_TIMERS = 6;

export const isCountdown = () => state.mode === 'pomodoro' || state.mode === 'custom';

export function totalTime() {
  if (state.mode === 'custom') return state.customDur;
  if (!state.isBreak) return state.focusDur;
  return isLongBreak() ? longBreak() : shortBreak();
}

const isLongBreak = () => state.sessions > 0 && state.sessions % cycleLength() === 0;

/** 'focus' | 'short' | 'long' in Focus mode, null otherwise. */
export function phase() {
  if (state.mode !== 'pomodoro') return null;
  if (!state.isBreak) return 'focus';
  return isLongBreak() ? 'long' : 'short';
}

/** Seconds left on a countdown, rounded up so 00:00 shows only at the end. */
export function remainingSeconds(now = Date.now()) {
  if (!state.running) return state.remaining;
  return Math.max(0, Math.ceil((state.endAt - now) / 1000));
}

export function remainingMs(now = Date.now()) {
  if (!state.running) return state.remaining * 1000;
  return Math.max(0, state.endAt - now);
}

export function stopwatchMs(now = Date.now()) {
  return state.running ? now - state.swStartAt : state.swElapsed;
}

/** 0..1 of the current countdown that has passed. */
export function progress(now = Date.now()) {
  if (!isCountdown()) return 0;
  // The length the phase started with, so a settings change mid-phase does not jump the bar.
  const total = state.mode === 'pomodoro' ? state.phaseTotal : state.customDur;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - remainingMs(now) / (total * 1000)));
}

export function start(now = Date.now()) {
  if (state.running) return false;
  if (state.mode === 'clock') return false;
  if (state.mode === 'stopwatch') state.swStartAt = now - state.swElapsed;
  else {
    if (state.remaining <= 0) return false;
    state.endAt = now + state.remaining * 1000;
  }
  state.running = true;
  return true;
}

export function pause(now = Date.now()) {
  if (!state.running) return;
  if (state.mode === 'stopwatch') state.swElapsed = now - state.swStartAt;
  else state.remaining = remainingSeconds(now);
  state.running = false;
}

export function reset() {
  pause();
  if (state.mode === 'pomodoro') {
    state.isBreak = false;
    state.sessions = 0;
    setPhaseFull();
  } else if (state.mode === 'custom') state.remaining = state.customDur;
  else if (state.mode === 'stopwatch') {
    state.swElapsed = 0;
    state.laps = [];
  }
}

/** Marks a lap on a running stopwatch. Returns false when there is nothing to mark. */
export function lap(now = Date.now()) {
  if (state.mode !== 'stopwatch' || !state.running) return false;
  state.laps.push(stopwatchMs(now));
  return true;
}

/** Moves a pomodoro to its next phase (focus → break → focus). */
export function advancePhase() {
  if (!state.isBreak) state.sessions++;
  state.isBreak = !state.isBreak;
  setPhaseFull();
}

/** Steps the focus length by 5 minutes (5–90). Returns the new length in minutes, or 0. */
export function adjustFocus(delta) {
  if (state.running || state.mode !== 'pomodoro') return 0;
  if (delta > 0) state.focusDur = Math.min(5400, Math.ceil((state.focusDur + 1) / 300) * 300);
  else state.focusDur = Math.max(300, Math.floor((state.focusDur - 1) / 300) * 300);
  if (!state.isBreak) setPhaseFull();
  return state.focusDur / 60;
}

/** Applies new phase lengths from settings to a Focus phase that has not started yet. */
export function refreshDurations() {
  const untouched = state.mode === 'pomodoro' && !state.running && state.remaining === state.phaseTotal;
  state.focusDur = settings.focusMinutes * 60;
  if (untouched) setPhaseFull();
}

function setPhaseFull() {
  state.remaining = totalTime();
  state.phaseTotal = state.remaining;
}

/** True when the state differs from a fresh start of its mode (switching would lose it). */
export function isDirty() {
  if (state.running) return true;
  if (state.mode === 'pomodoro') return state.remaining !== state.phaseTotal || state.sessions > 0 || state.isBreak;
  if (state.mode === 'custom') return (state.customDur > 0 && state.remaining !== state.customDur) || otherTimers().some((t) => t.running || t.remaining !== t.dur);
  if (state.mode === 'stopwatch') return state.swElapsed > 0;
  return false;
}

export function setMode(mode) {
  pause();
  state.mode = mode;
  // Leaving or entering Timer: every timer stops and resets; the list stays.
  for (const t of state.timers) Object.assign(t, { running: false, remaining: t.dur, endAt: 0 });
  if (mode === 'pomodoro') setPhaseFull();
  else if (mode === 'custom') state.remaining = state.customDur;
  else if (mode === 'stopwatch') {
    state.swElapsed = 0;
    state.laps = [];
  }
}

const pad = (n) => String(n).padStart(2, '0');

export function fmt(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function modeLabel() {
  if (state.mode === 'pomodoro') {
    if (!state.isBreak) return 'Focus';
    return isLongBreak() ? 'Long Break' : 'Short Break';
  }
  if (state.mode === 'custom') return state.customName;
  if (state.mode === 'stopwatch') return 'Stopwatch';
  return 'Clock';
}

// ---------------------------------------------------------------------------
// Several timers. Each is timestamp-based like the one on the face.
// ---------------------------------------------------------------------------

/** The timers not on the face. */
export const otherTimers = () => state.timers.filter((t) => t.id !== state.activeId);

/** The face timer as an entry. */
function faceEntry() {
  const running = state.running && state.mode === 'custom';
  return { name: state.customName, dur: state.customDur, remaining: running ? remainingSeconds() : state.remaining, endAt: state.endAt, running };
}

/** Seconds left on a timer entry (the face's from the live state). */
export function timerLeft(t, now = Date.now()) {
  if (t.id === state.activeId) return remainingSeconds(now);
  return t.running ? Math.max(0, Math.ceil((t.endAt - now) / 1000)) : t.remaining;
}

/** A timer for display: { id, name, dur, left, running, active }. */
export function timerView(t, now = Date.now()) {
  const active = t.id === state.activeId;
  return {
    id: t.id,
    name: active ? state.customName : t.name,
    dur: active ? state.customDur : t.dur,
    left: timerLeft(t, now),
    running: active ? state.running : t.running,
    active,
  };
}

/**
 * Adds a timer of `dur` seconds, paused. With `show` it takes the face; otherwise it
 * waits on its card. Returns its id, or 0 at the limit.
 */
export function addTimer(name, dur, { show = true } = {}) {
  if (state.timers.length >= MAX_TIMERS) return false;
  if (!state.timers.length) {
    state.activeId = 1;
    state.timers.push({ id: 1, ...faceEntry() });
  }
  const id = Math.max(...state.timers.map((t) => t.id)) + 1;
  state.timers.push({ id, name, dur, remaining: dur, endAt: 0, running: false });
  if (show) activateTimer(id);
  return id;
}

/** Puts a timer on the face; the one there goes back to its card and keeps running. */
export function activateTimer(id) {
  if (id === state.activeId) return;
  const next = state.timers.find((t) => t.id === id);
  const cur = state.timers.find((t) => t.id === state.activeId);
  if (!next) return;
  if (cur) Object.assign(cur, faceEntry());
  state.activeId = id;
  state.customName = next.name;
  state.customDur = next.dur;
  state.remaining = next.running ? Math.max(0, Math.ceil((next.endAt - Date.now()) / 1000)) : next.remaining;
  state.endAt = next.endAt;
  state.running = next.running;
}

/** Removes a timer. Back to one timer, the list empties. */
export function removeTimer(id) {
  const i = state.timers.findIndex((t) => t.id === id);
  if (i < 0) return;
  if (id === state.activeId) activateTimer((state.timers[i + 1] || state.timers[i - 1]).id);
  state.timers.splice(i, 1);
  if (state.timers.length < 2) state.timers = [];
}

/** Starts or pauses a timer that is not on the face. A finished one starts again. */
export function toggleTimer(id, now = Date.now()) {
  const t = state.timers.find((x) => x.id === id);
  if (!t || id === state.activeId) return;
  if (t.running) {
    t.remaining = timerLeft(t, now);
    t.running = false;
  } else {
    if (t.remaining <= 0) t.remaining = t.dur;
    if (t.remaining <= 0) return;
    t.endAt = now + t.remaining * 1000;
    t.running = true;
  }
}

/** Marks a card timer done (its alarm moves it to the face first). */
export function timerDone(id) {
  const t = state.timers.find((x) => x.id === id);
  if (t) Object.assign(t, { running: false, remaining: 0 });
}

/** The list to keep in storage: every timer, the face's brought up to date. */
export function timersData() {
  if (!state.timers.length) return { activeId: 0, timers: [{ id: 0, ...faceEntry() }] };
  const cur = state.timers.find((t) => t.id === state.activeId);
  if (cur) Object.assign(cur, faceEntry());
  return { activeId: state.activeId, timers: state.timers.map((t) => ({ ...t })) };
}

/**
 * Restores the list. With `resume`, running timers carry on; one that ended meanwhile
 * comes back reset, and its name is returned in `ended`.
 */
export function loadTimers(data, { resume = false, now = Date.now() } = {}) {
  const ended = [];
  const list = Array.isArray(data?.timers) ? data.timers.slice(0, MAX_TIMERS) : [];
  const single = list.length < 2;
  for (const t of list) {
    t.dur = Math.max(0, Number(t.dur) || 0);
    t.remaining = Math.max(0, Math.min(t.dur, Number(t.remaining) || 0));
    if (!resume || !t.running) Object.assign(t, { running: false, remaining: resume ? t.remaining : t.dur, endAt: 0 });
    else if (t.endAt <= now) {
      ended.push({ name: t.name, at: t.endAt });
      Object.assign(t, { running: false, remaining: t.dur, endAt: 0 });
    }
  }
  const active = list.find((t) => t.id === data?.activeId) || list[0];
  if (active) {
    state.customName = active.name;
    state.customDur = active.dur;
    // The face's time is the timer's only in Timer mode: loading in Focus showed the
    // saved timer's time over the focus length.
    if (state.mode === 'custom') {
      state.remaining = active.running ? Math.max(0, Math.ceil((active.endAt - now) / 1000)) : active.remaining;
      state.endAt = active.endAt;
      state.running = active.running;
    }
  }
  state.timers = single ? [] : list;
  state.activeId = single ? 0 : active.id;
  return ended;
}
