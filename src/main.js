// Material Timer: a Material 3 Expressive desk clock, Pomodoro timer, countdown and
// stopwatch. UI built with the `material` factories (md3.io): light DOM, so the face
// can move into a Document Picture-in-Picture window with its styles and listeners.

import 'material/styles/base';
import 'material/styles/typography';
import 'material/styles/button';
import 'material/styles/icon-button';
import 'material/styles/button-group';
import 'material/styles/navigation-rail';
import 'material/styles/navigation-bar';
import 'material/styles/dialog';
import 'material/styles/bottom-sheet';
import 'material/styles/side-sheet';
import 'material/styles/switch';
import 'material/styles/slider';
import 'material/styles/progress';
import 'material/styles/loading-indicator';
import 'material/styles/chips';
import 'material/styles/text-field';
import 'material/styles/snackbar';
import './styles/app.css';

import {
  createAssistChip,
  createBottomSheet,
  createButton,
  createButtonGroup,
  createDialog,
  createIconButton,
  createLoadingIndicator,
  createNavigationBar,
  createNavigationRail,
  createProgress,
  createSideSheet,
  createSlider,
  createSnackbar,
  createSuggestionChip,
  createSwitch,
  createTextField,
} from 'material';

import { icon, installSprite } from './icons.js';
import { settings, set, onChange } from './settings.js';
import { applyTheme, PRESET_SEEDS, presetName, syncNight, isNight } from './theme.js';
import * as engine from './engine.js';
import { createPendulum, pendulumMarkup } from './pendulum.js';
import { createIndicators, INDICATORS } from './indicators.js';
import { swipeToClose } from './sheet-swipe.js';
import { haptic, alarmBuzz, hapticsAvailable } from './haptics.js';
import { createPiP } from './pip.js';
import * as sound from './sound.js';
import { readUrl, queryFor, writeUrl, linkFor, durationLabel } from './url.js';
import { drawFavicon, clearFavicon } from './favicon.js';
import { createAnalog } from './analog.js';

const APP_VERSION = __APP_VERSION__;
const { state } = engine;
const $ = (id) => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
// Phones and tablets: no picture-in-picture there (the OS has its own app switching).
const touchOnly = matchMedia('(hover: none) and (pointer: coarse)');
const pipAllowed = () => !!pip.supported && !touchOnly.matches;

// The last kind of input, so a click can open the right time entry: the keypad
// sheet for touch, typing in place for a mouse, pen or keyboard.
let lastInput = 'mouse';
document.addEventListener('pointerdown', (e) => (lastInput = e.pointerType || 'mouse'), true);
document.addEventListener('keydown', () => (lastInput = 'keyboard'), true);

// Window size classes (M3): compact < 600dp. Compact windows always use the fill.
const compactQuery = matchMedia('(max-width: 599.98px)');
const isCompact = () => compactQuery.matches;
const shortQuery = matchMedia('(max-height: 820px)');
const tinyQuery = matchMedia('(max-height: 440px)');
const playSize = () => (tinyQuery.matches ? 'm' : isCompact() || shortQuery.matches ? 'l' : 'xl');

const MODES = [
  { id: 'clock', label: 'Clock', icon: 'schedule' },
  { id: 'pomodoro', label: 'Focus', icon: 'timer' },
  { id: 'custom', label: 'Timer', icon: 'hourglass_top' },
  { id: 'stopwatch', label: 'Stopwatch', icon: 'avg_pace' },
];

const els = {
  app: $('app'),
  rail: $('rail'),
  bottomNav: $('bottom-nav'),
  topActions: $('top-actions'),
  stage: $('stage'),
  face: $('face'),
  fill: $('progress-fill'),
  chipSlot: $('mode-chip-slot'),
  sessions: $('sessions'),
  today: $('today'),
  analogSlot: $('analog-slot'),
  presets: $('presets'),
  pendulum: $('sw-pendulum'),
  swInd: $('sw-ind'),
  time: $('time'),
  tWrap: document.querySelector('#time .t-wrap'),
  miniClock: $('mini-clock'),
  subline: $('subline'),
  waveSlot: $('wave-slot'),
  durRow: $('dur-row'),
  durLabel: $('dur-label'),
  controls: $('controls'),
  placeholder: $('pip-placeholder'),
  alarmAudio: $('alarm-audio'),
};

installSprite(document, settings.fontStyle);
applyTheme();

// ---------------------------------------------------------------------------
// Mode chip, pendulum, progress
// ---------------------------------------------------------------------------

const modeChip = createAssistChip({
  label: 'Focus',
  leadingIcon: `<span class="mode-dot" aria-hidden="true"></span><span class="mode-cup" aria-hidden="true">${icon('coffee')}</span>`,
  class: 'mode-chip',
});
modeChip.element.addEventListener('click', () => {
  if (state.mode === 'custom' && !state.running) openRename();
  else if (state.mode === 'pomodoro' && !state.isBreak) openIntention();
});

// Copy a link to this exact timer (also what Ctrl/Cmd+D bookmarks: the URL is kept current).
const linkBtn = createIconButton({ icon: icon('link'), ariaLabel: 'Copy link to this timer', variant: 'standard', size: 'xs' });
linkBtn.element.title = 'Copy link (C)';
linkBtn.element.classList.add('link-btn');
linkBtn.on('click', () => copyLink());
els.chipSlot.append(modeChip.element, linkBtn.element);

// Analog clock face (Settings → Clock → Face).
const analog = createAnalog({ onGrab: () => haptic('tick'), onStep: () => haptic('tick'), onLand: () => haptic('tick') });
els.analogSlot.append(analog.element);

// Session dots: one per focus session in a cycle (Settings → Focus).
function buildSessionDots() {
  els.sessions.replaceChildren(
    ...Array.from({ length: settings.cycleSessions }, () => {
      const d = document.createElement('span');
      d.className = 'sdot';
      return d;
    }),
  );
}
buildSessionDots();

// Quick timers: presets, the last three custom timers, and the keypad.
const PRESET_SECONDS = [60, 180, 300, 600, 900, 1800];

function presetChip(label, ariaLabel, onClick, leadingIcon) {
  const c = createSuggestionChip({ label, ariaLabel, leadingIcon, class: 'preset-chip' });
  c.on('click', () => {
    haptic('tap');
    onClick();
  });
  return c.element;
}

function buildPresets() {
  const recents = (settings.recentTimers || []).filter((r) => r && r.s > 0);
  els.presets.replaceChildren(
    ...PRESET_SECONDS.map((sec) => presetChip(`${sec / 60} min`, `Start a ${sec / 60} minute timer`, () => quickStart(sec, 'Custom Timer'))),
    ...recents.map((r) => {
      const named = r.name && r.name !== 'Custom Timer';
      const label = named ? `${r.name} · ${durationLabel(r.s)}` : durationLabel(r.s);
      return presetChip(label, `Start ${label} again`, () => quickStart(r.s, r.name || 'Custom Timer'), icon('replay'));
    }),
    presetChip('Custom…', 'Set a custom time', () => openTimeEntry(), icon('edit')),
  );
}

function quickStart(secs, name) {
  if (state.running) engine.pause();
  stopAlarm(false);
  setCustom(secs, name);
  springFill();
  startRun();
}

/** Sets the Timer's length and name, and remembers them for the next visit. */
function setCustom(secs, name = state.customName) {
  state.customDur = secs;
  state.remaining = secs;
  state.customName = name || 'Custom Timer';
  set('customSeconds', secs);
  set('customName', state.customName);
}

/** Keeps the last three timers that are not one of the presets. */
function rememberTimer(secs, name) {
  if (PRESET_SECONDS.includes(secs) && (!name || name === 'Custom Timer')) return;
  const list = (settings.recentTimers || []).filter((r) => !(r.s === secs && r.name === name));
  list.unshift({ s: secs, name });
  set('recentTimers', list.slice(0, 3));
  buildPresets();
}
buildPresets();

// Today's focus: completed Focus phases and minutes, reset when the local date changes.
const todayKey = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

function todayStats() {
  const s = settings.stats;
  return s && s.date === todayKey() ? s : { date: todayKey(), sessions: 0, minutes: 0 };
}

function countFocus(minutes) {
  const s = todayStats();
  set('stats', { date: s.date, sessions: s.sessions + 1, minutes: s.minutes + minutes });
}

