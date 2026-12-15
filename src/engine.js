// Time keeping. Every running state is stored as timestamps and the display is
// derived from Date.now(), so a throttled background tab or a Picture-in-Picture
// window never drifts: a late tick only means a late repaint.

export const FOCUS_DEFAULT = 25 * 60;
export const BREAK_SHORT = 5 * 60;
export const BREAK_LONG = 15 * 60;
export const LONG_EVERY = 4;

export const state = {
  mode: 'clock', // 'clock' | 'pomodoro' | 'custom' | 'stopwatch'
  running: false,
  // pomodoro
  focusDur: FOCUS_DEFAULT,
  isBreak: false,
  sessions: 0,
  // pomodoro + custom: seconds left while paused; endAt (ms) while running
  remaining: FOCUS_DEFAULT,
  endAt: 0,
  customDur: 5 * 60,
  customName: 'Custom Timer',
  // stopwatch: elapsed ms while paused; startAt (ms) while running
  swElapsed: 0,
  swStartAt: 0,
};

export const isCountdown = () => state.mode === 'pomodoro' || state.mode === 'custom';

export function totalTime() {
  if (state.mode === 'custom') return state.customDur;
  if (!state.isBreak) return state.focusDur;
  return state.sessions % LONG_EVERY === 0 ? BREAK_LONG : BREAK_SHORT;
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
  const total = totalTime();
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
    state.remaining = state.focusDur;
  } else if (state.mode === 'custom') state.remaining = state.customDur;
  else if (state.mode === 'stopwatch') state.swElapsed = 0;
}

/** Moves a pomodoro to its next phase (focus → break → focus). */
export function advancePhase() {
  if (!state.isBreak) state.sessions++;
  state.isBreak = !state.isBreak;
  state.remaining = totalTime();
}

export function adjustFocus(delta) {
  if (state.running || state.mode !== 'pomodoro') return false;
  if (delta > 0) state.focusDur = Math.min(3600, Math.ceil((state.focusDur + 1) / 300) * 300);
  else state.focusDur = Math.max(60, Math.floor((state.focusDur - 1) / 300) * 300);
  if (!state.isBreak) state.remaining = state.focusDur;
  return true;
}

/** True when the state differs from a fresh start of its mode (switching would lose it). */
export function isDirty() {
  if (state.running) return true;
  if (state.mode === 'pomodoro') return state.remaining !== totalTime() || state.sessions > 0 || state.isBreak;
  if (state.mode === 'custom') return state.customDur > 0 && state.remaining !== state.customDur;
  if (state.mode === 'stopwatch') return state.swElapsed > 0;
  return false;
}

export function setMode(mode) {
  pause();
  state.mode = mode;
  if (mode === 'pomodoro') state.remaining = totalTime();
  else if (mode === 'custom') state.remaining = state.customDur;
  else if (mode === 'stopwatch') state.swElapsed = 0;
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
    return state.sessions % LONG_EVERY === 0 ? 'Long Break' : 'Short Break';
  }
  if (state.mode === 'custom') return state.customName;
  if (state.mode === 'stopwatch') return 'Stopwatch';
  return 'Clock';
}
