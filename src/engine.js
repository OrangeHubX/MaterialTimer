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
};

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
  if (state.mode === 'custom') return state.customDur > 0 && state.remaining !== state.customDur;
  if (state.mode === 'stopwatch') return state.swElapsed > 0;
  return false;
}

export function setMode(mode) {
  pause();
  state.mode = mode;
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