function renderToday() {
  const s = todayStats();
  const h = Math.floor(s.minutes / 60);
  const m = Math.round(s.minutes % 60);
  const time = [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
  els.today.textContent = s.sessions ? `Today: ${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'} · ${time}` : '';
}

// Stopwatch indicator: the pendulum, or one of the others (indicators.js).
const swKind = () => (INDICATORS.includes(settings.swIndicator) ? settings.swIndicator : 'pendulum');
const swShown = () => settings.showPendulum && state.mode === 'stopwatch';
els.pendulum.innerHTML = pendulumMarkup();
const pendulum = createPendulum(
  els.pendulum,
  () => swShown() && swKind() === 'pendulum' && state.running,
  () => engine.stopwatchMs(),
);
const indicators = createIndicators(els.swInd, {
  createProgress,
  kind: swKind,
  visible: () => swShown() && swKind() !== 'pendulum',
  running: () => state.running,
  elapsedMs: () => engine.stopwatchMs(),
});

const wave = createProgress({
  variant: 'linear',
  shape: 'wavy',
  thickness: 'thick',
  value: 0,
  ariaLabel: 'Timer progress',
  class: 'wave-bar',
});
els.waveSlot.append(wave.element);

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const resetBtn = createIconButton({ icon: icon('replay'), ariaLabel: 'Reset', variant: 'tonal', size: 'm' });
const playBtn = createIconButton({
  icon: icon('play_arrow-fill'),
  ariaLabel: 'Start',
  variant: 'filled',
  size: playSize(),
  width: 'wide',
  shape: 'square',
  class: 'play-btn',
});
const skipBtn = createIconButton({ icon: icon('skip_next-fill'), ariaLabel: 'Skip to next phase', variant: 'tonal', size: 'm' });
els.controls.append(resetBtn.element, playBtn.element, skipBtn.element);

const decBtn = createIconButton({ icon: icon('remove'), ariaLabel: 'Shorter focus', variant: 'tonal', size: 's' });
const incBtn = createIconButton({ icon: icon('add'), ariaLabel: 'Longer focus', variant: 'tonal', size: 's' });
$('dec-slot').replaceWith(decBtn.element);
$('inc-slot').replaceWith(incBtn.element);

resetBtn.on('click', () => {
  haptic('heavy');
  doReset();
});
playBtn.on('click', () => {
  haptic('confirm');
  toggleRun();
});
skipBtn.on('click', () => {
  haptic('heavy');
  doSkip();
});
function adjustFocus(delta) {
  const minutes = engine.adjustFocus(delta);
  if (!minutes) return;
  haptic('tick');
  set('focusMinutes', minutes); // persists it and re-renders
}
decBtn.on('click', () => adjustFocus(-1));
incBtn.on('click', () => adjustFocus(1));

// ---------------------------------------------------------------------------
// Navigation: rail (≥600px) and connected button group (compact)
// ---------------------------------------------------------------------------

const rail = createNavigationRail({
  ariaLabel: 'Modes',
  showToggle: false,
  items: MODES.map((m) => ({ id: m.id, label: m.label, icon: icon(m.icon), activeIcon: icon(`${m.icon}-fill`) })),
});
rail.on('select', ({ id }) => trySwitchMode(id));

// Compact windows: an M3 navigation bar at the bottom, in thumb reach.
const bottomNav = createNavigationBar({
  ariaLabel: 'Modes',
  items: MODES.map((m) => ({ id: m.id, label: m.label, icon: icon(m.icon), activeIcon: icon(`${m.icon}-fill`) })),
});
bottomNav.on('select', ({ id }) => trySwitchMode(id));
els.bottomNav.append(bottomNav.element);

function actionButton(name, label, onClick) {
  const b = createIconButton({ icon: icon(name), ariaLabel: label, variant: 'standard', size: 's' });
  b.element.title = label;
  b.on('click', onClick);
  return b;
}

function makeActions() {
  const fs = document.fullscreenEnabled
    ? actionButton('fullscreen', 'Full screen', () => {
        haptic('tap');
        toggleFullscreen();
      })
    : null;
  const pipBtn = pipAllowed()
    ? actionButton('picture_in_picture_alt', 'Picture-in-picture', () => {
        haptic('tap');
        pip.toggle().catch(() => {});
      })
    : null;
  const settingsBtn = actionButton('settings', 'Settings', () => {
    haptic('tap');
    openSettings();
  });
  return { fs, pipBtn, settingsBtn, all: [pipBtn, fs, settingsBtn].filter(Boolean) };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

let alarmOpen = false;

function useWave() {
  return settings.progressStyle === 'wave' && !isCompact();
}

function clockParts(now, { seconds = settings.clockSeconds, date: withDate = settings.clockDate } = {}) {
  const d = new Date(now);
  const parts = new Intl.DateTimeFormat(undefined, {
    hour: settings.clock24 ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: settings.clock24 ? 'h23' : 'h12',
  }).formatToParts(d);
  const period = parts.find((p) => p.type === 'dayPeriod')?.value || '';
  const hm = parts
    .filter((p) => p.type !== 'dayPeriod')
    .map((p) => p.value)
    .join('')
    .trim();
  const secs = seconds ? String(d.getSeconds()).padStart(2, '0') : '';
  const date = withDate
    ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(d)
    : '';
  return { hm, secs, period, date };
}

function timeText(now = Date.now()) {
  if (state.mode === 'clock') {
    const c = clockParts(now);
    return [c.hm + (c.secs ? `:${c.secs}` : '') + (c.period ? ` ${c.period}` : ''), c.date];
  }
  if (state.mode === 'stopwatch') return [engine.fmt(Math.floor(engine.stopwatchMs(now) / 1000)), ''];
  let hint = '';
  if (state.mode === 'custom' && !state.running) {
    if (timeEdit.open) hint = 'Enter to start · Esc to cancel';
    else hint = finePointer.matches ? 'Click the time to change it' : 'Tap the time to change it';
  }
  return [engine.fmt(engine.remainingSeconds(now)), hint];
}

function renderTime(now = Date.now()) {
  const analogOn = state.mode === 'clock' && settings.clockFace === 'analog';
  if (state.mode === 'clock') {
    const c = clockParts(now);
    els.tWrap.innerHTML =
      `<span class="t-main">${c.hm}</span>` +
      (c.secs ? `<span class="t-secs">${c.secs}</span>` : '') +
      (c.period ? `<span class="t-period">${c.period}</span>` : '');
    els.time.classList.remove('long');
    els.subline.textContent = c.date;
    els.subline.classList.remove('hint');
    els.time.setAttribute('aria-label', [c.hm + (c.secs ? `:${c.secs}` : ''), c.period].filter(Boolean).join(' '));
    if (analogOn) analog.set(now, settings.clockSeconds, settings.analogNumbers);
    document.title = 'Material Timer';
  } else {
    const [t, sub] = timeText(now);
    els.tWrap.textContent = t;
    els.time.removeAttribute('aria-label');
    els.time.classList.toggle('long', t.length > 5 || timeEdit.open);
    els.subline.textContent = sub;
    els.subline.classList.toggle('hint', state.mode === 'custom');
    document.title = state.running || engine.isDirty() ? `${t} · ${engine.modeLabel()}` : 'Material Timer';
  }
  renderMiniClock(now);
  const p = engine.progress(now);
  // The fill moves by itself (syncFill); the wavy bar follows it per frame while running.
  if (useWave() && engine.isCountdown() && !state.running) wave.setValue(p * 100);
  if (!splitRaf) splitOverFill();
  renderFavicon(now, p);
  syncTicking();
  pip.render();
}

/** The small clock shown in the other modes (Settings → Display). */
function renderMiniClock(now) {
  const on = settings.miniClock !== 'off' && state.mode !== 'clock';
  els.miniClock.hidden = !on;
  if (!on) return;
  const c = clockParts(now, { seconds: false, date: false });
  const time = c.hm + (c.period ? ` ${c.period}` : '');
  const date =
    settings.miniClock === 'datetime'
      ? new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(now))
      : '';
  const text = date ? `${time} · ${date}` : time;
  if (els.miniClock.textContent !== text) els.miniClock.textContent = text;
}

// ---------------------------------------------------------------------------
// Progress fill. A face-sized layer moved up with a transform: while a countdown
// runs, one linear transition carries it to the end, so it moves smoothly by
// sub-pixels on the compositor instead of stepping whole pixels each second. Any
// state change (pause, reset, skip, mode) sets its exact position at that moment.
// ---------------------------------------------------------------------------

let fillSpring = false; // the next syncFill eases to its target with a spring
let fillAnimUntil = 0; // Date.now() until which a spring is moving the fill
let fillTimer = null;
let fillKey = '';
let fillAnim = null;
// --spring-slow-spatial (app.css), for Web Animations.
const SLOW_SPATIAL =
  'linear(0, 0.056, 0.182, 0.335, 0.488, 0.624, 0.738, 0.827, 0.895, 0.943, 0.975, 0.996, 1.007, 1.013, 1.015, 1.015, 1.013, 1.011, 1.008, 1.006, 1.004, 1.003, 1.002, 1.001, 1)';

/** Marks the next render's fill change (reset, skip, a new phase) to ease with a spring. */
const springFill = () => (fillSpring = true);

// Web Animations, not CSS transitions: a transition does not start on an element that
// has just moved into the PiP window's document, and would jump to its end.
function syncFill() {
  const fill = els.fill;
  const now = Date.now();
  const running = state.running && engine.isCountdown();
  const key = `${state.mode}|${engine.phase()}|${running}|${state.remaining}|${state.endAt}|${fill.ownerDocument === document}`;
  // A render that changes nothing must not restart a spring that is under way.
  if (!fillSpring && key === fillKey && now < fillAnimUntil) return;
  fillKey = key;
  if (fillTimer) clearTimeout(fillTimer);
  fillTimer = null;
  const at = `translateY(${(1 - engine.progress(now)) * 100}%)`;
  const from = fill.ownerDocument.defaultView.getComputedStyle(fill).transform;
  fillAnim?.cancel();
  fillAnim = null;
  fill.style.transform = at;
  if (fillSpring && !reducedMotion.matches && from !== 'none') {
    fillSpring = false;
    fillAnim = fill.animate([{ transform: from }, { transform: at }], { duration: 625, easing: SLOW_SPATIAL });
    fillAnimUntil = now + 625;
    // Then carry on at the timer's pace.
    if (running) fillTimer = setTimeout(syncFill, 625);
  } else {
    fillSpring = false;
    fillAnimUntil = 0;
    if (running) {
      fillAnim = fill.animate([{ transform: at }, { transform: 'translateY(0%)' }], {
        duration: engine.remainingMs(now),
        easing: 'linear',
        fill: 'forwards',
      });
    }
  }
  followFill();
}

// While the fill's edge crosses the digits, a frame loop keeps the colour split on
// them at the edge (read from the fill's live position). Before it gets there, one
// timer waits; after it has passed, nothing runs. The wavy bar, when shown, is moved
// every frame instead.
let splitRaf = null;
let splitWin = window;
let followTimer = null;
let followWin = window;

/** ms until the rising edge reaches the text; 0 while it crosses it; -1 once past. */
function edgeToText() {
  const face = els.face.getBoundingClientRect();
  const total = (state.mode === 'pomodoro' ? state.phaseTotal : state.customDur) * 1000;
  if (!face.height || !total) return -1;
  const boxes = [els.tWrap, els.subline].filter((el) => el.textContent).map((el) => el.getBoundingClientRect());
  if (!boxes.length) return -1;
  const top = Math.min(...boxes.map((r) => r.top)) - 4;
  const bottom = Math.max(...boxes.map((r) => r.bottom)) + 4;
  const edge = els.fill.getBoundingClientRect().top;
  if (edge < top) return -1;
  if (edge <= bottom) return 0;
  return (edge - bottom) / (face.height / total);
}

function followFill() {
  stopFollowing();
  const win = timerWindow();
  const running = state.running && engine.isCountdown();
  const springing = () => Date.now() < fillAnimUntil;
  if (!running && !springing()) return splitOverFill();
  const perFrame = () => springing() || (running && useWave());
  if (!perFrame() && els.face.classList.contains('use-fill')) {
    const wait = edgeToText();
    splitOverFill();
    if (wait < 0) return;
    if (wait > 50) {
      followWin = win;
      followTimer = win.setTimeout(followFill, wait - 30);
      return;
    }
  }
  splitWin = win;
  const step = () => {
    splitRaf = null;
    const run = state.running && engine.isCountdown();
    if (run && useWave()) wave.setValue(engine.progress() * 100, false);
    splitOverFill();
    if (perFrame() || (run && edgeToText() === 0)) splitRaf = splitWin.requestAnimationFrame(step);
    else if (run) followFill(); // re-plan: wait for the text, or stop once past it
  };
  splitRaf = splitWin.requestAnimationFrame(step);
}

function stopFollowing() {
  if (splitRaf) splitWin.cancelAnimationFrame(splitRaf);
  splitRaf = null;
  if (followTimer) followWin.clearTimeout(followTimer);
  followTimer = null;
}

/**
 * Colour on colour: where the digits and the line under them sit over the progress
 * fill, they take the fill's on-colour (on-primary-container, or the break
 * container's on-colour); above it, their own colour. --split is where the fill's top
 * edge crosses each element, from its own top. Written only when it changes, so a
 * fill far from the text costs no repaints.
 */
const lastSplit = new WeakMap();
function splitOverFill() {
  if (!els.face.classList.contains('use-fill')) return;
  const fillTop = els.fill.getBoundingClientRect().top;
  for (const el of [els.tWrap, els.subline]) {
    const r = el.getBoundingClientRect();
    const v = Math.max(-1, Math.min(r.height + 1, fillTop - r.top));
    const prev = lastSplit.get(el);
    if (prev !== undefined && Math.abs(prev - v) < 0.1) continue;
    lastSplit.set(el, v);
    el.style.setProperty('--split', `${v.toFixed(2)}px`);
  }
}

/** Ticking (Settings → Clock): Clock mode only, while it is on screen and no alarm rings. */
function syncTicking() {
  const visible = document.visibilityState === 'visible' || !!pip.window();
  sound.ticking(settings.tickSound && state.mode === 'clock' && visible && !alarmOpen, settings.tickVolume);
}

/** Tab icon: a ring and the minutes left (or elapsed, for the stopwatch). */
function renderFavicon(now, p) {
  const font = `"Allo ${settings.fontStyle === 'sharp' ? 'Sharp' : 'Round'}", system-ui, sans-serif`;
  if (engine.isCountdown() && (state.running || engine.isDirty())) {
    const secs = engine.remainingSeconds(now);
    const text = secs >= 60 ? String(Math.ceil(secs / 60)) : String(secs);
    drawFavicon({ fraction: 1 - p, text, accent: state.isBreak && state.mode === 'pomodoro' ? 'tertiary' : 'primary', font });
  } else if (state.mode === 'stopwatch' && (state.running || state.swElapsed > 0)) {
    const ms = engine.stopwatchMs(now);
    drawFavicon({ fraction: (ms % 60000) / 60000, text: String(Math.floor(ms / 60000)), accent: 'primary', font });
  } else clearFavicon();
}

function render() {
  const mode = state.mode;
  const countdown = engine.isCountdown();
  const root = document.body;
  root.dataset.appMode = mode;
  root.classList.toggle('running', state.running);
  els.face.dataset.appMode = mode;
  els.face.classList.toggle('running', state.running);
  els.face.classList.toggle('use-wave', useWave() && countdown);
  els.face.classList.toggle('use-fill', !useWave() && countdown);
  const phase = engine.phase() || 'none';
  if (els.face.dataset.phase !== phase) {
    els.face.dataset.phase = phase;
    // The wavy bar draws on canvas and re-reads its colours on a data-theme change.
    wave.element.dataset.theme = `phase-${phase}`;
  }
  const analogOn = mode === 'clock' && settings.clockFace === 'analog';
  els.face.classList.toggle('analog-on', analogOn);
  els.analogSlot.hidden = !analogOn;

  const focusPhase = mode === 'pomodoro' && !state.isBreak;
  const label =
    focusPhase && settings.intention
      ? `Focus · ${settings.intention}`
      : mode === 'pomodoro' && state.isBreak
        ? `${engine.modeLabel()} · ${durationLabel(state.phaseTotal)}`
        : engine.modeLabel();
  modeChip.setLabel(label);
  const chipEditable = (mode === 'custom' && !state.running) || focusPhase;
  modeChip.element.classList.toggle('editable', chipEditable);
  modeChip.element.setAttribute(
    'aria-label',
    mode === 'custom' ? `${state.customName}, rename` : focusPhase ? `${label}, set what you are focusing on` : label,
  );
  els.chipSlot.hidden = mode === 'clock' || mode === 'stopwatch';
  els.sessions.hidden = mode !== 'pomodoro';
  els.today.hidden = mode !== 'pomodoro';
  renderToday();
  els.presets.hidden = mode !== 'custom' || state.running;
  els.durRow.hidden = mode !== 'pomodoro';
  els.durRow.classList.toggle('dimmed', state.running);
  els.durLabel.textContent = `${state.focusDur / 60} min`;
  els.controls.hidden = mode === 'clock';
  // Keep the play button centred: the skip slot stays, invisible, outside Focus.
  skipBtn.element.style.visibility = mode === 'pomodoro' ? '' : 'hidden';
  skipBtn.element.tabIndex = mode === 'pomodoro' ? 0 : -1;
  const editable = mode === 'custom' && !state.running;
  els.time.classList.toggle('clickable', editable);
  els.time.tabIndex = editable ? 0 : -1;
  if (!editable && timeEdit.open) closeTimeEdit();
  // Reset does nothing on a fresh start, so it shows disabled there.
  if (engine.isDirty() || alarmOpen) resetBtn.enable();
  else resetBtn.disable();
  els.time.setAttribute('role', mode === 'clock' ? 'text' : 'timer');
  els.pendulum.hidden = !(swShown() && swKind() === 'pendulum');
  els.swInd.hidden = !(swShown() && swKind() !== 'pendulum');
  els.waveSlot.hidden = !(useWave() && countdown);
  if (els.waveSlot.hidden) wave.hide();
  else wave.show();

  playBtn.setIcon(icon(state.running ? 'pause-fill' : 'play_arrow-fill'));
  playBtn.setAriaLabel(state.running ? 'Pause' : 'Start');
  playBtn.setShape(state.running ? 'round' : 'square');

  const cycle = engine.cycleLength();
  if (els.sessions.children.length !== cycle) buildSessionDots();
  // After the last session of a cycle (on its long break) every dot stays filled.
  const cur = state.isBreak && state.sessions > 0 && state.sessions % cycle === 0 ? cycle : state.sessions % cycle;
  els.sessions.querySelectorAll('.sdot').forEach((d, i) => {
    d.classList.toggle('done', i < cur);
    d.classList.toggle('current', i === cur && !state.isBreak);
  });
  els.sessions.setAttribute('aria-label', `Focus session ${Math.min(cur + 1, cycle)} of ${cycle}`);

  rail.setActive(mode);
  bottomNav.setActive(mode);

  writeUrl(currentQuery());
  pendulum.sync();
  indicators.sync();
  syncFill();
  renderTime();
  scheduleTick();
  updateFsChrome();
}

const currentQuery = () =>
  queryFor({
    mode: state.mode,
    customDur: state.customDur,
    customName: state.customName,
    focusMinutes: settings.focusMinutes,
    shortMinutes: settings.shortMinutes,
    longMinutes: settings.longMinutes,
    cycleSessions: settings.cycleSessions,
  });

let snackbarShown = null;
function snack(message, opts = {}) {
  snackbarShown = createSnackbar({ message, duration: 'short', queueBehavior: 'replace', ...opts });
  snackbarShown.show();
  return snackbarShown;
}

async function copyLink() {
  const link = linkFor(currentQuery());
  haptic('confirm');
  try {
    await navigator.clipboard.writeText(link);
    snack('Link copied. Bookmark it or share it.');
  } catch {
    snack('Could not copy. The address bar has the same link.');
  }
}

// ---------------------------------------------------------------------------
// Ticking. Timers run on the PiP window while it is open: the page's own tab may be
// hidden and throttled then, but the PiP window is on screen.
// ---------------------------------------------------------------------------

let tickTimer = null;
let tickWin = window;
let completionTimer = null;

const timerWindow = () => pip.window() || window;

function scheduleTick() {
  if (tickTimer) tickWin.clearTimeout(tickTimer);
  tickTimer = null;
  const now = Date.now();
  let delay = null;
  if (state.mode === 'clock') delay = 1000 - (now % 1000);
  else if (state.running && state.mode === 'stopwatch') delay = 1000 - ((now - state.swStartAt) % 1000);
  else if (state.running) delay = ((state.endAt - now) % 1000) || 1000;
  // The small clock in the other modes turns over each minute.
  if (settings.miniClock !== 'off' && state.mode !== 'clock') delay = Math.min(delay ?? Infinity, 60000 - (now % 60000));
  if (delay === null) return;
  tickWin = timerWindow();
  tickTimer = tickWin.setTimeout(tick, delay + 8);
}

function tick() {
  tickTimer = null;
  if (state.running && engine.isCountdown() && Date.now() >= state.endAt) {
    complete();
    return;
  }
  renderTime();
  scheduleTick();
}

function scheduleCompletion() {
  if (completionTimer) clearTimeout(completionTimer);
  completionTimer = null;
  if (state.running && engine.isCountdown()) {
    // One timer straight to the end, not part of the tick chain: browsers throttle
    // long chains of timers in background tabs much harder than a single one.
    completionTimer = setTimeout(() => {
      if (state.running && Date.now() >= state.endAt - 20) complete();
    }, Math.max(0, state.endAt - Date.now()));
  }
}

function startRun() {
  if (state.mode === 'custom' && state.customDur === 0) return openTimeEntry();
  if (!engine.start()) return;
  sound.unlock();
  if (state.mode === 'custom' && state.remaining === state.customDur) rememberTimer(state.customDur, state.customName);
  askNotificationPermission();
  resetIdle();
  scheduleCompletion();
  render();
}

function pauseRun() {
  engine.pause();
  stopFollowing();
  scheduleCompletion();
  render();
}

function toggleRun() {
  if (state.mode === 'clock') return;
  if (state.running) pauseRun();
  else startRun();
}

function doReset() {
  stopAlarm(false);
  engine.reset();
  scheduleCompletion();
  springFill();
  render();
}

function doSkip() {
  if (state.mode !== 'pomodoro') return;
  const was = state.running;
  stopAlarm(false);
  engine.pause();
  engine.advancePhase();
  springFill();
  if (was) engine.start();
  scheduleCompletion();
  render();
}

function complete() {
  const finishedFocus = state.mode === 'pomodoro' && !state.isBreak;
  engine.pause();
  state.remaining = 0;
  if (finishedFocus) countFocus(state.phaseTotal / 60);
  scheduleCompletion();
  wakeUp();
  if (state.mode === 'pomodoro' && settings.autoStart) {
    // Straight into the next phase: one round of the alarm sound and a snackbar, no overlay.
    const title = doneTitle();
    engine.advancePhase();
    engine.start();
    scheduleCompletion();
    springFill();
    render();
    sound.playOnce(settings.alarmSound, { volume: settings.alarmVolume, audio: els.alarmAudio });
    alarmBuzz([200, 100, 200]);
    snack(`${engine.modeLabel()} started · ${durationLabel(state.phaseTotal)}`, {
      action: 'Pause',
      duration: 'long',
      onAction: () => state.running && pauseRun(),
    });
    notifyDone(title, `${engine.modeLabel()} started`);
    return;
  }
  render();
  if (useWave()) wave.setValue(100);
  openAlarm();
  notifyDone(doneTitle());
}

function doneTitle() {
  if (state.mode === 'pomodoro') return state.isBreak ? 'Break is over' : 'Focus session done';
  return `${state.customName}: time's up`;
}

// ---------------------------------------------------------------------------
// Alarm: an overlay inside the face, so it also shows in the PiP window
// ---------------------------------------------------------------------------

const alarm = document.createElement('div');
alarm.id = 'alarm';
alarm.setAttribute('role', 'alertdialog');
alarm.setAttribute('aria-modal', 'true');
alarm.setAttribute('aria-labelledby', 'alarm-title');
alarm.hidden = true;
const alarmShape = createLoadingIndicator({ size: 120, contained: true, ariaLabel: 'Alarm ringing' });
alarmShape.element.setAttribute('aria-hidden', 'true');
alarmShape.stop();
const alarmTitle = document.createElement('div');
alarmTitle.id = 'alarm-title';
alarmTitle.className = 'alarm-title';
const stopBtn = createButton({ text: 'Stop', variant: 'filled', size: 'l', shape: 'round', icon: icon('notifications_active-fill') });
stopBtn.on('click', () => stopAlarm(true));
alarm.append(alarmShape.element, alarmTitle, stopBtn.element);
els.face.append(alarm);

function openAlarm() {
  alarmOpen = true;
  sound.stopTicking();
  alarmTitle.textContent = doneTitle();
  alarm.hidden = false;
  alarmShape.start();
  sound.start(settings.alarmSound, { volume: settings.alarmVolume, fade: settings.alarmFade, audio: els.alarmAudio });
  stopBtn.element.focus({ preventScroll: true });
  alarmBuzz([300, 150, 300]);
}

/** Silences the alarm. With `advance`, moves the timer on as v1.5 did. */
function stopAlarm(advance) {
  if (!alarmOpen) return;
  alarmOpen = false;
  haptic('confirm');
  sound.stop();
  alarm.hidden = true;
  alarmShape.stop();
  if (advance && state.remaining <= 0) {
    if (state.mode === 'pomodoro') engine.advancePhase();
    else if (state.mode === 'custom') state.remaining = state.customDur;
    springFill();
    render();
  }
}

// ---------------------------------------------------------------------------
// Notifications: asked for when a timer is first started, sent when one ends while
// the page is hidden.
// ---------------------------------------------------------------------------

function askNotificationPermission() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  Notification.requestPermission().catch(() => {});
}

async function notifyDone(title, body = 'Material Timer') {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, icon: 'icon-192.png', tag: 'material-timer', renotify: true };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return reg.showNotification(title, opts);
  } catch {}
  try {
    new Notification(title, opts);
  } catch {}
}

// ---------------------------------------------------------------------------
// Mode switching
// ---------------------------------------------------------------------------

// One dialog with fixed buttons. material's dialog.confirm() adds a new pair of
// buttons on every call, so repeated taps piled them up; while this one is open,
// further mode taps are ignored.
let switchAnswer = null;
const answerSwitch = (ok) => {
  const resolve = switchAnswer;
  switchAnswer = null;
  resolve?.(ok);
};
const switchMessage = document.createElement('p');
switchMessage.className = 'dialog-text';
const switchDialog = createDialog({
  title: 'Switch mode?',
  layer: 'top',
  size: 'small',
  buttons: [
    { text: 'Cancel', variant: 'text', onClick: () => answerSwitch(false) },
    { text: 'Switch', variant: 'filled', onClick: () => answerSwitch(true) },
  ],
});
switchDialog.getContentElement().append(switchMessage);
switchDialog.on('close', () => answerSwitch(false));

function askSwitch(mode) {
  const to = MODES.find((m) => m.id === mode).label;
  switchDialog.setTitle(`Switch to ${to}?`);
  switchMessage.textContent = `${engine.modeLabel()} will stop and reset.`;
  return new Promise((resolve) => {
    switchAnswer = resolve;
    switchDialog.open();
  });
}

async function trySwitchMode(mode) {
  if (mode === state.mode || switchAnswer) {
    if (switchAnswer) render(); // keep the rail and the bar on the current mode
    return;
  }
  haptic('confirm');
  if (engine.isDirty() && !(await askSwitch(mode))) {
    render(); // puts the rail and the bar back on the current mode
    return;
  }
  executeModeSwitch(mode);
}

function executeModeSwitch(mode) {
  stopAlarm(false);
  engine.setMode(mode);
  set('lastMode', mode);
  scheduleCompletion();
  els.face.classList.add('switching');
  setTimeout(() => {
    render(); // the face is faded out: the fill is placed, not animated
    els.face.classList.remove('switching');
  }, 120);
}

// ---------------------------------------------------------------------------
// Setting the timer. Touch: a keypad in a bottom sheet. Mouse, pen and keyboard:
// the digits on the face become fields, hours first, so the time can be typed at once.
// ---------------------------------------------------------------------------

let keypadVal = '';
const keypad = document.createElement('div');
keypad.className = 'keypad';
keypad.innerHTML = `
  <div class="keypad__display" aria-live="polite"></div>
  <div class="keypad__grid"></div>
  <div class="keypad__actions"></div>`;
const keypadDisplay = keypad.querySelector('.keypad__display');
const keypadGrid = keypad.querySelector('.keypad__grid');
['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'].forEach((k) => {
  const b =
    k === 'back'
      ? createIconButton({ icon: icon('backspace'), ariaLabel: 'Delete', variant: 'standard', size: 'm', width: 'wide' })
      : createButton({ text: k, variant: 'tonal', size: 'm', shape: 'round' });
  b.element.classList.add('keypad__key');
  b.on('click', () => {
    haptic('tick');
    if (k === 'back') keypadVal = keypadVal.slice(0, -1);
    else if (keypadVal.length + k.length <= 6) keypadVal += k;
    renderKeypad();
  });
  keypadGrid.append(b.element);
});
const keypadCancel = createButton({ text: 'Cancel', variant: 'text', size: 'm' });
const keypadStart = createButton({ text: 'Start', variant: 'filled', size: 'm', icon: icon('play_arrow-fill') });
keypad.querySelector('.keypad__actions').append(keypadCancel.element, keypadStart.element);
keypadCancel.on('click', () => keypadSheet.close());
keypadStart.on('click', () => commitKeypad());

function renderKeypad() {
  // Typed digits fill from the right in the accent; the zeros still waiting are dim.
  const p = keypadVal.padStart(6, '0');
  const typedFrom = 6 - keypadVal.length;
  const digits = (a) => [a, a + 1].map((i) => `<span class="${i >= typedFrom ? 'on' : ''}">${p[i]}</span>`).join('');
  keypadDisplay.innerHTML = `${digits(0)}<small>h</small>${digits(2)}<small>m</small>${digits(4)}<small>s</small>`;
  keypadDisplay.classList.toggle('empty', !keypadVal);
  keypadStart.element.disabled = !keypadVal || /^0+$/.test(keypadVal);
}

const keypadSheet = createBottomSheet({ variant: 'modal', title: 'Set timer', layer: 'top', class: 'app-sheet' });
keypadSheet.setContent(keypad);
swipeToClose(keypadSheet, { onThreshold: (past) => past && haptic('tick') });
const keypadOpen = () => keypadSheet.isOpen();

function openKeypad() {
  if (state.running) return;
  keypadVal = '';
  renderKeypad();
  keypadSheet.open();
  keypadSheet.expand();
}

function commitKeypad() {
  const p = keypadVal.padStart(6, '0');
  const secs = parseInt(p.slice(0, 2), 10) * 3600 + parseInt(p.slice(2, 4), 10) * 60 + parseInt(p.slice(4, 6), 10);
  if (secs <= 0) return;
  haptic('confirm');
  keypadSheet.close();
  applyTime(secs);
}

/** Sets the timer to `secs` and starts it. */
function applyTime(secs) {
  setCustom(secs);
  springFill();
  startRun();
}

// In-place editor: HH : MM : SS. Two digits fill a field and move to the next one.
const timeEdit = { open: false, field: 0, typed: '' };
const editEl = document.createElement('span');
editEl.className = 't-edit';
const FIELDS = ['Hours', 'Minutes', 'Seconds'].map((name) => {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.maxLength = 2;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', name);
  return input;
});
FIELDS.forEach((input, i) => {
  if (i) {
    const colon = document.createElement('span');
    colon.className = 't-colon';
    colon.textContent = ':';
    editEl.append(colon);
  }
  editEl.append(input);
  input.addEventListener('focus', () => {
    timeEdit.field = i;
    timeEdit.typed = '';
    input.select();
  });
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  input.addEventListener('keydown', onEditKey);
  input.addEventListener('beforeinput', (e) => e.preventDefault()); // keydown does the typing
});
editEl.addEventListener('focusout', (e) => {
  if (!timeEdit.open || editEl.contains(e.relatedTarget)) return;
  // Clicking elsewhere cancels; a moment's grace lets Enter or a field change land.
  timerWindow().setTimeout(() => timeEdit.open && !editEl.contains(editEl.ownerDocument.activeElement) && closeTimeEdit(), 0);
});
els.time.append(editEl);

const pad2 = (n) => String(n).padStart(2, '0');

function focusField(i) {
  const f = FIELDS[Math.max(0, Math.min(2, i))];
  f.focus({ preventScroll: true });
}

function setField(i, value) {
  const max = i === 0 ? 99 : 59;
  FIELDS[i].value = pad2(Math.max(0, Math.min(max, value)));
}

function openTimeEdit() {
  if (state.running || state.mode !== 'custom' || timeEdit.open) return;
  const d = state.customDur;
  setField(0, Math.floor(d / 3600));
  setField(1, Math.floor((d % 3600) / 60));
  setField(2, d % 60);
  timeEdit.open = true;
  els.time.classList.add('editing');
  renderTime();
  focusField(0);
  FIELDS[0].select();
}

function closeTimeEdit() {
  if (!timeEdit.open) return;
  timeEdit.open = false;
  els.time.classList.remove('editing');
  if (editEl.contains(editEl.ownerDocument.activeElement)) els.time.focus({ preventScroll: true });
  renderTime();
}

function commitTimeEdit() {
  const [h, m, sec] = FIELDS.map((f) => parseInt(f.value, 10) || 0);
  const secs = h * 3600 + m * 60 + sec;
  if (secs <= 0) {
    bounce(editEl);
    return;
  }
  timeEdit.open = false;
  els.time.classList.remove('editing');
  haptic('confirm');
  applyTime(secs);
}

function onEditKey(e) {
  const i = timeEdit.field;
  const k = e.key;
  // Tab moves between the fields; browser shortcuts (reload, close…) keep working.
  if (k === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
  const handled = /^[0-9:.]$/.test(k) || ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(k);
  if (!handled && k.length > 1) return; // F5, Home…
  e.preventDefault(); // letters and the keys below do not reach the field itself
  e.stopPropagation();
  if (k >= '0' && k <= '9') {
    timeEdit.typed = (timeEdit.typed + k).slice(-2);
    setField(i, parseInt(timeEdit.typed, 10));
    if (timeEdit.typed.length === 2 && i < 2) focusField(i + 1);
    else FIELDS[i].select();
  } else if (k === 'Backspace' || k === 'Delete') {
    if (timeEdit.typed) {
      timeEdit.typed = timeEdit.typed.slice(0, -1);
      setField(i, parseInt(timeEdit.typed || '0', 10));
      FIELDS[i].select();
    } else if (i > 0) {
      focusField(i - 1);
    } else setField(0, 0);
  } else if (k === 'ArrowRight' || k === ':' || k === '.') focusField(i + 1);
  else if (k === 'ArrowLeft') focusField(i - 1);
  else if (k === 'ArrowUp' || k === 'ArrowDown') {
    setField(i, (parseInt(FIELDS[i].value, 10) || 0) + (k === 'ArrowUp' ? 1 : -1));
    timeEdit.typed = '';
    FIELDS[i].select();
  } else if (k === 'Enter') commitTimeEdit();
  else if (k === 'Escape') closeTimeEdit();
}

/** Opens the way of setting the time that suits the last input: keypad for touch. */
function openTimeEntry() {
  if (state.running) return;
  if (lastInput === 'touch') openKeypad();
  else openTimeEdit();
}

els.time.addEventListener('click', (e) => {
  if (state.mode !== 'custom' || state.running || timeEdit.open) return;
  if (e.target.closest?.('.t-edit')) return;
  haptic('tap');
  openTimeEntry();
});
els.time.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && state.mode === 'custom' && !state.running && !timeEdit.open) {
    e.preventDefault();
    openTimeEdit();
  }
});

// ---------------------------------------------------------------------------
// Fidgets: pressing the digits or the dial squeezes them; letting go springs back.
// ---------------------------------------------------------------------------

const BOUNCY =
  'linear(0, 0.06, 0.212, 0.415, 0.634, 0.839, 1.011, 1.138, 1.217, 1.251, 1.248, 1.217, 1.17, 1.115, 1.061, 1.013, 0.976, 0.952, 0.938, 0.936, 0.941, 0.952, 0.965, 0.979, 0.992, 1.003, 1.01, 1.015, 1.016, 1.016, 1.013, 1.01, 1.007, 1.003, 1, 0.998, 1)';

function squeeze(el) {
  if (reducedMotion.matches) return;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.93)' }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
}

function release(el) {
  if (reducedMotion.matches) return;
  const from = el.ownerDocument.defaultView.getComputedStyle(el).transform;
  el.getAnimations().forEach((a) => a.cancel());
  try {
    el.animate([{ transform: from === 'none' ? 'scale(0.93)' : from }, { transform: 'scale(1)' }], { duration: 950, easing: BOUNCY });
  } catch {
    el.animate([{ transform: 'scale(0.93)' }, { transform: 'scale(1)' }], { duration: 400, easing: 'ease-out' });
  }
}

/** A squeeze and release in one, for a refusal (an empty time) or a key press. */
function bounce(el) {
  squeeze(el);
  el.ownerDocument.defaultView.setTimeout(() => release(el), 120);
}

// Two clicks per press, like a physical button: one going down, a fainter one
// as the spring rebounds past its rest (the BOUNCY curve peaks about 230 ms in).
const REBOUND_MS = 230;

function fidget(target, moving) {
  let pressed = false;
  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || timeEdit.open) return;
    pressed = true;
    haptic('tick');
    squeeze(moving());
  });
  const up = () => {
    if (!pressed) return;
    pressed = false;
    const el = moving();
    release(el);
    el.ownerDocument.defaultView.setTimeout(() => haptic('tick'), REBOUND_MS);
  };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => target.addEventListener(ev, up));
}

fidget(els.time, () => els.tWrap);
fidget(analog.element, () => analog.element);

// ---------------------------------------------------------------------------
// Swipe between modes (touch): left for the next mode, right for the previous.
// The face follows the finger a little; at the first and last mode it only
// stretches. A switch goes through trySwitchMode, so a running or set timer asks first.
// ---------------------------------------------------------------------------

const SWIPE_SKIP = '.a-grab, #presets, input, .t-edit, button, .mtrl-chip, .mtrl-slider, a';

function swipeModes() {
  const face = els.face;
  const inner = $('face-inner');
  let g = null; // { id, x0, y0, on: null | true | false, dx, samples, at, past }

  const settle = () => {
    inner.style.transition = '';
    inner.style.transform = '';
    inner.style.opacity = '';
  };

  face.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary || g) return;
    if (alarmOpen || timeEdit.open || pip.window() || e.target.closest(SWIPE_SKIP)) return;
    const at = MODES.findIndex((m) => m.id === state.mode);
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, on: null, dx: 0, at, past: false, samples: [{ x: e.clientX, t: e.timeStamp }] };
  });

  face.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id || g.on === false) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (g.on === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      g.on = Math.abs(dx) > 1.5 * Math.abs(dy);
      if (!g.on) return;
      face.setPointerCapture(e.pointerId);
      inner.getAnimations().forEach((a) => a.cancel());
    }
    g.dx = dx;
    g.samples.push({ x: e.clientX, t: e.timeStamp });
    if (g.samples.length > 8) g.samples.shift();
    const target = g.at + (dx < 0 ? 1 : -1);
    const edge = target < 0 || target >= MODES.length;
    const pull = dx * (edge ? 0.12 : 0.35);
    inner.style.transition = 'none';
    inner.style.transform = `translateX(${pull.toFixed(1)}px)`;
    inner.style.opacity = String(1 - Math.min(0.5, Math.abs(pull) / 300));
    const past = !edge && Math.abs(dx) > 64;
    if (past !== g.past) {
      g.past = past;
      if (past) haptic('tick');
    }
  });

  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const gesture = g;
    g = null;
    if (!gesture.on) return;
    const s = gesture.samples.filter((x) => e.timeStamp - x.t < 100);
    const speed = s.length > 1 ? (s[s.length - 1].x - s[0].x) / Math.max(1, s[s.length - 1].t - s[0].t) : 0;
    const target = gesture.at + (gesture.dx < 0 ? 1 : -1);
    const flick = Math.abs(speed) > 0.4 && Math.sign(speed) === Math.sign(gesture.dx);
    settle(); // the face eases back, or fades out into the switch
    if (e.type === 'pointerup' && target >= 0 && target < MODES.length && (gesture.past || flick)) trySwitchMode(MODES[target].id);
    // A swipe that ends on the time must not also open the keypad: swallow the
    // click this pointerup may still produce, and only that one.
    face.addEventListener('click', stopClick, true);
    setTimeout(() => face.removeEventListener('click', stopClick, true), 0);
  };
  const stopClick = (c) => c.stopPropagation();
  face.addEventListener('pointerup', end);
  face.addEventListener('pointercancel', end);
}
swipeModes();

// ---------------------------------------------------------------------------
// Rename dialog (replaces prompt())
// ---------------------------------------------------------------------------

const renameField = createTextField({ label: 'Timer name', variant: 'outlined', maxLength: 32 });
const renameDialog = createDialog({
  title: 'Rename timer',
  layer: 'top',
  size: 'small',
  buttons: [
    { text: 'Cancel', variant: 'text' },
    {
      text: 'Save',
      variant: 'text',
      onClick: () => saveName(),
    },
  ],
});
renameDialog.getContentElement().append(renameField.element);
renameField.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    saveName();
    renameDialog.close();
  }
});

function saveName() {
  state.customName = renameField.getValue().trim() || 'Custom Timer';
  set('customName', state.customName);
  render();
}

function openRename() {
  haptic('tap');
  renameField.setValue(state.customName === 'Custom Timer' ? '' : state.customName);
  renameDialog.open();
  setTimeout(() => renameField.input.focus(), 50);
}

// Focus intention: what this focus time is for, shown on the chip ("Focus · Writing").
const intentionField = createTextField({ label: 'What are you focusing on?', variant: 'outlined', maxLength: 40 });
const saveIntention = () => set('intention', intentionField.getValue().trim());
const intentionDialog = createDialog({
  title: 'Focus intention',
  layer: 'top',
  size: 'small',
  buttons: [
    { text: 'Clear', variant: 'text', onClick: () => set('intention', '') },
    { text: 'Save', variant: 'text', onClick: saveIntention },
  ],
});
intentionDialog.getContentElement().append(intentionField.element);
intentionField.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    saveIntention();
    intentionDialog.close();
  }
});

function openIntention() {
  haptic('tap');
  intentionField.setValue(settings.intention || '');
  intentionDialog.open();
  setTimeout(() => intentionField.input.focus(), 50);
}

// ---------------------------------------------------------------------------
// Settings: a bottom sheet on compact windows, a modal side sheet otherwise
// ---------------------------------------------------------------------------

let deferredInstall = null;
const settingsEl = document.createElement('div');
settingsEl.className = 'settings';

function section(title) {
  const s = document.createElement('section');
  s.className = 'settings__section';
  const h = document.createElement('h3');
  h.className = 'settings__title';
  h.textContent = title;
  s.append(h);
  settingsEl.append(s);
  return s;
}

function row(parent, label, control, note) {
  const r = document.createElement('div');
  r.className = 'settings__row';
  const l = document.createElement('div');
  l.className = 'settings__label';
  l.textContent = label;
  if (note) {
    const n = document.createElement('div');
    n.className = 'settings__note';
    n.textContent = note;
    l.append(n);
  }
  r.append(l, control);
  parent.append(r);
  return r;
}

function switchRow(parent, label, key, note) {
  const sw = createSwitch({ label, supportingText: note, checked: settings[key], class: 'settings__switch' });
  sw.on('change', ({ checked }) => {
    haptic('tap');
    set(key, checked);
  });
  parent.append(sw.element);
  return sw;
}

/** Equal widths by default; `fit` sizes each button to its label, for long labels. */
function choiceGroup(label, key, options, onPick, { fit = false } = {}) {
  const g = createButtonGroup({
    kind: 'connected',
    selection: 'single',
    required: true,
    variant: 'tonal',
    size: 's',
    equalWidth: !fit,
    ariaLabel: label,
    buttons: options.map((o) => ({ ...o, selected: settings[key] === o.value })),
  });
  g.on('change', ({ values }) => {
    if (values[0]) {
      haptic('tap');
      set(key, values[0]);
      onPick?.(values[0]);
    }
  });
  return g;
}

// Install
const installSection = section('App');
const installBtn = createButton({ text: 'Install', variant: 'filled', size: 's', icon: icon('install_desktop') });
installBtn.on('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice;
  if (outcome === 'accepted') installSection.hidden = true;
  deferredInstall = null;
});
row(installSection, 'Install Material Timer', installBtn.element, 'Runs in its own window, works offline');
installSection.hidden = true;

function labelled(parent, label, control, cls) {
  const block = document.createElement('div');
  block.className = `settings__block ${cls || ''}`;
  const l = document.createElement('div');
  l.className = 'settings__label';
  l.textContent = label;
  block.append(l, control);
  parent.append(block);
  return { block, label: l };
}

const sliders = []; // every slider, re-synced when the settings open

/** A slider bound to a numeric setting; `text(v)` is its label. */
function sliderBlock(parent, key, { min, max, step = 1, text, ariaLabel, live }) {
  const slider = createSlider({ min, max, step, value: settings[key], ariaLabel, valueFormatter: (v) => text(Math.round(v)) });
  const { block, label } = labelled(parent, text(settings[key]), slider.element, 'settings__slider');
  const update = (e) => {
    const v = Math.round(typeof e?.value === 'number' ? e.value : slider.getValue());
    label.textContent = text(v);
    live?.(v);
    return v;
  };
  slider.on('input', update);
  slider.on('change', (e) => set(key, update(e)));
  const entry = { block, slider, label, sync: () => (slider.setValue(settings[key], false), (label.textContent = text(settings[key]))) };
  sliders.push(entry);
  return entry;
}

// Appearance
const look = section('Appearance');
const swatches = document.createElement('div');
swatches.className = 'swatches';
swatches.setAttribute('role', 'radiogroup');
swatches.setAttribute('aria-label', 'Colour');
PRESET_SEEDS.forEach((hex) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.style.setProperty('--swatch', hex);
  b.dataset.hex = hex;
  b.title = presetName(hex);
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', presetName(hex));
  b.innerHTML = icon('check');
  b.addEventListener('click', () => {
    haptic('tap');
    set('seed', hex);
  });
  swatches.append(b);
});
const colourBlock = labelled(look, 'Colour', swatches);

const themeGroup = choiceGroup('Theme', 'theme', [
  { text: 'System', value: 'system', icon: icon('brightness_auto') },
  { text: 'Light', value: 'light', icon: icon('light_mode') },
  { text: 'Dark', value: 'dark', icon: icon('dark_mode') },
]);
const fontGroup = choiceGroup('Font', 'fontStyle', [
  { text: 'Rounded', value: 'round', class: 'font-sample--round' },
  { text: 'Sharp', value: 'sharp', class: 'font-sample--sharp' },
]);
const progressGroup = choiceGroup('Progress', 'progressStyle', [
  { text: 'Fill', value: 'fill' },
  { text: 'Wavy bar', value: 'wave' },
]);
labelled(look, 'Theme', themeGroup.element);
labelled(look, 'Font', fontGroup.element);
const progressBlock = labelled(look, 'Progress', progressGroup.element, 'settings__progress').block;
sliderBlock(look, 'timeScale', {
  min: 70,
  max: 130,
  step: 5,
  text: (v) => `Digit size: ${v}%`,
  ariaLabel: 'Digit size',
  live: (v) => [document, pip.window()?.document].forEach((d) => d?.documentElement.style.setProperty('--time-scale', String(v / 100))),
});

// Night light
const nightSec = section('Night light');
switchRow(nightSec, 'Turn on at night', 'nightLight', 'A dim, warm dark theme at night, whatever the theme above');
const hourText = (h) => `${String(h).padStart(2, '0')}:00`;
const nightFrom = sliderBlock(nightSec, 'nightFrom', { min: 0, max: 23, text: (v) => `From ${hourText(v)}`, ariaLabel: 'Night light starts at' });
const nightTo = sliderBlock(nightSec, 'nightTo', { min: 0, max: 23, text: (v) => `Until ${hourText(v)}`, ariaLabel: 'Night light ends at' });

// Focus
const focusSec = section('Focus');
sliderBlock(focusSec, 'focusMinutes', { min: 5, max: 90, step: 5, text: (v) => `Focus: ${v} min`, ariaLabel: 'Focus length' });
sliderBlock(focusSec, 'shortMinutes', { min: 1, max: 30, text: (v) => `Short break: ${v} min`, ariaLabel: 'Short break length' });
sliderBlock(focusSec, 'longMinutes', { min: 5, max: 60, step: 5, text: (v) => `Long break: ${v} min`, ariaLabel: 'Long break length' });
sliderBlock(focusSec, 'cycleSessions', {
  min: 2,
  max: 8,
  text: (v) => `Long break after ${v} sessions`,
  ariaLabel: 'Focus sessions before a long break',
});
switchRow(focusSec, 'Start the next phase by itself', 'autoStart', 'Plays the sound once and carries on; no alarm to stop');

// Alarm
const alarmSec = section('Alarm');
const soundGroup = choiceGroup(
  'Sound',
  'alarmSound',
  sound.SOUNDS.map((o) => ({ text: o.text === 'Soft beep' ? 'Beep' : o.text, value: o.value })),
  (v) => sound.playOnce(v, { volume: settings.alarmVolume, audio: els.alarmAudio }),
);
labelled(alarmSec, 'Sound', soundGroup.element);
sliderBlock(alarmSec, 'alarmVolume', { min: 0, max: 100, step: 5, text: (v) => `Volume: ${v}%`, ariaLabel: 'Alarm volume' });
switchRow(alarmSec, 'Fade in', 'alarmFade', 'Starts quiet and rises over 10 seconds. Stops by itself after a minute');

// Clock
const clockSec = section('Clock');
const faceGroup = choiceGroup('Face', 'clockFace', [
  { text: 'Digital', value: 'digital' },
  { text: 'Analog', value: 'analog' },
]);
labelled(clockSec, 'Face', faceGroup.element);
const numbersRow = switchRow(clockSec, 'Numbers on the dial', 'analogNumbers');
switchRow(clockSec, '24-hour time', 'clock24');
switchRow(clockSec, 'Show seconds', 'clockSeconds');
switchRow(clockSec, 'Show date', 'clockDate');
switchRow(clockSec, 'Ticking sound', 'tickSound', 'A soft tick each second. Starts after your first tap or key press');
const tickVolume = sliderBlock(clockSec, 'tickVolume', { min: 5, max: 100, step: 5, text: (v) => `Tick volume: ${v}%`, ariaLabel: 'Tick volume' });

// Pendulum
const pendSec = section('Stopwatch indicator');
switchRow(pendSec, 'Show indicator', 'showPendulum');
const swStyleGroup = choiceGroup('Indicator style', 'swIndicator', [
  { text: 'Pendulum', value: 'pendulum' },
  { text: 'Wave', value: 'wave' },
  { text: 'Dots', value: 'dots' },
  { text: 'Breathe', value: 'breath' },
], null, { fit: true });
const swStyleBlock = labelled(pendSec, 'Style', swStyleGroup.element).block;
const swIdleRow = switchRow(pendSec, 'Keep it in full-screen idle', 'showPendulumIdle', 'Stays visible when the controls hide');

// Display
const dispSec = section('Display');
if ('wakeLock' in navigator) switchRow(dispSec, 'Keep screen awake', 'wakeLock', 'While the app is open and visible');
if (hapticsAvailable && touchOnly.matches) switchRow(dispSec, 'Vibration', 'haptics', 'Light taps when you touch, drag and swipe');
switchRow(dispSec, 'Power save', 'psEnabled', 'Blacks out the screen after a while without input (OLED)');
const psBlock = sliderBlock(dispSec, 'psMinutes', { min: 1, max: 30, text: (v) => `After ${v} min`, ariaLabel: 'Minutes before power save' }).block;
const miniGroup = choiceGroup('Clock in other modes', 'miniClock', [
  { text: 'Off', value: 'off' },
  { text: 'Time', value: 'time' },
  { text: 'Time and date', value: 'datetime' },
], null, { fit: true });
labelled(dispSec, 'Clock in other modes', miniGroup.element);

// Keyboard (devices with a mouse or trackpad)
const keysSec = section('Keyboard');
keysSec.classList.add('settings__keys');
const keysBtn = createButton({ text: 'Shortcuts', variant: 'tonal', size: 's', icon: icon('keyboard') });
keysBtn.on('click', () => openShortcuts());
row(keysSec, 'Keyboard shortcuts', keysBtn.element, 'Press ? at any time');

const ver = document.createElement('div');
ver.className = 'settings__version';
ver.textContent = `Material Timer ${APP_VERSION} · Allo typeface by Josh Puckett (OFL) · Components by material (md3.io)`;
settingsEl.append(ver);

const settingsSheet = createBottomSheet({ variant: 'modal', title: 'Settings', layer: 'top', class: 'app-sheet' });
swipeToClose(settingsSheet, { onThreshold: (past) => past && haptic('tick') });
// On the leading edge, next to the rail's Settings button.
const settingsSide = createSideSheet({
  variant: 'modal',
  position: 'start',
  title: 'Settings',
  width: 380,
  layer: 'top',
  class: 'app-side-sheet',
});

function syncSettingsUI() {
  swatches.querySelectorAll('.swatch').forEach((b) => {
    const sel = b.dataset.hex.toLowerCase() === settings.seed.toLowerCase();
    b.classList.toggle('selected', sel);
    b.setAttribute('aria-checked', String(sel));
  });
  colourBlock.label.textContent = `Colour · ${presetName(settings.seed.toLowerCase())}`;
  psBlock.hidden = !settings.psEnabled;
  nightFrom.block.hidden = nightTo.block.hidden = !settings.nightLight;
  numbersRow.element.hidden = settings.clockFace !== 'analog';
  swStyleBlock.hidden = swIdleRow.element.hidden = !settings.showPendulum;
  tickVolume.block.hidden = !settings.tickSound;
  progressBlock.hidden = isCompact();
  sliders.forEach((sl) => sl.sync());
}

function openSettings() {
  syncSettingsUI();
  if (isCompact()) {
    settingsSheet.setContent(settingsEl);
    settingsSheet.open();
    settingsSheet.expand();
  } else {
    settingsSide.setContent(settingsEl);
    settingsSide.open();
  }
}

// ---------------------------------------------------------------------------
// Full screen (desk / monitor mode): chrome fades while running or in Clock mode
// ---------------------------------------------------------------------------

let cvTimer = null;

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

function updateFsChrome() {
  if (!document.fullscreenElement) return;
  document.body.classList.add('cv');
  clearTimeout(cvTimer);
  if (state.running || state.mode === 'clock') cvTimer = setTimeout(() => document.body.classList.remove('cv'), 4000);
}

document.addEventListener('fullscreenchange', () => {
  const fs = !!document.fullscreenElement;
  document.body.classList.toggle('fs', fs);
  actions.forEach((a) => a.fs && a.fs.setIcon(icon(fs ? 'fullscreen_exit' : 'fullscreen')));
  actions.forEach((a) => a.fs && a.fs.setAriaLabel(fs ? 'Exit full screen' : 'Full screen'));
  if (!fs) document.body.classList.remove('cv');
  else updateFsChrome();
});

document.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && document.fullscreenElement && !document.body.classList.contains('cv')) updateFsChrome();
});
document.body.addEventListener('click', () => {
  if (document.fullscreenElement) updateFsChrome();
});

// ---------------------------------------------------------------------------
// Power save (OLED blackout) and Wake Lock
// ---------------------------------------------------------------------------

let psTimer = null;
let psActive = false;

function wakeUp() {
  if (psActive) {
    document.body.classList.remove('ps-active');
    psActive = false;
    wave.element.classList.remove('paused');
  }
}

function resetIdle() {
  wakeUp();
  clearTimeout(psTimer);
  if (settings.psEnabled) {
    psTimer = setTimeout(() => {
      psActive = true;
      document.body.classList.add('ps-active');
    }, settings.psMinutes * 60000);
  }
}

document.addEventListener(
  'pointerdown',
  (e) => {
    if (psActive) {
      // the first touch only wakes the screen
      e.preventDefault();
      e.stopPropagation();
      resetIdle();
    }
  },
  true,
);
['pointermove', 'keydown', 'wheel'].forEach((ev) => document.addEventListener(ev, resetIdle, { passive: true }));

let wakeLock = null;
async function syncWakeLock() {
  if (!('wakeLock' in navigator)) return;
  if (settings.wakeLock && document.visibilityState === 'visible') {
    if (!wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => (wakeLock = null));
      } catch {
        wakeLock = null;
      }
    }
  } else if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  syncWakeLock();
  syncTicking();
  if (document.visibilityState === 'visible') {
    if (state.running && engine.isCountdown() && Date.now() >= state.endAt) complete();
    else render();
  }
});

// Closing or reloading the tab would lose a running or half-done timer: ask first.
// (Browsers show their own wording, and only once the page has had a click or key.)
window.addEventListener('beforeunload', (e) => {
  if (state.mode === 'clock' || !(state.running || engine.isDirty() || alarmOpen)) return;
  e.preventDefault();
  e.returnValue = '';
});

// ---------------------------------------------------------------------------
// Keyboard shortcuts (? lists them)
// ---------------------------------------------------------------------------

const SHORTCUTS = [
  ['Space', 'Start or pause'],
  ['R', 'Reset'],
  ['N', 'Skip to the next phase (Focus)'],
  ['↑ ↓', 'Focus length ± 5 min'],
  ['T', 'Set a timer'],
  ['1 2 3 4', 'Clock, Focus, Timer, Stopwatch'],
  ['F', 'Full screen'],
  ['P', 'Picture-in-picture'],
  ['C', 'Copy a link to this timer'],
  ['Esc', 'Stop the alarm, close a dialog'],
  ['?', 'This list'],
];

const shortcutsDialog = createDialog({
  title: 'Keyboard shortcuts',
  layer: 'top',
  size: 'small',
  class: 'shortcuts-dialog',
  buttons: [{ text: 'Close', variant: 'text' }],
});
{
  const list = document.createElement('dl');
  list.className = 'shortcuts';
  for (const [keys, what] of SHORTCUTS) {
    const dt = document.createElement('dt');
    dt.innerHTML = keys
      .split(' ')
      .map((k) => `<kbd>${k}</kbd>`)
      .join('');
    const dd = document.createElement('dd');
    dd.textContent = what;
    list.append(dt, dd);
  }
  shortcutsDialog.getContentElement().append(list);
}

function openShortcuts() {
  if (shortcutsDialog.isOpen?.()) return;
  shortcutsDialog.open();
}

function onKey(e) {
  if (keypadOpen()) {
    if (e.key >= '0' && e.key <= '9') {
      if (keypadVal.length < 6) keypadVal += e.key;
      renderKeypad();
      e.preventDefault();
    } else if (e.key === 'Backspace') {
      keypadVal = keypadVal.slice(0, -1);
      renderKeypad();
      e.preventDefault();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commitKeypad();
    }
    return;
  }
  const t = e.target;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (t && (t.closest?.('input, textarea, select, [contenteditable], dialog, .mtrl-bottom-sheet, .mtrl-side-sheet') || t.isContentEditable)) return;
  if (alarmOpen && (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault();
    stopAlarm(true);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === ' ' && !t.closest?.('button')) {
    e.preventDefault();
    toggleRun();
  } else if (k === 'r') doReset();
  else if (k === 'f' && document.fullscreenEnabled) toggleFullscreen();
  else if (k === 'p' && pipAllowed()) pip.toggle().catch(() => {});
  else if (k === 'n') doSkip();
  else if (k === 'c' && engine.isCountdown()) copyLink();
  else if (k === '?') {
    e.preventDefault();
    openShortcuts();
  } else if (k >= '1' && k <= '4' && !e.shiftKey) trySwitchMode(MODES[Number(k) - 1].id);
  else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && state.mode === 'pomodoro') {
    e.preventDefault();
    adjustFocus(e.key === 'ArrowUp' ? 1 : -1);
  } else if (k === 't') {
    e.preventDefault();
    if (state.mode !== 'custom') {
      if (engine.isDirty()) return trySwitchMode('custom');
      executeModeSwitch('custom');
      setTimeout(openTimeEdit, 150);
    } else openTimeEdit();
  }
}
document.addEventListener('keydown', onKey);

// ---------------------------------------------------------------------------
// Picture-in-picture
// ---------------------------------------------------------------------------

const pip = createPiP({
  face: els.face,
  home: els.stage,
  placeholder: els.placeholder,
  snapshot: () => {
    const [time, sub] = timeText();
    return {
      time,
      sub,
      label: engine.modeLabel(),
      progress: engine.progress(),
      running: state.running,
      countdown: engine.isCountdown(),
    };
  },
  actions: {
    play: () => !state.running && startRun(),
    pause: () => state.running && pauseRun(),
    skip: () => doSkip(),
  },
  onChange: (open, win) => {
    document.body.classList.toggle('pip-open', open && !!win);
    if (win) win.addEventListener('keydown', onKey);
    // Smaller controls in the small window.
    const inWin = open && !!win;
    playBtn.setSize(inWin ? 'm' : playSize());
    resetBtn.setSize(inWin ? 's' : 'm');
    skipBtn.setSize(inWin ? 's' : 'm');
    actions.forEach((a) => a.pipBtn && a.pipBtn.setIcon(icon(open ? 'pip_exit' : 'picture_in_picture_alt')));
    pendulum.restart();
    indicators.restart();
    alarmShape.stop();
    if (alarmOpen) alarmShape.start();
    render();
  },
});

const returnBtn = createButton({ text: 'Back to tab', variant: 'tonal', size: 'm', icon: icon('pip_exit') });
returnBtn.on('click', () => pip.close());
$('pip-return-slot').append(returnBtn.element);

// Rail (≥600px) and top bar (compact) each get their own action buttons.
const railActions = makeActions();
const topActions = makeActions();
const actions = [railActions, topActions];
const railFoot = document.createElement('div');
railFoot.className = 'rail-actions';
railFoot.append(...railActions.all.map((b) => b.element));
els.rail.append(rail.element, railFoot);
els.topActions.append(...topActions.all.map((b) => b.element));

// ---------------------------------------------------------------------------
// Settings reactions
// ---------------------------------------------------------------------------

const DURATION_KEYS = new Set(['focusMinutes', 'shortMinutes', 'longMinutes', 'cycleSessions']);
const QUIET_KEYS = new Set(['lastMode', 'recentTimers', 'customSeconds', 'customName', 'tickVolume']);

onChange((key, value) => {
  if (key === 'psEnabled' || key === 'psMinutes') resetIdle();
  if (key === 'wakeLock') syncWakeLock();
  if (key === 'showPendulumIdle') document.body.dataset.pendulumIdle = String(value);
  if (key === 'tickSound' || key === 'tickVolume') {
    sound.unlock(); // the switch itself is a gesture
    syncTicking();
  }
  if (DURATION_KEYS.has(key)) engine.refreshDurations();
  syncSettingsUI();
  if (!QUIET_KEYS.has(key)) render();
});

[shortQuery, tinyQuery].forEach((q) => q.addEventListener('change', () => !pip.window() && playBtn.setSize(playSize())));
compactQuery.addEventListener('change', () => {
  if (!pip.window()) playBtn.setSize(playSize());
  // Move an open settings panel to the right container for the new width.
  if (settingsSheet.isOpen() || settingsSide.isOpen()) {
    settingsSheet.close();
    settingsSide.close();
  }
  syncSettingsUI();
  render();
});

// ---------------------------------------------------------------------------
// PWA: service worker and install prompt
// ---------------------------------------------------------------------------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  installSection.hidden = false;
});
window.addEventListener('appinstalled', () => {
  installSection.hidden = true;
  deferredInstall = null;
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

document.body.dataset.pendulumIdle = String(settings.showPendulumIdle);

// A link (bookmark, shortcut, shared URL) wins over the last mode used. It never
// starts a timer: sound needs a user gesture first.
const fromUrl = readUrl();
if (fromUrl.focus) set('focusMinutes', fromUrl.focus);
if (fromUrl.short) set('shortMinutes', fromUrl.short);
if (fromUrl.long) set('longMinutes', fromUrl.long);
if (fromUrl.sessions) set('cycleSessions', fromUrl.sessions);
if (fromUrl.seconds) setCustom(fromUrl.seconds, fromUrl.name || 'Custom Timer');
else if (fromUrl.name && fromUrl.mode === 'custom') setCustom(state.customDur, fromUrl.name);
engine.refreshDurations();
const firstMode = fromUrl.mode || (MODES.some((m) => m.id === settings.lastMode) ? settings.lastMode : 'clock');
engine.setMode(firstMode);
if (fromUrl.mode) set('lastMode', firstMode);

// Night light and the day's focus count follow the clock, whatever the mode.
setInterval(() => {
  if (syncNight()) render();
  else renderToday();
}, 20000);

// Audio may only start after a gesture: unlock it on the first one.
const unlockAudio = () => {
  sound.unlock();
  ['pointerdown', 'keydown'].forEach((ev) => document.removeEventListener(ev, unlockAudio, true));
};
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, unlockAudio, true));

// The colour split over the fill depends on the layout.
new ResizeObserver(() => followFill()).observe(els.face);
syncSettingsUI();
render();
resetIdle();
syncWakeLock();
document.body.classList.add('ready');

// For automated checks only: read-only view of the state.
window.__mt = { state, engine, settings, pip, sound: sound.debug, night: isNight, indicator: indicators.debug };
