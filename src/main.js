// Material Timer: a Material 3 Expressive desk clock, Pomodoro timer, countdown and
// stopwatch. Components are @m3e/web web components (m3e.js); the face can move into a
// Document Picture-in-Picture window with its components, styles and listeners.

import './shady.js'; // first: makes Lit write <style> tags, so components work in PiP
import './m3e.js';
import { M3eSnackbar } from '@m3e/web/snackbar';
import './styles/app.css';

import { icon, installSprite } from './icons.js';
import { settings, set, onChange } from './settings.js';
import { applyTheme, PRESET_SEEDS, presetName, syncNight, isNight, setChromeColor } from './theme.js';
import * as engine from './engine.js';
import { createPendulum, pendulumMarkup } from './pendulum.js';
import { createIndicators, INDICATORS } from './indicators.js';
import { haptic, alarmBuzz, hapticsAvailable } from './haptics.js';
import { createPiP } from './pip.js';
import * as sound from './sound.js';
import { readUrl, queryFor, writeUrl, linkFor, durationLabel } from './url.js';
import { drawFavicon, clearFavicon } from './favicon.js';
import { createAnalog } from './analog.js';
import { createDigits } from './digits.js';
import * as hist from './history.js'; // not `history`: that is window.history
import * as backup from './backup.js';
import { createInsights } from './insights.js';
import { h, iconEl, iconButton, button, choiceGroup, reveal, SPRING, springPeak, reducedMotion, fadeIn, fadeThrough, dragDismiss, springRadius, morphTarget, flip, ghost, FADE_THROUGH } from './ui.js';

const APP_VERSION = __APP_VERSION__;
const { state } = engine;
const $ = (id) => document.getElementById(id);
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
// Phones and tablets: no picture-in-picture there (the OS has its own app switching).
const touchOnly = matchMedia('(hover: none) and (pointer: coarse)');
const pipAllowed = () => !!pip.supported && !touchOnly.matches;

// The last kind of input, so a click can open the right time entry: the keypad
// sheet for touch, typing in place for a mouse, pen or keyboard.
let lastInput = 'mouse';
// Listened for on the page and on the PiP window's document, where the face may be.
let pointerHeld = false; // a press is down: what it lands on isn't known until release
function trackInput(doc) {
  doc.addEventListener('pointerdown', (e) => ((lastInput = e.pointerType || 'mouse'), (pointerHeld = true)), true);
  ['pointerup', 'pointercancel'].forEach((ev) => doc.addEventListener(ev, () => (pointerHeld = false), true));
  doc.addEventListener('keydown', () => (lastInput = 'keyboard'), true);
}
trackInput(document);

// Window size classes (M3): compact < 600dp. Compact windows always use the fill.
const compactQuery = matchMedia('(max-width: 599.98px)');
const isCompact = () => compactQuery.matches;
const shortQuery = matchMedia('(max-height: 820px)');
const tinyQuery = matchMedia('(max-height: 440px)');
const playSize = () => (tinyQuery.matches ? 'medium' : isCompact() || shortQuery.matches ? 'large' : 'extra-large');

const MODES = [
  { id: 'clock', label: 'Clock', icon: 'schedule' },
  { id: 'pomodoro', label: 'Focus', icon: 'timer' },
  { id: 'custom', label: 'Timer', icon: 'hourglass_top' },
  { id: 'stopwatch', label: 'Stopwatch', icon: 'avg_pace' },
];

const els = {
  app: $('app'),
  rail: $('rail'),
  topBar: $('top-bar'),
  bottomNav: $('bottom-nav'),
  topActions: $('top-actions'),
  stage: $('stage'),
  face: $('face'),
  inner: $('face-inner'),
  faceTop: $('face-top'),
  faceBottom: $('face-bottom'),
  faceMid: $('face-mid'),
  fill: $('progress-fill'),
  chipSlot: $('mode-chip-slot'),
  sessions: $('sessions'),
  laps: $('laps'),
  timerCards: $('timer-cards'),
  timerStrip: $('timer-strip'),
  today: $('today'),
  analogSlot: $('analog-slot'),
  presets: $('presets'),
  pendulum: $('sw-pendulum'),
  swInd: $('sw-ind'),
  time: $('time'),
  tMove: document.querySelector('#time .t-move'),
  tWrap: document.querySelector('#time .t-wrap'),
  tOver: document.querySelector('#time .t-over'),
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

const digits = createDigits([els.tWrap, els.tOver]);

// ---------------------------------------------------------------------------
// Mode chip, link, analog face, session dots, quick timers, indicators
// ---------------------------------------------------------------------------

const modeDot = h('span', { class: 'mode-dot', slot: 'icon', 'aria-hidden': 'true' });
const modeCup = iconEl('coffee', 'icon');
modeCup.classList.add('mode-cup');
const modeLabelEl = h('span', { class: 'mode-label' }, 'Focus');
const modeChip = h('m3e-assist-chip', { class: 'mode-chip' }, modeDot, modeCup, modeLabelEl);
modeChip.addEventListener('click', () => {
  if (state.mode === 'custom' && !state.running) openRename();
  else if (state.mode === 'pomodoro' && !state.isBreak) openIntention();
});

// Copy a link to this exact timer (also what Ctrl/Cmd+D bookmarks: the URL is kept current).
const linkBtn = iconButton('link', 'Copy link to this timer', { size: 'extra-small', title: 'Copy link (C)', class: 'link-btn', onClick: () => copyLink() });
els.chipSlot.append(modeChip, linkBtn);

// Analog clock face (Settings → Clock → Face).
const analog = createAnalog({ onGrab: () => haptic('tick'), onStep: () => haptic('tick'), onLand: () => haptic('tick') });
els.analogSlot.append(analog.element);

// Session dots: one per focus session in a cycle (Settings → Focus).
function buildSessionDots() {
  els.sessions.replaceChildren(...Array.from({ length: settings.cycleSessions }, () => h('span', { class: 'sdot' })));
}
buildSessionDots();

// Quick timers: presets, the last three custom timers, and the keypad.
const PRESET_SECONDS = [60, 180, 300, 600, 900, 1800];

// Quick timers: one tonal Presets button under the time opens an M3 menu with the
// presets, the last three timers and Custom…. (A row of chips grew to two or more
// lines and crowded the face.) Each item starts its timer, as the chips did.
const presetsMenu = h('m3e-menu', { id: 'presets-menu', class: 'presets-menu', 'position-y': 'below' });
const presetsBtn = button('Presets', { variant: 'tonal', size: 'small', iconName: 'timer', class: 'presets-btn' });
presetsBtn.append(iconEl('arrow_drop_down', 'trailing-icon'));
presetsBtn.append(h('m3e-menu-trigger', { for: 'presets-menu' }));
presetsBtn.setAttribute('aria-label', 'Presets: start a quick timer');
presetsBtn.addEventListener('click', () => haptic('tap'));
els.presets.append(presetsBtn);
document.body.append(presetsMenu);

function presetItem(label, onClick, iconName, ariaLabel) {
  const it = h('m3e-menu-item', { 'aria-label': ariaLabel || label }, iconName ? iconEl(iconName, 'icon') : null, label);
  it.addEventListener('click', () => {
    haptic('tap');
    presetsMenu.hide(); // m3e leaves the menu open after a plain item
    onClick();
  });
  return it;
}

function buildPresets() {
  const recents = (settings.recentTimers || []).filter((r) => r && r.s > 0);
  presetsMenu.replaceChildren(
    ...PRESET_SECONDS.map((sec) => presetItem(`${sec / 60} min`, () => quickStart(sec, plainName()), null, `Start a ${sec / 60} minute timer`)),
    ...(recents.length ? [h('m3e-divider')] : []),
    ...recents.map((r) => {
      const named = r.name && r.name !== 'Custom Timer';
      const label = named ? `${r.name} · ${durationLabel(r.s)}` : durationLabel(r.s);
      return presetItem(label, () => quickStart(r.s, named ? r.name : plainName()), 'history', `Start ${label} again`);
    }),
    h('m3e-divider'),
    presetItem('Custom…', () => openTimeEntry(), 'edit', 'Set a custom time'),
  );
}

/** A preset without a name: back to "Custom Timer", but with several timers each keeps its own. */
const plainName = () => (state.timers.length ? state.customName : 'Custom Timer');

function quickStart(secs, name) {
  if (timeEdit.open) return fillEditor(secs, name);
  if (state.running) engine.pause();
  stopAlarm(false);
  setCustom(secs, name);
  springFill();
  startRun();
}

/** While a timer is set or made, a preset fills the editor instead of starting (a named one, its name too). */
function fillEditor(secs, name) {
  setField(0, Math.floor(secs / 3600));
  setField(1, Math.floor((secs % 3600) / 60));
  setField(2, secs % 60);
  if (name && name !== plainName()) nameBox.input.value = name;
  updateCards();
  timerWindow().setTimeout(() => focusField(0), 0);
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

// Today's focus, from the history store (Insights): completed Focus phases and minutes.
// v3.1 kept it in the `stats` setting; that moves into the history once.
hist.importToday(settings.stats);

function renderToday() {
  const key = hist.dayKey();
  const n = hist.sessionsOn(key);
  const mins = Math.floor(hist.secondsOn(key, 'focus') / 60);
  const hrs = Math.floor(mins / 60);
  const m = mins % 60;
  const time = [hrs && `${hrs} h`, (m || !hrs) && `${m} min`].filter(Boolean).join(' ');
  els.today.textContent = n ? `Today: ${n} ${n === 1 ? 'session' : 'sessions'} · ${time}` : '';
}

/**
 * Tells the history what runs now (Focus phases, timers, the stopwatch; not breaks).
 * Timers running side by side count once, as time with a timer running.
 */
function trackHistory() {
  const m = state.mode;
  if (m === 'custom') {
    const others = engine.otherTimers().filter((t) => t.running);
    if (!state.running && !others.length) return hist.track(null);
    const label = state.running ? state.customName : others[0].name;
    const until = Math.max(state.running ? state.endAt : 0, ...others.map((t) => t.endAt));
    return hist.track('timer', { label, until });
  }
  const kind = !state.running ? null : m === 'pomodoro' ? (state.isBreak ? null : 'focus') : m === 'stopwatch' ? 'stopwatch' : null;
  const intent = kind === 'focus' ? settings.intention || '' : '';
  hist.track(kind, { label: intent, intent, until: kind === 'focus' ? state.endAt : Infinity });
}

// Stopwatch indicator: the pendulum, or one of the others (indicators.js).
const swKind = () => (INDICATORS.includes(settings.swIndicator) ? settings.swIndicator : 'pendulum');
const swShown = () => settings.swIndicatorOn && state.mode === 'stopwatch';
els.pendulum.innerHTML = pendulumMarkup();
const pendulum = createPendulum(
  els.pendulum,
  () => swShown() && swKind() === 'pendulum' && state.running && !psActive,
  () => engine.stopwatchMs(),
);
const indicators = createIndicators(els.swInd, {
  kind: swKind,
  visible: () => swShown() && swKind() !== 'pendulum',
  running: () => state.running,
  elapsedMs: () => engine.stopwatchMs(),
  paused: () => psActive,
});

// The wavy progress bar (Settings → Progress → Wavy bar, ≥600px).
const wave = h('m3e-linear-progress-indicator', { variant: 'wavy', max: 100, value: 0, 'aria-label': 'Timer progress', class: 'wave-bar' });
els.waveSlot.append(wave);
const setWave = (v) => {
  wave.value = Math.round(v * 10) / 10;
};

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const resetBtn = iconButton('replay', 'Reset', { variant: 'tonal', size: 'medium', class: 'ctl-side' });
const playBtn = iconButton('play_arrow-fill', 'Start', { variant: 'filled', size: playSize(), width: 'wide', shape: 'rounded', class: 'play-btn' });
const skipBtn = iconButton('skip_next-fill', 'Skip to next phase', { variant: 'tonal', size: 'medium', class: 'ctl-side' });
// Stopwatch: Lap takes the skip button's place (enabled while running).
const lapBtn = iconButton('flag', 'Lap', { variant: 'tonal', size: 'medium', class: 'ctl-side', title: 'Lap (L)' });
// Timer: Add timer takes it (several timers; up to engine.MAX_TIMERS).
const addTimerBtn = iconButton('add', 'Add a timer', { variant: 'tonal', size: 'medium', class: 'ctl-side add-timer', title: 'Add a timer (A)' });
els.controls.append(resetBtn, playBtn, skipBtn, lapBtn, addTimerBtn);
lapBtn.addEventListener('click', () => doLap());
addTimerBtn.addEventListener('click', () => doAddTimer());

const decBtn = iconButton('remove', 'Shorter focus', { variant: 'tonal', size: 'small' });
const incBtn = iconButton('add', 'Longer focus', { variant: 'tonal', size: 'small' });
$('dec-slot').replaceWith(decBtn);
$('inc-slot').replaceWith(incBtn);

resetBtn.addEventListener('click', () => {
  // Editing (or making) a timer: Reset is Cancel, Play is Done.
  if (timeEdit.open) {
    haptic('tap');
    return closeTimeEdit();
  }
  haptic('heavy');
  doReset();
});
playBtn.addEventListener('click', () => {
  if (timeEdit.open) return commitTimeEdit();
  haptic('confirm');
  toggleRun();
});
// While editing, a press on Cancel or Done keeps the focus (and its highlight) in the
// field until the click acts: focus leaving the editor would close it first.
for (const b of [resetBtn, playBtn]) b.addEventListener('pointerdown', (e) => timeEdit.open && e.preventDefault());

// The play button is an M3 toggle: round while idle or paused, square while running
// (selected). Its round radius is exactly half its height (toward 9999px a morph is a
// snap at the end), its corners always spring (springRadius), and a press heads
// straight for the shape the click will give it (syncPlayShape).
springRadius(playBtn);
let playRound = '9999px';
new ResizeObserver(() => {
  playRound = `${playBtn.offsetHeight / 2}px`;
  for (const size of ['', 'extra-small-', 'small-', 'medium-', 'large-', 'extra-large-']) playBtn.style.setProperty(`--m3e-icon-button-${size}shape-round`, playRound);
  syncPlayShape();
}).observe(playBtn);
// m3e's square corner per icon-button size (its tokens).
const PLAY_SQUARE = { 'extra-small': 'var(--shape-md)', small: 'var(--shape-md)', medium: 'var(--shape-lg)', large: 'var(--shape-xl)', 'extra-large': 'var(--shape-xl)' };
function syncPlayShape() {
  const square = state.running && !timeEdit.open; // Done is an action, not the running toggle
  playBtn.setAttribute('shape', square ? 'square' : 'rounded');
  // Running, a click pauses (round); otherwise it starts (square). Done keeps its
  // shape: the editor closes, nothing starts. (morphTarget waits for the press to end.)
  morphTarget(playBtn, square || timeEdit.open ? playRound : PLAY_SQUARE[playBtn.getAttribute('size')] || 'var(--shape-xl)');
}
skipBtn.addEventListener('click', () => {
  haptic('heavy');
  doSkip();
});
function adjustFocus(delta) {
  const minutes = engine.adjustFocus(delta);
  if (!minutes) return;
  haptic('tick');
  set('focusMinutes', minutes); // persists it and re-renders
}
decBtn.addEventListener('click', () => adjustFocus(-1));
incBtn.addEventListener('click', () => adjustFocus(1));

// ---------------------------------------------------------------------------
// Navigation: rail (≥600px) and navigation bar (compact)
// ---------------------------------------------------------------------------

function navItems() {
  return MODES.map((m) => {
    const item = h('m3e-nav-item', { 'data-mode': m.id }, iconEl(m.icon, 'icon'), iconEl(`${m.icon}-fill`, 'selected-icon'), m.label);
    // The bar selects the item itself; render() puts it back if the switch is refused.
    item.addEventListener('click', () => {
      closeInsights();
      trySwitchMode(m.id);
    });
    return item;
  }).concat(insightsNavItem());
}
function insightsNavItem() {
  const item = h('m3e-nav-item', { 'data-mode': 'insights' }, iconEl('bar_chart', 'icon'), iconEl('bar_chart-fill', 'selected-icon'), 'Insights');
  item.addEventListener('click', () => openInsights());
  return item;
}
let insightsOn = false; // Insights covers the face (openInsights)
const rail = h('m3e-nav-rail', { 'aria-label': 'Modes' }, ...navItems());
const bottomNav = h('m3e-nav-bar', { mode: 'compact', 'aria-label': 'Modes' }, ...navItems());
els.bottomNav.append(bottomNav);

// The phone bar shows every destination's label, as M3 asks (1–2 words each).

function setNavActive(nav, mode) {
  nav.querySelectorAll('m3e-nav-item').forEach((it) => {
    const on = it.dataset.mode === mode;
    if (it.selected !== on) it.selected = on;
  });
}

function makeActions() {
  const fs = document.fullscreenEnabled
    ? iconButton('fullscreen', 'Full screen', {
        title: 'Full screen (F)',
        onClick: () => {
          haptic('tap');
          toggleFullscreen();
        },
      })
    : null;
  const pipBtn = pipAllowed()
    ? iconButton('picture_in_picture_alt', 'Picture-in-picture', {
        title: 'Picture-in-picture (P)',
        onClick: () => {
          haptic('tap');
          pip.toggle().catch(() => {});
        },
      })
    : null;
  const settingsBtn = iconButton('settings', 'Settings', {
    title: 'Settings',
    onClick: () => {
      haptic('tap');
      openSettings();
    },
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
  const date = withDate ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(d) : '';
  return { hm, secs, period, date };
}

function timeText(now = Date.now()) {
  if (state.mode === 'clock') {
    const c = clockParts(now);
    return [c.hm + (c.secs ? `:${c.secs}` : '') + (c.period ? ` ${c.period}` : ''), c.date];
  }
  if (state.mode === 'stopwatch') return [engine.fmt(Math.floor(engine.stopwatchMs(now) / 1000)), ''];
  // A faint pencil beside the time says it can be changed (CSS, #time.clickable);
  // the keys are spelled out only while editing.
  const hint = state.mode !== 'custom' || !timeEdit.open ? '' : adding() ? 'Enter to add · Esc to cancel' : 'Enter to set · Esc to cancel';
  return [engine.fmt(engine.remainingSeconds(now)), hint];
}

// Which way the digits roll: down as a countdown runs, up as a count-up runs, and
// by the change's sign otherwise (reset, ± focus).
let lastShown = { mode: null, value: null };
const toSeconds = (t) => t.split(':').reduce((a, p) => a * 60 + (parseInt(p, 10) || 0), 0);

function renderTime(now = Date.now()) {
  const analogOn = state.mode === 'clock' && settings.clockFace === 'analog';
  let segments;
  let label;
  if (state.mode === 'clock') {
    const c = clockParts(now);
    segments = [{ text: c.hm, cls: 't-main' }];
    if (c.secs) segments.push({ text: c.secs, cls: 't-secs' });
    if (c.period) segments.push({ text: c.period, cls: 't-period' });
    label = [c.hm + (c.secs ? `:${c.secs}` : ''), c.period].filter(Boolean).join(' ');
    els.time.classList.remove('long');
    els.subline.textContent = c.date;
    els.subline.classList.remove('hint');
    if (analogOn) analog.set(now, settings.clockSeconds, settings.analogNumbers);
    document.title = 'Material Timer';
  } else {
    const [t, sub] = timeText(now);
    segments = [{ text: t, cls: 't-main' }];
    label = t;
    els.time.classList.toggle('long', t.length > 5 || timeEdit.open);
    els.subline.textContent = sub;
    els.subline.classList.toggle('hint', state.mode === 'custom');
    els.subline.classList.toggle('held', state.mode === 'custom' && state.running && !timeEdit.open);
    document.title = state.running || engine.isDirty() ? `${t} · ${engine.modeLabel()}` : 'Material Timer';
  }
  const value = toSeconds(segments.map((s) => s.text).join(':'));
  let dir = null;
  if (lastShown.mode === state.mode && lastShown.value !== null && value !== lastShown.value) dir = value < lastShown.value ? 'down' : 'up';
  // Clock: 12:59 → 1:00 is still time moving forward.
  if (state.mode === 'clock' && dir) dir = 'up';
  lastShown = { mode: state.mode, value };
  digits.render(segments, dir);
  els.time.setAttribute('aria-label', label);
  renderMiniClock(now);
  const p = engine.progress(now);
  // The fill moves by itself (syncFill); the wavy bar follows it per frame while running.
  if (useWave() && engine.isCountdown() && !state.running) setWave(p * 100);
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
  const date = settings.miniClock === 'datetime' ? new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(now)) : '';
  const text = date ? `${time} · ${date}` : time;
  if (els.miniClock.textContent !== text) els.miniClock.textContent = text;
}

// ---------------------------------------------------------------------------
// Progress fill. A face-sized layer moved up with a transform: while a countdown
// runs, one linear animation carries it to the end, so it moves smoothly by
// sub-pixels on the compositor instead of stepping whole pixels each second. Any
// state change (pause, reset, skip, mode) sets its exact position at that moment.
// ---------------------------------------------------------------------------

let fillSpring = false; // the next syncFill eases to its target with a spring
let fillAnimUntil = 0; // Date.now() until which a spring is moving the fill
let fillTimer = null;
let fillKey = '';
let fillAnim = null;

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
  // At rest the edge sits on a device pixel, so it is crisp and meets the digits'
  // colour split exactly; while running, the animation moves it by sub-pixels.
  const faceH = fill.offsetHeight;
  const dpr = fill.ownerDocument.defaultView.devicePixelRatio || 1;
  const px = faceH ? Math.round((1 - engine.progress(now)) * faceH * dpr) / dpr : 0;
  const at = faceH && !running ? `translateY(${px}px)` : `translateY(${(1 - engine.progress(now)) * 100}%)`;
  const from = fill.ownerDocument.defaultView.getComputedStyle(fill).transform;
  fillAnim?.cancel();
  fillAnim = null;
  fill.style.transform = at;
  if (fillSpring && !reducedMotion() && from !== 'none') {
    fillSpring = false;
    fillAnim = fill.animate([{ transform: from }, { transform: at }], SPRING.slowSpatial);
    fillAnimUntil = now + SPRING.slowSpatial.duration;
    // Then carry on at the timer's pace.
    if (running) fillTimer = setTimeout(syncFill, SPRING.slowSpatial.duration);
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
  const boxes = [els.tMove, els.subline].filter((el) => el.textContent).map((el) => el.getBoundingClientRect());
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
    if (run && useWave()) setWave(engine.progress() * 100);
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
 * fill, they take the fill's on-colour; above it, their own colour. --split is where
 * the fill's top edge crosses each element, from its top. When the edge is wholly
 * below or above an element, --split is a value far outside it, so a box that later
 * grows (a font swap, a size change between modes) can never show a band of the
 * wrong colour. Written only when it changes.
 */
const lastSplit = new WeakMap();
function splitOverFill() {
  const on = els.face.classList.contains('use-fill');
  const fillTop = els.fill.getBoundingClientRect().top;
  for (const el of [els.tMove, els.subline]) {
    let v;
    if (!on) v = '100000px';
    else {
      const r = el.getBoundingClientRect();
      if (fillTop >= r.bottom) v = '100000px';
      else if (fillTop <= r.top) v = '-100000px';
      // On a device pixel: a split between pixels draws a soft or doubled seam.
      else {
        const dpr = el.ownerDocument.defaultView.devicePixelRatio || 1;
        v = `${(Math.round((fillTop - r.top) * dpr) / dpr).toFixed(3)}px`;
      }
    }
    if (lastSplit.get(el) === v) continue;
    lastSplit.set(el, v);
    el.style.setProperty('--split', v);
  }
  controlsOverFill();
}

/**
 * Colour on colour for the controls: a tonal button over the fill would vanish into
 * it (its container is about the fill's tone), so over the fill it takes the fill's
 * on-colour, as the digits do (.over-fill). A button flips when the edge passes its
 * centre; while a countdown runs, one timer waits for the next crossing.
 */
let crossTimer = null;
let crossWin = window;
function controlsOverFill() {
  if (crossTimer) crossWin.clearTimeout(crossTimer);
  crossTimer = null;
  const on = els.face.classList.contains('use-fill');
  const fillTop = els.fill.getBoundingClientRect().top;
  let next = Infinity;
  for (const b of [resetBtn, skipBtn, decBtn, incBtn]) {
    const r = b.getBoundingClientRect();
    const mid = r.top + r.height / 2;
    const over = on && r.height > 0 && fillTop <= mid;
    if (b.classList.contains('over-fill') !== over) b.classList.toggle('over-fill', over);
    if (on && r.height > 0 && !over) next = Math.min(next, fillTop - mid);
  }
  const total = (state.mode === 'pomodoro' ? state.phaseTotal : state.customDur) * 1000;
  const faceH = els.face.getBoundingClientRect().height;
  if (state.running && engine.isCountdown() && next < Infinity && total && faceH) {
    crossWin = timerWindow();
    crossTimer = crossWin.setTimeout(controlsOverFill, Math.max(16, next / (faceH / total)));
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
  trackHistory();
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
    // The bars outside the face follow the phase too (break colours).
    root.dataset.phase = phase;
    syncChromeColor();
  }
  const analogOn = mode === 'clock' && settings.clockFace === 'analog';
  els.face.classList.toggle('analog-on', analogOn);
  els.analogSlot.hidden = !analogOn;

  const focusPhase = mode === 'pomodoro' && !state.isBreak;
  const editing = mode === 'custom' && timeEdit.open;
  const label = focusPhase && settings.intention
      ? `Focus · ${settings.intention}`
      : mode === 'pomodoro' && state.isBreak
        ? `${engine.modeLabel()} · ${durationLabel(state.phaseTotal)}`
        : engine.modeLabel();
  if (modeLabelEl.textContent !== label) modeLabelEl.textContent = label;
  const chipEditable = (mode === 'custom' && !state.running && !editing) || focusPhase;
  modeChip.classList.toggle('editable', chipEditable);
  modeChip.setAttribute('aria-label', mode === 'custom' ? `${state.customName}, rename` : focusPhase ? `${label}, set what you are focusing on` : label);
  // While a timer is set or made, its name is a field in the chip's place.
  els.chipSlot.hidden = mode === 'clock' || mode === 'stopwatch' || editing;
  nameSlot.hidden = !editing;
  els.sessions.hidden = mode !== 'pomodoro';
  renderToday();
  els.today.hidden = mode !== 'pomodoro' || !els.today.textContent;
  els.presets.hidden = mode !== 'custom';
  els.presets.classList.toggle('held', state.running);
  els.presets.inert = state.running;
  els.durRow.hidden = mode !== 'pomodoro';
  els.durRow.classList.toggle('dimmed', state.running);
  els.durLabel.textContent = `${state.focusDur / 60} min`;
  els.controls.hidden = mode === 'clock';
  // Keep the play button centred: the skip slot stays, invisible, outside Focus;
  // in Stopwatch, Lap takes it.
  skipBtn.style.visibility = mode === 'pomodoro' ? '' : 'hidden';
  skipBtn.tabIndex = mode === 'pomodoro' ? 0 : -1;
  skipBtn.hidden = mode === 'stopwatch' || mode === 'custom';
  lapBtn.hidden = mode !== 'stopwatch';
  lapBtn.disabled = !state.running;
  addTimerBtn.hidden = mode !== 'custom';
  addTimerBtn.disabled = state.timers.length >= engine.MAX_TIMERS;
  // One + on screen: while a timer is set or made it fades, keeping its room.
  addTimerBtn.classList.toggle('held', editing);
  addTimerBtn.inert = editing;
  renderLaps();
  renderCards();
  scheduleBackground();
  saveTimers();
  const editable = mode === 'custom' && !state.running;
  els.time.classList.toggle('clickable', editable);
  els.time.title = editable ? 'Change the time' : '';
  els.time.tabIndex = editable ? 0 : -1;
  // Adding a timer edits on the face while its own timer may run underneath.
  if (timeEdit.open && !(adding() ? mode === 'custom' && !alarmOpen : editable)) closeTimeEdit({ quiet: true });
  // Reset does nothing on a fresh start, so it shows disabled there. While editing it is Cancel.
  resetBtn.disabled = !(editing || engine.isDirty() || alarmOpen);
  resetBtn.setIcon(editing ? 'close' : 'replay');
  resetBtn.setLabel(editing ? 'Cancel' : 'Reset');
  els.time.setAttribute('role', mode === 'clock' ? 'text' : 'timer');
  els.pendulum.hidden = !(swShown() && swKind() === 'pendulum');
  els.swInd.hidden = !(swShown() && swKind() !== 'pendulum');
  els.waveSlot.hidden = !(useWave() && countdown);

  playBtn.setIcon(editing ? 'check' : state.running ? 'pause-fill' : 'play_arrow-fill');
  playBtn.setLabel(editing ? (adding() ? 'Done: add the timer' : 'Done: set the time') : state.running ? 'Pause' : 'Start');
  syncPlayShape();

  const cycle = engine.cycleLength();
  if (els.sessions.children.length !== cycle) buildSessionDots();
  // After the last session of a cycle (on its long break) every dot stays filled.
  const cur = state.isBreak && state.sessions > 0 && state.sessions % cycle === 0 ? cycle : state.sessions % cycle;
  els.sessions.querySelectorAll('.sdot').forEach((d, i) => {
    d.classList.toggle('done', i < cur);
    d.classList.toggle('current', i === cur && !state.isBreak);
  });
  els.sessions.setAttribute('aria-label', `Focus session ${Math.min(cur + 1, cycle)} of ${cycle}`);

  setNavActive(rail, insightsOn ? 'insights' : mode);
  setNavActive(bottomNav, insightsOn ? 'insights' : mode);

  writeUrl(currentQuery());
  pendulum.sync();
  indicators.sync();
  syncFill();
  renderTime();
  scheduleTick();
  updateFsChrome();
  syncCalm();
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

function snack(message, { action, onAction, duration = 4000 } = {}) {
  const close = finePointer.matches; // a close button where there is a mouse; touch swipes
  if (action) M3eSnackbar.open(message, action, close, { duration, actionCallback: onAction, closeLabel: 'Dismiss' });
  else M3eSnackbar.open(message, close, { duration, closeLabel: 'Dismiss' });
}

// A snackbar swipes away sideways on touch (as on Android): it follows the finger and
// fades; past a third of its width, or with a fling, it slides off and closes,
// otherwise it springs back. Its own transition is off while it is held.
document.addEventListener('pointerdown', (e) => {
  const sb = e.target.closest?.('m3e-snackbar');
  if (!sb || e.pointerType === 'mouse' || e.button) return;
  dragDismiss(e, sb, {
    threshold: 1 / 3,
    fade: true,
    onStart: () => (sb.style.transition = 'none'),
    onCancel: () => (sb.style.transition = ''),
    onDismiss: () => {
      haptic('tap');
      // m3e removes a closed snackbar on its transitionend: give it its transition back,
      // and remove it here if that never comes (it is already out of sight).
      sb.style.transition = '';
      sb.open = false;
      setTimeout(() => sb.isConnected && !sb.open && sb.remove(), 500);
    },
  });
});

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
  else if (state.running) delay = (state.endAt - now) % 1000 || 1000;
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

// ---------------------------------------------------------------------------
// Stopwatch laps: newest first, lap time and total; the fastest and slowest are
// marked once there are three. The list hangs under the controls, out of the
// layout, so the time and the controls never move; it scrolls in the room left.
// ---------------------------------------------------------------------------

const lapPad = (n) => String(n).padStart(2, '0');
function lapText(ms) {
  const cs = Math.floor(ms / 10);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h ? `${h}:` : ''}${lapPad(m)}:${lapPad(s)}.${lapPad(c)}`;
}

let lapsShown = -1; // laps drawn, so render() only rebuilds when it changes
function renderLaps(fresh = false) {
  const laps = state.mode === 'stopwatch' ? state.laps : [];
  els.laps.hidden = !laps.length;
  if (laps.length === lapsShown) return;
  lapsShown = laps.length;
  const splits = laps.map((t, i) => t - (i ? laps[i - 1] : 0));
  const marked = splits.length >= 3;
  const fastest = marked ? splits.indexOf(Math.min(...splits)) : -1;
  const slowest = marked ? splits.indexOf(Math.max(...splits)) : -1;
  const rows = splits.map((split, i) => {
    const tag = i === fastest ? h('span', { class: 'lap__tag lap__tag--fast' }, 'Fastest') : i === slowest ? h('span', { class: 'lap__tag lap__tag--slow' }, 'Slowest') : null;
    return h(
      'li',
      { class: 'lap', 'aria-label': `Lap ${i + 1}: ${lapText(split)}, total ${lapText(laps[i])}${tag ? `, ${tag.textContent.toLowerCase()}` : ''}` },
      h('span', { class: 'lap__n' }, `Lap ${i + 1}`),
      h('span', { class: 'lap__tagslot' }, tag || ''),
      h('span', { class: 'lap__time' }, lapText(split)),
      h('span', { class: 'lap__total' }, lapText(laps[i])),
    );
  });
  els.laps.replaceChildren(...rows.reverse());
  layoutLaps();
  const first = els.laps.firstElementChild;
  if (fresh && first && !reducedMotion()) {
    first.animate([{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], SPRING.defaultSpatial);
    els.laps.scrollTop = 0;
  }
}

/** The list may use the room between the controls and the face's bottom edge. */
function layoutLaps() {
  if (els.laps.hidden) return;
  const inner = els.inner;
  const bottom = inner.getBoundingClientRect().bottom - parseFloat(inner.ownerDocument.defaultView.getComputedStyle(inner).paddingBottom);
  els.laps.style.maxHeight = `${Math.max(0, Math.floor(bottom - els.laps.getBoundingClientRect().top))}px`;
}

function doLap() {
  if (!engine.lap()) return;
  haptic('tap');
  renderLaps(true);
}

// ---------------------------------------------------------------------------
// Several timers. One timer until Add timer is pressed; then a row of cards under
// the controls, one per timer: tap a card to put it on the face, its ring button
// starts or pauses it where it is, × (or a swipe up) removes it. Each runs on its
// own; when one on a card ends, it takes the face and rings there. The list is kept
// in localStorage (mtTimers), so running timers carry on after a reload.
// ---------------------------------------------------------------------------

const TIMERS_KEY = 'mtTimers';
let savedTimers = '';
let leaving = false; // an import (or its undo) is written: nothing more is saved before the reload
function saveTimers() {
  if (state.mode !== 'custom' || leaving) return;
  let data = engine.timersData();
  // A timer being made is not kept until Done: a reload brings back the list before it.
  if (timeEdit.draftId) {
    const timers = data.timers.filter((t) => t.id !== timeEdit.draftId);
    data = timers.length > 1 ? { activeId: timeEdit.prevId, timers } : { activeId: 0, timers: timers.map((t) => ({ ...t, id: 0 })) };
  }
  const json = JSON.stringify(data);
  if (json === savedTimers) return;
  savedTimers = json;
  try {
    localStorage.setItem(TIMERS_KEY, json);
  } catch {}
}

function nextTimerName() {
  const names = new Set([state.customName, ...state.timers.map((t) => t.name)]);
  let n = Math.max(2, state.timers.length + 1);
  while (names.has(`Timer ${n}`)) n++;
  return `Timer ${n}`;
}

function afterTimerSwap() {
  digits.reset(); // a different timer: its time appears, it doesn't roll
  springFill();
  scheduleCompletion();
  render();
}

/**
 * Add timer: the same way of setting a time as changing the face's timer (the keypad
 * on touch, the editor in place otherwise). The new timer takes the face, the old one
 * goes into its card and keeps running, and Done leaves the new one paused.
 */
function doAddTimer() {
  if (state.mode !== 'custom' || alarmOpen || state.timers.length >= engine.MAX_TIMERS) return;
  if (adding()) return commitTimeEdit();
  if (timeEdit.open) closeTimeEdit({ quiet: true });
  haptic('tap');
  openTimeEntry({ add: true });
}

/**
 * From the keypad: a timer of `secs` named `name` takes the face. The old one flies
 * into its card (running or not) while the typed digits fly to the face.
 */
function addTimerOf(secs, name, sources = []) {
  if (state.timers.length >= engine.MAX_TIMERS) return;
  const prevName = state.customName;
  const prevRunning = state.running;
  const motion = !reducedMotion() && !pip.window();
  const gTime = motion ? ghost(els.tWrap) : null;
  const title = visibleEl(els.chipSlot);
  const gTitle = motion && title ? ghost(title) : null;
  const madeList = !state.timers.length;
  const prevId = madeList ? 1 : state.activeId;
  engine.addTimer(name, secs, { show: true });
  digits.reset();
  springFill();
  scheduleCompletion();
  render();
  const parts = motion ? cardParts(prevId) : null;
  if (gTime) flyInto(gTime, parts?.time);
  if (gTitle) flyInto(gTitle, parts?.name);
  if (motion && title) appear(els.chipSlot);
  if (madeList) stripEnter();
  flyDigits(sources);
  requestAnimationFrame(() => revealCard(state.activeId));
  snack(`${name} is ready · ${prevName} ${prevRunning ? 'keeps running' : 'is paused'} on its card`);
}

function showTimer(id) {
  if (id === state.activeId || alarmOpen) return;
  if (timeEdit.open) closeTimeEdit({ quiet: true });
  haptic('tap');
  engine.activateTimer(id);
  afterTimerSwap();
}

function toggleCardTimer(id) {
  if (id === state.activeId) return timeEdit.open ? undefined : toggleRun();
  haptic('tap');
  engine.toggleTimer(id);
  if (engine.otherTimers().some((t) => t.running)) askNotificationPermission();
  render();
}

/** Removes a timer (with Undo). False if it can't go now: its alarm is ringing. */
function removeCardTimer(id) {
  const t = state.timers.find((x) => x.id === id);
  if (!t || (alarmOpen && id === state.activeId)) return false;
  // The new timer's own card: its × is Cancel.
  if (id === timeEdit.draftId) {
    haptic('tap');
    closeTimeEdit();
    return true;
  }
  if (timeEdit.open) closeTimeEdit({ quiet: true });
  const name = id === state.activeId ? state.customName : t.name;
  const before = engine.timersData();
  haptic('tap');
  engine.removeTimer(id);
  afterTimerSwap();
  snack(`Removed ${name}`, {
    action: 'Undo',
    duration: 6000,
    onAction: () => {
      if (state.mode !== 'custom') return;
      engine.loadTimers(before, { resume: true });
      afterTimerSwap();
    },
  });
  return true;
}

// Card timers that run out: one setTimeout each, straight to its end.
let bgTimeouts = [];
let bgKey = '';
function scheduleBackground() {
  const running = state.mode === 'custom' && !alarmOpen ? engine.otherTimers().filter((t) => t.running) : [];
  const key = running.map((t) => `${t.id}:${t.endAt}`).join();
  if (key === bgKey) return;
  bgKey = key;
  bgTimeouts.forEach(clearTimeout);
  const now = Date.now();
  bgTimeouts = running.map((t) => setTimeout(() => cardTimerDone(t.id), Math.max(0, t.endAt - now)));
}

function cardTimerDone(id) {
  bgKey = '';
  const t = state.timers.find((x) => x.id === id);
  if (!t || !t.running || state.mode !== 'custom' || alarmOpen || id === state.activeId) return scheduleBackground();
  if (Date.now() < t.endAt - 20) return scheduleBackground();
  if (timeEdit.open) closeTimeEdit({ quiet: true });
  engine.activateTimer(id); // the one that ended takes the face; the face's goes to its card
  digits.reset();
  springFill();
  complete();
}

// ---- the cards

const RING_R = 19;
const RING_C = 2 * Math.PI * RING_R;
const cardEls = new Map(); // id → { card, name, time, prog, play, last }
let cardIds = '';
let cardTicker = null;

function buildCard(id) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ring = document.createElementNS(svgNS, 'svg');
  ring.setAttribute('viewBox', '0 0 44 44');
  ring.setAttribute('class', 'tcard__ring');
  ring.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(svgNS, 'circle');
  const prog = document.createElementNS(svgNS, 'circle');
  for (const c of [track, prog]) {
    c.setAttribute('cx', 22);
    c.setAttribute('cy', 22);
    c.setAttribute('r', RING_R);
  }
  track.setAttribute('class', 'tcard__track');
  prog.setAttribute('class', 'tcard__prog');
  prog.setAttribute('stroke-dasharray', RING_C.toFixed(2));
  ring.append(track, prog);
  const play = iconButton('play_arrow-fill', 'Start', { size: 'small', class: 'tcard__play' });
  play.addEventListener('click', () => toggleCardTimer(id));
  const name = h('span', { class: 'tcard__name' });
  const time = h('span', { class: 'tcard__time' });
  // A timer being made says so in its dial, where its play button would be (it has
  // nothing to play yet, and Cancel is on the face, so it has no × either).
  const badge = h('span', { class: 'tcard__new', 'aria-hidden': 'true' }, 'New');
  const main = h('button', { type: 'button', class: 'tcard__main' }, name, time);
  main.addEventListener('click', () => showTimer(id));
  // A compact close (24px, as on an M3 input chip) so the name has room; its touch
  // target is 48px through ::before.
  const close = h('button', { type: 'button', class: 'tcard__close', 'aria-label': 'Remove timer' }, iconEl('close'));
  close.addEventListener('click', () => removeCardTimer(id));
  const card = h('div', { class: 'tcard', role: 'listitem', 'data-id': id }, h('span', { class: 'tcard__dial' }, ring, play, badge), main, close);
  swipeToRemove(card, id);
  return { card, name, time, prog, play, main, last: '' };
}

/** A card swiped up (touch) flies off and is removed; short of that it springs back. */
function swipeToRemove(card, id) {
  card.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.button) return;
    dragDismiss(e, card, {
      axis: 'up',
      threshold: 0.6,
      fade: true,
      onDismiss: (a) => {
        if (removeCardTimer(id)) return;
        // Refused (its alarm is ringing): back in place.
        a.cancel();
        card.style.translate = '';
        card.style.opacity = '';
      },
    });
  });
}

// The row scrolls sideways like an M3 carousel: cards have a fixed width, so the
// next one peeks at the edge, and a fade (plus, with a mouse, a chevron) shows on
// each side that has more. The face timer's card is scrolled into view.
const stripPrev = iconButton('chevron_left', 'Earlier timers', { variant: 'tonal', size: 'extra-small', class: 'strip-nav strip-prev' });
const stripNext = iconButton('chevron_right', 'Later timers', { variant: 'tonal', size: 'extra-small', class: 'strip-nav strip-next' });
for (const [b, dir] of [[stripPrev, -1], [stripNext, 1]]) {
  b.tabIndex = -1; // the cards themselves are in the tab order
  b.addEventListener('click', () => {
    haptic('tap');
    els.timerCards.scrollBy({ left: dir * 160, behavior: reducedMotion() ? 'auto' : 'smooth' });
  });
}
els.timerStrip.append(stripPrev, stripNext);

function stripEdges() {
  const s = els.timerCards;
  const start = s.scrollLeft > 2;
  const end = s.scrollLeft + s.clientWidth < s.scrollWidth - 2;
  els.timerStrip.classList.toggle('more-start', start);
  els.timerStrip.classList.toggle('more-end', end);
}
els.timerCards.addEventListener('scroll', stripEdges, { passive: true });
new ResizeObserver(stripEdges).observe(els.timerCards);

/** Scrolls a card fully into the row's view (without scrolling anything else). */
function revealCard(id, smooth = !reducedMotion()) {
  const s = els.timerCards;
  const card = s.querySelector(`.tcard[data-id="${id}"]`);
  if (!card) return;
  const pad = parseFloat(getComputedStyle(s).paddingLeft) || 0;
  const left = card.offsetLeft - pad;
  const right = card.offsetLeft + card.offsetWidth + pad - s.clientWidth;
  const to = s.scrollLeft > left ? left : s.scrollLeft < right ? right : null;
  if (to !== null) s.scrollTo({ left: to, behavior: smooth ? 'smooth' : 'auto' });
}

/**
 * The strip's room: --strip-h (the cards' row) sizes the room the face keeps for it,
 * and --snack-lift puts a snackbar 16px above it while it shows (snackbars sat on the
 * cards). Measured once the layout has settled: the groups glide after a change.
 */
let stripMeasure = 0;
function measureStrip() {
  const root = document.documentElement;
  if (els.timerStrip.hidden || pip.window()) return root.style.removeProperty('--snack-lift');
  const h = els.timerCards.offsetHeight;
  if (h) root.style.setProperty('--strip-h', `${h}px`);
  const top = els.timerStrip.getBoundingClientRect().top;
  root.style.setProperty('--snack-lift', `${Math.max(0, Math.round(window.innerHeight - top + 16))}px`);
}
function syncStripRoom() {
  requestAnimationFrame(measureStrip);
  clearTimeout(stripMeasure);
  stripMeasure = setTimeout(measureStrip, SPRING.defaultSpatial.duration + 50);
}
new ResizeObserver(syncStripRoom).observe(els.timerCards);
window.addEventListener('resize', syncStripRoom);

let shownActive = 0;
let stripWasShown = false;
function renderCards() {
  const show = state.mode === 'custom' && state.timers.length > 1;
  els.timerStrip.hidden = !show;
  els.face.classList.toggle('cards-on', show);
  if (show !== stripWasShown) {
    stripWasShown = show;
    syncStripRoom();
  }
  if (!show) {
    clearInterval(cardTicker);
    cardTicker = null;
    return;
  }
  const ids = state.timers.map((t) => t.id).join();
  if (ids !== cardIds) {
    cardIds = ids;
    const keep = new Map();
    for (const t of state.timers) keep.set(t.id, cardEls.get(t.id) || buildCard(t.id));
    const added = [...keep.keys()].filter((id) => !cardEls.has(id));
    cardEls.clear();
    keep.forEach((v, k) => cardEls.set(k, v));
    els.timerCards.replaceChildren(...[...keep.values()].map((c) => c.card));
    if (!reducedMotion()) for (const id of added) keep.get(id).card.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], SPRING.fastSpatial);
  }
  updateCards();
  stripEdges();
  if (state.activeId !== shownActive) {
    shownActive = state.activeId;
    requestAnimationFrame(() => revealCard(state.activeId));
  }
  const anyRunning = state.running || engine.otherTimers().some((t) => t.running);
  if (anyRunning && !cardTicker) cardTicker = setInterval(updateCards, 250);
  else if (!anyRunning && cardTicker) {
    clearInterval(cardTicker);
    cardTicker = null;
  }
}

function updateCards(now = Date.now()) {
  for (const t of state.timers) {
    const c = cardEls.get(t.id);
    if (!c) continue;
    const v = engine.timerView(t, now);
    // The face's timer, while it is set or made, shows what the editor holds.
    if (v.active && timeEdit.open) {
      v.name = editName();
      v.left = v.dur = fieldSecs();
    }
    const ended = !v.running && v.left === 0;
    const draft = t.id === timeEdit.draftId;
    const key = `${v.name}|${v.left}|${v.running}|${v.active}|${v.dur}|${draft}`;
    if (key === c.last) continue;
    c.last = key;
    c.card.classList.toggle('active', v.active);
    c.card.classList.toggle('draft', draft);
    c.play.disabled = draft;
    c.card.classList.toggle('running', v.running);
    c.name.textContent = v.name;
    c.time.textContent = engine.fmt(v.left);
    const p = v.dur > 0 ? 1 - v.left / v.dur : 0;
    c.prog.setAttribute('stroke-dashoffset', (RING_C * (1 - p)).toFixed(2));
    c.play.setIcon(v.running ? 'pause-fill' : ended ? 'replay' : 'play_arrow-fill');
    c.play.setLabel(`${v.running ? 'Pause' : ended ? 'Restart' : 'Start'} ${v.name}`);
    c.main.setAttribute('aria-label', `${v.name}, ${engine.fmt(v.left)} left${draft ? ', new' : ''}${v.running ? ', running' : ''}${v.active ? ', on the face' : ', show on the face'}`);
    c.main.setAttribute('aria-current', v.active ? 'true' : 'false');
  }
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
  if (finishedFocus) hist.countSession('focus');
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
      duration: 8000,
      onAction: () => state.running && pauseRun(),
    });
    notifyDone(title, `${engine.modeLabel()} started · ${durationLabel(state.phaseTotal)}`, { actions: [{ action: 'pause', title: 'Pause' }] });
    return;
  }
  render();
  if (useWave()) setWave(100);
  openAlarm();
  const next = state.mode === 'pomodoro' ? (state.isBreak ? 'Time to focus' : 'Time for a break') : 'Material Timer';
  notifyDone(doneTitle(), next, {
    sticky: true,
    actions: [{ action: 'stop', title: 'Stop' }, ...(state.mode === 'custom' ? [{ action: 'plus1', title: '+1 min' }] : [])],
  });
}

function doneTitle() {
  if (state.mode === 'pomodoro') return state.isBreak ? 'Break is over' : 'Focus session done';
  return `${state.customName}: time's up`;
}

// ---------------------------------------------------------------------------
// Alarm: an overlay inside the face, so it also shows in the PiP window
// ---------------------------------------------------------------------------

const alarmShape = h('m3e-loading-indicator', { variant: 'contained', 'aria-hidden': 'true', class: 'alarm-shape' });
const alarmTitle = h('div', { id: 'alarm-title', class: 'alarm-title' });
const stopBtn = button('Stop', { variant: 'filled', size: 'large', iconName: 'notifications_active-fill', onClick: () => stopAlarm(true) });
const alarm = h('div', { id: 'alarm', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'alarm-title', hidden: true }, alarmShape, alarmTitle, stopBtn);
els.face.append(alarm);

function openAlarm() {
  closeInsights(); // the alarm is on the face
  alarmOpen = true;
  sound.stopTicking();
  alarmTitle.textContent = doneTitle();
  alarm.hidden = false;
  sound.start(settings.alarmSound, { volume: settings.alarmVolume, fade: settings.alarmFade, audio: els.alarmAudio });
  stopBtn.focus({ preventScroll: true });
  alarmBuzz([300, 150, 300]);
}

/** Silences the alarm. With `advance`, moves the timer on as v1.5 did. */
function stopAlarm(advance) {
  if (!alarmOpen) return;
  alarmOpen = false;
  haptic('confirm');
  sound.stop();
  alarm.hidden = true;
  clearNotification();
  if (advance && state.remaining <= 0) {
    if (state.mode === 'pomodoro') engine.advancePhase();
    else if (state.mode === 'custom') state.remaining = state.customDur;
    springFill();
  }
  render();
}

// ---------------------------------------------------------------------------
// Notifications: asked for when a timer is first started (Settings → General →
// Notifications), sent when one ends while you aren't looking: the tab hidden, or the
// window not focused (another app in front). A visible PiP window counts as looking.
// Through the service worker they carry buttons (Stop, +1 min, Pause), answered by
// the page via postMessage. A suspended background tab runs no code, so on phones a
// notification can come late or not at all; the alarm still shows on return.
// ---------------------------------------------------------------------------

const NOTIFY_TAG = 'material-timer';
const notifySupported = 'Notification' in window;

function askNotificationPermission() {
  if (!notifySupported || !settings.notify || Notification.permission !== 'default') return;
  Notification.requestPermission()
    .then(() => syncSettingsUI())
    .catch(() => {});
}

/** True while the user can see the app: the page in front and focused, or a visible PiP window. */
function looking() {
  const pw = pip.window();
  if (pw && !pw.document.hidden) return true;
  return !document.hidden && document.hasFocus();
}

async function notifyDone(title, body = 'Material Timer', { actions = [], sticky = false } = {}) {
  if (!notifySupported || !settings.notify || Notification.permission !== 'granted' || looking()) return;
  const opts = { body, icon: 'icon-192.png', badge: 'icon-192.png', tag: NOTIFY_TAG, renotify: true, requireInteraction: sticky, data: { url: location.href } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(title, { ...opts, actions });
  } catch {}
  try {
    const n = new Notification(title, opts); // no buttons without a service worker
    n.onclick = () => (window.focus(), n.close());
  } catch {}
}

/** Takes our notification down (the alarm was answered in the app). */
async function clearNotification() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    (await reg?.getNotifications({ tag: NOTIFY_TAG }))?.forEach((n) => n.close());
  } catch {}
}

// The service worker forwards a notification's button here.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type !== 'mt-notification') return;
  const { action } = e.data;
  if (action === 'stop') stopAlarm(true);
  else if (action === 'plus1') snoozeMinute();
  else if (action === 'pause' && state.running) pauseRun();
});

/** Stops the alarm and runs the timer one more minute. */
function snoozeMinute() {
  if (state.mode !== 'custom') return stopAlarm(true);
  if (alarmOpen) {
    alarmOpen = false;
    sound.stop();
    alarm.hidden = true;
  }
  state.remaining = 60;
  digits.reset();
  startRun();
}

// ---------------------------------------------------------------------------
// Dialogs (m3e-dialog: a native modal <dialog>, centred, with the M3 Expressive
// enter and exit motion). Each is built once with fixed action buttons.
// ---------------------------------------------------------------------------

const dialogs = [];

// Back (Android's gesture, the browser's button) closes the sheet or dialog on top,
// as M3 asks, instead of leaving the app. Each one pushes a history entry while it is
// open; closing it any other way takes that entry back off.
const backStack = [];
let skipPops = 0;
function closesOnBack(el, close, { opened = 'opened', closed = 'closed' } = {}) {
  el.addEventListener(opened, (e) => {
    if (e.target !== el || backStack.includes(close)) return;
    backStack.push(close);
    history.pushState({ ...(history.state || {}), mtOverlay: backStack.length }, '');
  });
  el.addEventListener(closed, (e) => {
    if (e.target !== el) return;
    const i = backStack.lastIndexOf(close);
    if (i < 0) return; // closed by Back: its entry is gone already
    backStack.splice(i, 1);
    if (history.state?.mtOverlay) {
      skipPops++;
      history.back();
    }
  });
}
window.addEventListener('popstate', () => {
  if (skipPops) {
    skipPops--;
    return;
  }
  backStack.pop()?.();
});

/**
 * @param {{ title: string, content: Node[], actions: {text: string, variant?: string, onClick?: () => void, keepOpen?: boolean}[], cls?: string }} o
 */
function makeDialog({ title, content, actions, cls }) {
  const header = h('span', { slot: 'header' }, title);
  const bar = h('div', { slot: 'actions', end: true, class: 'dialog-actions' });
  const dlg = h('m3e-dialog', { class: `app-dialog ${cls || ''}` }, header, ...content, bar);
  for (const a of actions) {
    bar.append(
      button(a.text, {
        variant: a.variant || 'text',
        size: 'small',
        onClick: () => {
          // The action that commits gets the firm tap; dismissing ones the light one.
          haptic(a.variant === 'filled' || a.confirm ? 'confirm' : 'tap');
          a.onClick?.();
          if (!a.keepOpen) dlg.hide();
        },
      }),
    );
  }
  // A dialog with a text field opens near the top on a phone: centred, it jumped up
  // when the keyboard came, as the viewport shrank under it (M3 lets full-width
  // content move away from the keyboard). m3e centres the native <dialog> in its
  // shadow root, so the rule goes in there.
  if (cls?.includes('field-dialog')) {
    customElements.whenDefined('m3e-dialog').then(() =>
      requestAnimationFrame(() => {
        const root = dlg.shadowRoot;
        if (!root || root.querySelector('style[data-mt]')) return;
        const st = document.createElement('style');
        st.dataset.mt = '';
        st.textContent = '@media (max-width: 599.98px) { .base { margin-top: max(56px, env(safe-area-inset-top) + 24px); margin-bottom: auto; } }';
        root.append(st);
      }),
    );
  }
  dlg.setTitle = (t) => (header.textContent = t);
  dlg.isOpen = () => !!dlg.open;
  document.body.append(dlg);
  dialogs.push(dlg);
  closesOnBack(dlg, () => dlg.hide());
  return dlg;
}

// ---------------------------------------------------------------------------
// Insights (insights.js): a fifth destination over the face, which keeps running
// underneath. Back, Esc or a mode closes it. Fade through, as M3 asks between
// top-level destinations.
// ---------------------------------------------------------------------------

const insights = createInsights({ makeDialog, snack, textField });
els.stage.append(insights.element);
closesOnBack(insights.element, () => closeInsights());

function openInsights() {
  if (insightsOn) return render();
  haptic('tap');
  if (timeEdit.open) closeTimeEdit();
  insightsOn = true;
  document.body.classList.add('insights-on');
  els.face.inert = true;
  els.placeholder.inert = true;
  insights.show();
  fadeIn(insights.element);
  insights.element.dispatchEvent(new Event('opened'));
  insights.element.focus({ preventScroll: true });
  render();
}

function closeInsights() {
  if (!insightsOn) return;
  insightsOn = false;
  insights.hide();
  document.body.classList.remove('insights-on');
  els.face.inert = false;
  els.placeholder.inert = false;
  fadeIn(pip.window() ? els.placeholder : els.face);
  insights.element.dispatchEvent(new Event('closed'));
  render();
}

// Switching modes while a timer is set asks first. While this dialog is open,
// further mode taps are ignored.
let switchAnswer = null;
const answerSwitch = (ok) => {
  const resolve = switchAnswer;
  switchAnswer = null;
  resolve?.(ok);
};
const switchMessage = h('p', { class: 'dialog-text' });
const switchDialog = makeDialog({
  title: 'Switch mode?',
  content: [switchMessage],
  actions: [
    { text: 'Cancel', onClick: () => answerSwitch(false) },
    { text: 'Switch', confirm: true, onClick: () => answerSwitch(true) },
  ],
});
switchDialog.addEventListener('closed', () => answerSwitch(false));

function askSwitch(mode) {
  const to = MODES.find((m) => m.id === mode).label;
  switchDialog.setTitle(`Switch to ${to}?`);
  switchMessage.textContent = `${engine.modeLabel()} will stop and reset.`;
  return new Promise((resolve) => {
    switchAnswer = resolve;
    switchDialog.show();
  });
}

async function trySwitchMode(mode) {
  if (mode === state.mode || switchAnswer) {
    render(); // keep the rail and the bar on the current mode
    return;
  }
  haptic('confirm');
  if (engine.isDirty() && !(await askSwitch(mode))) {
    render(); // puts the rail and the bar back on the current mode
    return;
  }
  executeModeSwitch(mode);
}

/**
 * Switches mode with M3's fade through (a top-level destination). With `instant`, the
 * caller animates the face itself (a swipe's slide). Resolves once the new mode shows.
 */
function executeModeSwitch(mode, { instant = false } = {}) {
  stopAlarm(false);
  engine.setMode(mode);
  set('lastMode', mode);
  scheduleCompletion();
  const show = () => {
    digits.reset(); // the new mode's digits appear, they do not roll in
    render(); // the face is faded out: the fill is placed, not animated
  };
  if (instant) return Promise.resolve(show());
  return fadeThrough(els.inner, show);
}

// ---------------------------------------------------------------------------
// Setting the timer. Touch: a keypad in a bottom sheet. Mouse, pen and keyboard:
// the digits on the face become fields, hours first, so the time can be typed at once.
// ---------------------------------------------------------------------------

let keypadVal = '';
const keypadDisplay = h('div', { class: 'keypad__display', 'aria-live': 'polite' });
const keypadGrid = h('div', { class: 'keypad__grid' });
const keypadCancel = button('Cancel', { variant: 'text', size: 'medium', onClick: () => (haptic('tap'), keypadSheet.hide()) });
const keypadStart = button('Done', { variant: 'filled', size: 'medium', iconName: 'check', onClick: () => commitKeypad() });
let keypadAdding = false; // opened by Add timer: Done makes a new timer
const keypadTitle = h('h2', { slot: 'header', class: 'sheet-title' }, 'Set timer');
// The same name field as the editor on the face. Enter only closes the keyboard.
const kpName = textField('Name', 32); // keeps the dialog field's 8px top: its floating label sits above it
kpName.input.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), kpName.input.blur()));
const keypad = h('div', { class: 'keypad' }, kpName.field, keypadDisplay, keypadGrid, h('div', { class: 'keypad__actions' }, keypadCancel, keypadStart));

['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'].forEach((k) => {
  const b =
    k === 'back'
      ? iconButton('backspace', 'Delete', { variant: 'standard', size: 'medium', width: 'wide', class: 'keypad__key keypad__back' })
      : button(k, { variant: 'tonal', size: 'medium', class: 'keypad__key' });
  b.addEventListener('click', () => {
    haptic('tick');
    keyInput(k);
  });
  keypadGrid.append(b);
});

function keyInput(k) {
  if (k === 'back') keypadVal = keypadVal.slice(0, -1);
  else if (keypadVal.length + k.length <= 6) keypadVal += k;
  else return;
  renderKeypad(k !== 'back');
}

function renderKeypad(typed = false) {
  // Typed digits fill from the right in the accent; the zeros still waiting are dim.
  const p = keypadVal.padStart(6, '0');
  const typedFrom = 6 - keypadVal.length;
  const span = (i) => `<span class="kd${i >= typedFrom ? ' on' : ''}" data-i="${i}">${p[i]}</span>`;
  const pair = (a) => span(a) + span(a + 1);
  keypadDisplay.innerHTML = `${pair(0)}<small>h</small>${pair(2)}<small>m</small>${pair(4)}<small>s</small>`;
  keypadDisplay.classList.toggle('empty', !keypadVal);
  keypadStart.disabled = !keypadVal || /^0+$/.test(keypadVal);
  // A typed digit pops in at the right end, the others shift along.
  if (typed && !reducedMotion()) {
    const last = keypadDisplay.querySelector('[data-i="5"]');
    last.animate([{ transform: 'translateY(40%) scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], SPRING.fastSpatial);
  }
}

const keypadSheet = h('m3e-bottom-sheet', { modal: true, handle: true, hideable: true, detents: 'fit', class: 'app-sheet keypad-sheet', 'handle-label': 'Drag down to close' }, keypadTitle, keypad);
document.body.append(keypadSheet);
closesOnBack(keypadSheet, () => keypadSheet.hide());
const keypadOpen = () => !!keypadSheet.open;

function openKeypad({ add = false } = {}) {
  if (state.running && !add) return;
  if (add && state.timers.length >= engine.MAX_TIMERS) return;
  keypadAdding = add;
  // Laid out the same for both: the name, the keys, Cancel and Done.
  keypadTitle.textContent = add ? 'New timer' : 'Set timer';
  kpName.input.value = add ? nextTimerName() : state.customName;
  keypadVal = '';
  renderKeypad();
  keypadSheet.show();
}

function commitKeypad() {
  const p = keypadVal.padStart(6, '0');
  const secs = parseInt(p.slice(0, 2), 10) * 3600 + parseInt(p.slice(2, 4), 10) * 60 + parseInt(p.slice(4, 6), 10);
  if (secs <= 0) return;
  haptic('confirm');
  const name = kpName.input.value.trim();
  // The digits fly from the keypad to the face (one motion), while the sheet closes.
  const sources = [...keypadDisplay.querySelectorAll('.kd')].map((el) => ({ el, rect: el.getBoundingClientRect(), on: el.classList.contains('on') }));
  keypadSheet.hide();
  if (keypadAdding) return addTimerOf(secs, name || nextTimerName(), sources);
  setTimer(secs, name || state.customName);
  flyDigits(sources);
}

/**
 * Shared-element motion from the keypad's display into the face: each typed digit
 * flies to the digit it becomes (matched from the right), scaling to the face's
 * size on the slow spatial spring; zeros that were never typed fade where they are.
 */
function flyDigits(sources) {
  if (reducedMotion() || pip.window() || !sources.length) return;
  const targets = digits.cells().filter((c) => /\d/.test(c.ch));
  if (!targets.length) return;
  const layer = h('div', { class: 'fly-layer', 'aria-hidden': 'true' });
  document.body.append(layer);
  const digitColor = getComputedStyle(els.tWrap).color;
  const tStyle = getComputedStyle(els.time);
  const targetSize = parseFloat(tStyle.fontSize);
  const used = new Set();
  const anims = [];
  const flights = [];
  const timing = { ...SPRING.slowSpatial, fill: 'forwards' };
  for (let k = 1; k <= Math.min(targets.length, sources.length); k++) {
    const t = targets[targets.length - k];
    const s = sources[sources.length - k];
    used.add(s);
    const sStyle = getComputedStyle(s.el);
    const srcSize = parseFloat(sStyle.fontSize);
    const clone = h('span', { class: 'fly-digit' }, t.ch);
    const left = s.rect.left;
    const top = s.rect.top + (s.rect.height - srcSize) / 2;
    clone.style.cssText = `left:${left}px;top:${top}px;font-size:${srcSize}px;font-weight:${sStyle.fontWeight};color:${sStyle.color};width:${s.rect.width}px`;
    layer.append(clone);
    // Colour and weight on the spring; the position is driven per frame (below).
    const a = clone.animate([{ color: sStyle.color, fontWeight: sStyle.fontWeight }, { color: digitColor, fontWeight: tStyle.fontWeight }], timing);
    anims.push(a);
    // The target is the glyph box (.g), not the cell: the cell reaches --roll-fade
    // beyond the glyph for the roll's mask, and aiming at it landed the digits high.
    flights.push({ clone, a, glyph: t.el.querySelector('.g') || t.el, left, top, w: s.rect.width, size: srcSize });
  }
  // Each frame, aim at where the face digit is now. The face's weight springs from
  // light to bold as the timer starts, which widens the digits, so a target measured
  // once moved after the clones landed, and they jumped.
  const fly = () => {
    let live = false;
    for (const f of flights) {
      const p = f.a.effect.getComputedTiming().progress ?? 1;
      if (f.a.playState !== 'finished') live = true;
      const tr = f.glyph.getBoundingClientRect();
      const k = tr.height / f.size;
      const dx = tr.left + (tr.width - f.w * k) / 2 - f.left;
      const dy = tr.top - f.top;
      f.clone.style.transform = `translate(${(dx * p).toFixed(2)}px, ${(dy * p).toFixed(2)}px) scale(${(1 + (k - 1) * p).toFixed(4)})`;
    }
    if (live) requestAnimationFrame(fly);
  };
  requestAnimationFrame(fly);
  // Untyped leading zeros fade away.
  for (const s of sources) {
    if (used.has(s)) continue;
    const clone = h('span', { class: 'fly-digit' }, s.el.textContent);
    const st = getComputedStyle(s.el);
    clone.style.cssText = `left:${s.rect.left}px;top:${s.rect.top}px;font-size:${st.fontSize};color:${st.color};line-height:${s.rect.height}px`;
    layer.append(clone);
    anims.push(clone.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.6)' }], { ...SPRING.fastEffects, fill: 'forwards' }));
  }
  // The face's own digits wait under the clones; its colon and units fade in as the
  // digits arrive, so the time is whole the moment they land.
  els.time.classList.add('flying');
  for (const sep of els.tMove.querySelectorAll('.d.sep, .t-period, .t-secs')) sep.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SPRING.slowSpatial.duration, easing: SPRING.defaultEffects.easing });
  Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
    els.time.classList.remove('flying');
    layer.animate([{ opacity: 1 }, { opacity: 0 }], SPRING.fastEffects).finished.finally(() => layer.remove());
  });
}

// In-place editor: a name, then HH : MM : SS. Two digits fill a field and move to the
// next one. mode 'edit' changes the face's timer; 'add' makes a new one, which takes
// the face while it is made (draftId; prevId is the one that went to its card, and
// madeList whether that made the list of timers). Both end with Cancel or Done.
const timeEdit = { open: false, field: 0, typed: '', mode: 'edit', name: '', draftId: 0, prevId: 0, madeList: false };
const adding = () => timeEdit.open && timeEdit.mode === 'add';
const editEl = h('span', { class: 't-edit' });
const FIELDS = ['Hours', 'Minutes', 'Seconds'].map((name) => h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', 'aria-label': name }));
FIELDS.forEach((input, i) => {
  if (i) editEl.append(h('span', { class: 't-colon' }, ':'));
  // The field's highlight is drawn by its wrapper, trimmed to the digits' height, so
  // it stays inside the edit frame (the input itself is a full line high).
  editEl.append(h('span', { class: 't-field' }, input));
  input.addEventListener('focus', () => {
    timeEdit.field = i;
    timeEdit.typed = '';
    input.select();
  });
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  input.addEventListener('keydown', onEditKey);
  input.addEventListener('beforeinput', (e) => e.preventDefault()); // keydown does the typing
  // The mouse wheel turns a field: up for more, down for less. A wheel notch is one
  // step; a trackpad's small deltas add up to one step per 40px.
  let wheelAcc = 0;
  let wheelLast = { t: 0, dir: 0 };
  input.addEventListener(
    'wheel',
    (e) => {
      if (!timeEdit.open) return;
      e.preventDefault();
      if (timeEdit.field !== i) input.focus({ preventScroll: true });
      // One wheel notch is one step. Its delta depends on the display scale and the
      // system's scroll setting (100, 150, 200px…), so it is never divided into
      // steps. Small deltas (trackpads, smooth wheels) add up to one step per 40px.
      const notch = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50;
      if (notch) wheelAcc = e.deltaY;
      else {
        wheelAcc += e.deltaY;
        if (Math.abs(wheelAcc) < 40) return;
      }
      const dir = wheelAcc < 0 ? 1 : -1;
      wheelAcc = 0;
      // Some wheels send two events per notch: a step in the same direction within
      // 35ms of the last is the same notch. A fast spin is slower than that.
      if (dir === wheelLast.dir && e.timeStamp - wheelLast.t < 35) return;
      wheelLast = { t: e.timeStamp, dir };
      const before = input.value;
      setField(i, (parseInt(input.value, 10) || 0) + dir);
      timeEdit.typed = '';
      input.select();
      if (input.value !== before) haptic('tick');
    },
    { passive: false },
  );
});
els.time.append(editEl);

// The editor's name: an M3 outlined field in the chip's place while a timer is set or
// made. Enter is Done and Esc is Cancel, as in the time fields.
const nameBox = textField('Name', 32);
const nameSlot = h('div', { id: 'name-slot', hidden: true }, nameBox.field);
els.chipSlot.after(nameSlot);
nameBox.input.addEventListener('input', () => updateCards());
nameBox.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    commitTimeEdit();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeTimeEdit();
  }
});

// The editor is the name, the fields, Cancel and Done, and Presets (which fill it).
// Focus leaving all of them cancels; a moment's grace lets Enter or a field change land.
const inEditor = (n) => !!n && [nameSlot, els.time, resetBtn, playBtn, presetsBtn, presetsMenu].some((p) => p.contains(n));
function onEditorFocusOut(e) {
  if (!timeEdit.open || inEditor(e.relatedTarget)) return;
  const doc = editEl.ownerDocument;
  const check = () => timerWindow().setTimeout(() => timeEdit.open && !inEditor(doc.activeElement) && closeTimeEdit(), 0);
  // A press: wait for its click. Closing shrinks the time and moves the chips below,
  // so closing on the press made a click on "Custom…" or a preset miss.
  if (pointerHeld) doc.addEventListener('pointerup', check, { once: true, capture: true });
  else check();
}
for (const p of [nameSlot, editEl, resetBtn, playBtn, presetsBtn, presetsMenu]) p.addEventListener('focusout', onEditorFocusOut);

const pad2 = (n) => String(n).padStart(2, '0');

function focusField(i) {
  FIELDS[Math.max(0, Math.min(2, i))].focus({ preventScroll: true });
}

function setField(i, value) {
  const max = i === 0 ? 99 : 59;
  FIELDS[i].value = pad2(Math.max(0, Math.min(max, value)));
  if (timeEdit.open) updateCards(); // the card mirrors the editor
}

/** The editor's time, in seconds. */
function fieldSecs() {
  const [hh, m, sec] = FIELDS.map((f) => parseInt(f.value, 10) || 0);
  return hh * 3600 + m * 60 + sec;
}
/** The name typed in the editor (the timer's own, or the new one's, when left empty). */
const editName = () => nameBox.input.value.trim() || timeEdit.name;

/** A card's name and time, to fly into or out of. */
function cardParts(id) {
  const c = cardEls.get(id);
  if (!c || els.timerStrip.hidden) return null;
  c.card.getAnimations().forEach((a) => a.cancel()); // its entrance scale would skew the measure
  return { time: c.time, name: c.name };
}
const visibleEl = (el) => (el && !el.hidden && el.getClientRects().length ? el : null);

/** A snapshot fades out where it is (the first half of a fade through). */
function fadeGhost(g) {
  g.node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_THROUGH.out, easing: SPRING.fastEffects.easing, fill: 'forwards' }).finished.finally(() => g.layer.remove());
}

/**
 * A snapshot shrinks into `target` (a card's name or time) on default spatial,
 * fading as it lands while the target fades in: the timer visibly goes into its card.
 */
function flyInto(g, target) {
  const tr = target?.getBoundingClientRect();
  if (!tr || !tr.width) return fadeGhost(g);
  const r = g.rect;
  const k = tr.height / r.height;
  const dx = tr.left - r.left;
  const dy = tr.top + (tr.height - r.height * k) / 2 - r.top;
  const t = SPRING.defaultSpatial;
  g.node.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }], { duration: t.duration, easing: t.easing, fill: 'forwards' });
  g.node.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], { duration: t.duration, fill: 'forwards' }).finished.finally(() => g.layer.remove());
  target.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], { duration: t.duration });
}

/** `el` grows out of `from` (a card's rect) into its place: the timer comes out of its card. */
function flyOutOf(el, from, to) {
  if (!from || !to?.width) return appear(el);
  const k = from.height / to.height;
  const dx = from.left - to.left;
  const dy = from.top + (from.height - to.height * k) / 2 - to.top;
  const t = SPRING.defaultSpatial;
  el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: t.duration, easing: t.easing });
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], { duration: t.duration });
}

/** The second half of a fade through: in from 92%, after the old form is gone. */
function appear(el) {
  el.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: FADE_THROUGH.in, delay: FADE_THROUGH.out, easing: SPRING.defaultEffects.easing, fill: 'backwards' });
}

/** The strip comes up into view (the first time there are two timers). */
function stripEnter() {
  if (reducedMotion() || els.timerStrip.hidden) return;
  const t = SPRING.defaultSpatial;
  els.timerStrip.animate([{ translate: '0 16px' }, { translate: '0 0' }], { duration: t.duration, easing: t.easing, composite: 'add' });
  els.timerStrip.animate([{ opacity: 0 }, { opacity: 1 }], SPRING.defaultEffects);
}

/**
 * The time changes form (digits ↔ editor) as an M3 fade through. Snapshots of the old
 * form (the digits or the fields in their frame, and the chip or the name field) fade
 * out where they were (90 ms) while the new form fades in from 92% after them (210 ms).
 * The size changes at once, under the fade, and the groups above and below glide to
 * their new places. The edit frame, the line under the time and the controls' icons
 * change on the same clock, so nothing switches a frame early. The fields are live at
 * once, so typing straight after the click lands.
 *   flyTo(): { time, name } elements the old form flies into (its card) instead.
 *   flyFrom: { time, name } rects the new form comes out of (its card) instead.
 */
function swapTime(change, { flyTo, flyFrom } = {}) {
  const doc = els.time.ownerDocument;
  if (reducedMotion() || doc.hidden) return change();
  const wasEditing = els.time.classList.contains('editing');
  const gTime = ghost(wasEditing ? editEl : els.tWrap, wasEditing ? els.time : null);
  const oldTitle = visibleEl(wasEditing ? nameSlot : els.chipSlot);
  const gTitle = oldTitle ? ghost(oldTitle) : null;
  const oldSub = els.subline.textContent;
  const gSub = oldSub ? ghost(els.subline) : null;
  let targets = null;
  let newTitle = null;
  let titleRect = null;
  let timeRect = null;
  els.time.classList.add('no-size-anim');
  flip([els.faceTop, els.faceMid, els.faceBottom], () => {
    change();
    getComputedStyle(els.time).fontSize; // the new size, without its transition
    // Measured before the groups start gliding, so the flights aim where things end up.
    targets = flyTo?.() || null;
    newTitle = visibleEl(timeEdit.open ? nameSlot : els.chipSlot);
    titleRect = newTitle?.getBoundingClientRect();
    timeRect = els.tMove.getBoundingClientRect();
  });
  els.time.classList.remove('no-size-anim');
  const editing = els.time.classList.contains('editing');
  const newTime = editing ? editEl : els.tMove;
  newTime.getAnimations().forEach((a) => a.cancel());

  if (targets) {
    flyInto(gTime, targets.time);
    if (gTitle) flyInto(gTitle, targets.name);
  } else {
    fadeGhost(gTime);
    if (gTitle) fadeGhost(gTitle);
  }
  if (gSub) fadeGhost(gSub);

  if (flyFrom && !editing) {
    flyOutOf(els.tMove, flyFrom.time, timeRect);
    if (newTitle) flyOutOf(newTitle, flyFrom.name, titleRect);
  } else {
    appear(newTime);
    if (newTitle) appear(newTitle);
  }
  if (els.subline.textContent) appear(els.subline);
  // The frame belongs to the fields: it fades in with them, never empty.
  if (editing) els.time.animate([{ outlineColor: 'transparent' }, { outlineColor: getComputedStyle(els.time).outlineColor }], { duration: FADE_THROUGH.in, delay: FADE_THROUGH.out, easing: SPRING.defaultEffects.easing, fill: 'backwards' });
}

/**
 * Opens the editor on the face. `add`: a new timer takes the face. The timer that was
 * there goes into its card (it flies there, and keeps running if it ran), a card for
 * the new one comes in marked New, and the face edits the new one: its name, then its
 * time (the old one's length to start from). Done keeps it, paused; Cancel brings the
 * old one back out of its card.
 */
function openTimeEdit({ add = false } = {}) {
  if (state.mode !== 'custom' || alarmOpen || (state.running && !add)) return;
  if (timeEdit.open) return focusField(timeEdit.field); // already editing: stay, keep the field
  if (add && state.timers.length >= engine.MAX_TIMERS) return;
  const d = add ? state.customDur || 300 : state.customDur;
  const name = add ? nextTimerName() : state.customName;
  let madeList = false;
  swapTime(
    () => {
      if (add) {
        madeList = !state.timers.length;
        const prevId = madeList ? 1 : state.activeId;
        const id = engine.addTimer(name, d, { show: true }); // the old one goes to its card, running or not
        Object.assign(timeEdit, { draftId: id, prevId, madeList });
        digits.reset();
        springFill();
        scheduleCompletion();
      }
      setField(0, Math.floor(d / 3600));
      setField(1, Math.floor((d % 3600) / 60));
      setField(2, d % 60);
      nameBox.input.value = name;
      timeEdit.open = true;
      timeEdit.mode = add ? 'add' : 'edit';
      timeEdit.name = name;
      els.time.classList.add('editing');
      render();
    },
    add ? { flyTo: () => cardParts(timeEdit.prevId) } : {},
  );
  if (madeList) stripEnter();
  if (add) requestAnimationFrame(() => revealCard(timeEdit.draftId));
  focusField(0);
  FIELDS[0].select();
}

/** A timer being made goes: the old one takes the face again (no motion here). */
function discardDraft() {
  const { draftId, prevId } = timeEdit;
  Object.assign(timeEdit, { draftId: 0, prevId: 0, madeList: false });
  if (!draftId || !state.timers.some((t) => t.id === draftId)) return;
  if (state.activeId === draftId && state.timers.some((t) => t.id === prevId)) engine.activateTimer(prevId);
  engine.removeTimer(draftId); // back to one timer, the list empties
  digits.reset();
  springFill();
  scheduleCompletion();
}

/**
 * Cancel: back to the digits. Making a timer, the new one goes and the old one comes
 * back out of its card. `quiet`: no motion (from render(), a mode switch, an alarm).
 */
function closeTimeEdit({ quiet = false } = {}) {
  if (!timeEdit.open) return;
  const add = timeEdit.mode === 'add';
  const moving = add && !quiet && !reducedMotion() && !els.time.ownerDocument.hidden;
  const parts = moving ? cardParts(timeEdit.prevId) : null;
  const from = parts ? { time: parts.time.getBoundingClientRect(), name: parts.name.getBoundingClientRect() } : null;
  const stripGhost = moving && timeEdit.madeList && !els.timerStrip.hidden ? ghost(els.timerStrip) : null;
  const close = () => {
    if (add) discardDraft();
    timeEdit.open = false;
    timeEdit.mode = 'edit';
    els.time.classList.remove('editing');
    if (inEditor(editEl.ownerDocument.activeElement)) els.time.focus({ preventScroll: true });
    if (!quiet) render();
    else if (add) queueMicrotask(render); // the face changed timer under render()
    else renderTime();
  };
  if (quiet) close();
  else swapTime(close, from ? { flyFrom: from } : {});
  if (stripGhost) stripGhost.node.animate([{ opacity: 1 }, { opacity: 0 }], { ...SPRING.fastEffects, fill: 'forwards' }).finished.finally(() => stripGhost.layer.remove());
}

/** Sets the face's timer: its length and name, paused at the start. Nothing starts. */
function setTimer(secs, name) {
  setCustom(secs, name);
  digits.reset();
  springFill();
  scheduleCompletion();
  render();
}

/** Done: keeps the time and name. A new timer stays on the face, paused. */
function commitTimeEdit() {
  const secs = fieldSecs();
  if (secs <= 0) {
    bounce(editEl);
    return;
  }
  haptic('confirm');
  const add = adding();
  const name = editName() || 'Custom Timer';
  const prev = add ? state.timers.find((t) => t.id === timeEdit.prevId) : null;
  swapTime(() => {
    timeEdit.open = false;
    timeEdit.mode = 'edit';
    Object.assign(timeEdit, { draftId: 0, prevId: 0, madeList: false }); // the new timer is a timer now
    if (inEditor(editEl.ownerDocument.activeElement)) els.time.focus({ preventScroll: true });
    els.time.classList.remove('editing');
    setTimer(secs, name);
  });
  if (prev) snack(`${name} is ready · ${prev.name} ${prev.running ? 'keeps running' : 'is paused'} on its card`);
}

function onEditKey(e) {
  const i = timeEdit.field;
  const k = e.key;
  // Tab moves between the fields; browser shortcuts (reload, close…) keep working.
  if (k === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
  const handled = /^[0-9:.+]$/.test(k) || ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(k);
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
  } else if (k === 'Enter' || (k === '+' && adding())) commitTimeEdit();
  else if (k === 'Escape') closeTimeEdit();
}

/**
 * Opens the way of setting a time that suits the last input: the keypad for touch,
 * the editor in place otherwise. The same for changing the face's timer and for
 * making one (`add`), so both feel the same.
 */
function openTimeEntry({ add = false } = {}) {
  if (state.running && !add) return;
  if (lastInput === 'touch') openKeypad({ add });
  else openTimeEdit({ add });
}

els.time.addEventListener('click', (e) => {
  if (state.mode !== 'custom' || state.running) return;
  if (e.target.closest?.('.t-edit')) return;
  if (timeEdit.open) return focusField(timeEdit.field);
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

// Both ways on the fast spatial spring, as an M3 button's press is.
function squeeze(el) {
  if (reducedMotion()) return;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.93)' }], { ...SPRING.fastSpatial, fill: 'forwards' });
}

function release(el) {
  if (reducedMotion()) return;
  const from = el.ownerDocument.defaultView.getComputedStyle(el).transform;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate([{ transform: from === 'none' ? 'scale(0.93)' : from }, { transform: 'scale(1)' }], SPRING.fastSpatial);
}

/** A squeeze and release in one, for a refusal (an empty time) or a key press. */
function bounce(el) {
  squeeze(el);
  el.ownerDocument.defaultView.setTimeout(() => release(el), 120);
}

// Two clicks per press, like a physical button: one going down, a fainter one
// as the spring rebounds past its rest (at the fast spatial spring's peak).
const REBOUND_MS = springPeak(SPRING.fastSpatial);

function fidget(target, moving) {
  let pressed = false;
  target.addEventListener('pointerdown', (e) => {
    // Not when the press opens the editor: the fade through is the feedback there.
    if (e.button !== 0 || timeEdit.open || (target === els.time && els.time.classList.contains('clickable'))) return;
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

fidget(els.time, () => els.tMove);
fidget(analog.element, () => analog.element);

// ---------------------------------------------------------------------------
// Swipe between modes (touch): left for the next mode, right for the previous.
// The face follows the finger; at the first and last mode it only stretches. A
// swipe that switches carries on in its direction: the old mode slides out and
// fades, the new one slides in from the other side on the default spatial spring
// (M3 shared axis X, for moving between peers). A running or set timer asks first
// (trySwitchMode), and then switches with the usual fade.
// ---------------------------------------------------------------------------

const SWIPE_SKIP = '.a-grab, #presets, #timer-strip, input, .t-edit, button, m3e-icon-button, m3e-button, m3e-assist-chip, m3e-suggestion-chip, a';

function swipeModes() {
  const face = els.face;
  const inner = els.inner;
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
      // Follow from here: measured from the start, the face jumped by the slop.
      g.x0 = e.clientX;
      return;
    }
    g.dx = dx;
    g.samples.push({ x: e.clientX, t: e.timeStamp });
    if (g.samples.length > 8) g.samples.shift();
    const target = g.at + (dx < 0 ? 1 : -1);
    const edge = target < 0 || target >= MODES.length;
    // Half the finger's travel toward a mode; a short rubber band at the ends.
    const pull = edge ? Math.sign(dx) * 28 * (1 - Math.exp(-Math.abs(dx) / 120)) : dx * 0.5;
    inner.style.transition = 'none';
    inner.style.transform = `translateX(${pull.toFixed(1)}px)`;
    inner.style.opacity = edge ? '' : String(1 - Math.min(0.6, Math.abs(pull) / (face.clientWidth * 0.6)));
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
    const go = e.type === 'pointerup' && target >= 0 && target < MODES.length && (gesture.past || flick);
    if (go && !engine.isDirty() && !switchAnswer && !reducedMotion()) slideToMode(MODES[target].id, gesture.dx < 0 ? 1 : -1, speed);
    else {
      settle(); // the face springs back (and, if it asks, switches with the usual fade)
      if (go) trySwitchMode(MODES[target].id);
    }
    // A swipe that ends on the time must not also open the keypad: swallow the
    // click this pointerup may still produce, and only that one.
    face.addEventListener('click', stopClick, true);
    setTimeout(() => face.removeEventListener('click', stopClick, true), 0);
  };
  const stopClick = (c) => c.stopPropagation();

  /**
   * Carries a swipe on into the next mode. dir: 1 to the next mode, -1 to the
   * previous; speed: the finger's, px/ms. The old mode leaves at the speed the face
   * had under the finger, without slowing (so there is no stall on release), the
   * switch happens as it ends, and the new mode comes in from the other side on the
   * default spatial spring.
   */
  let sliding = false;
  async function slideToMode(mode, dir, speed) {
    if (sliding) return;
    sliding = true;
    const w = face.clientWidth;
    const shift = Math.min(120, w * 0.3);
    const x0 = new DOMMatrix(getComputedStyle(inner).transform).m41;
    const o0 = Number(getComputedStyle(inner).opacity);
    const x1 = -dir * Math.max(shift, Math.abs(x0) + 24);
    const dist = Math.abs(x1 - x0);
    // The face moved at half the finger's speed: carry on at that speed (at least
    // 0.8px/ms), at a constant pace. Easing out of it slowed to a stop before the
    // switch, which read as a pause.
    const v = Math.max(0.8, Math.abs(speed) * 0.5);
    const T = Math.round(Math.min(140, Math.max(60, dist / v)));
    const easing = 'linear';
    inner.style.transition = 'none';
    inner.getAnimations().forEach((a) => a.cancel());
    const out = inner.animate(
      [
        { transform: `translateX(${x0}px)`, opacity: o0 },
        { transform: `translateX(${x1}px)`, opacity: 0 },
      ],
      { duration: T, easing, fill: 'forwards' },
    );
    haptic('confirm');
    await out.finished.catch(() => {});
    executeModeSwitch(mode, { instant: true });
    inner.style.transform = '';
    inner.style.opacity = '';
    // In, in the same frame the old mode ends.
    const enter = inner.animate([{ transform: `translateX(${dir * shift * 0.6}px)` }, { transform: 'none' }], SPRING.defaultSpatial);
    inner.animate([{ opacity: 0 }, { opacity: 1 }], SPRING.fastEffects);
    out.cancel();
    await enter.finished.catch(() => {});
    inner.style.transition = '';
    sliding = false;
  }

  face.addEventListener('pointerup', end);
  face.addEventListener('pointercancel', end);
}
swipeModes();

// ---------------------------------------------------------------------------
// Rename and focus-intention dialogs
// ---------------------------------------------------------------------------

/**
 * An outlined text field for a dialog. Without a hint its subscript line is dropped
 * ('always' hidden): m3e's 'auto' kept 20px under the field, which left the actions
 * floating below it.
 */
function textField(label, maxLength, hint) {
  const id = `f-${Math.random().toString(36).slice(2, 8)}`;
  const input = h('input', { id, maxlength: maxLength, autocomplete: 'off', enterkeyhint: 'done' });
  const field = h(
    'm3e-form-field',
    { variant: 'outlined', class: 'dialog-field', 'hide-subscript': hint ? 'never' : 'always' },
    h('label', { slot: 'label', for: id }, label),
    input,
    hint ? h('span', { slot: 'hint' }, hint) : null,
  );
  return { field, input };
}

const rename = textField('Timer name', 32);
const renameDialog = makeDialog({
  title: 'Rename timer',
  content: [rename.field],
  cls: 'field-dialog',
  actions: [{ text: 'Cancel' }, { text: 'Save', confirm: true, onClick: () => saveName() }],
});
rename.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    haptic('confirm');
    saveName();
    renameDialog.hide();
  }
});

function saveName() {
  state.customName = rename.input.value.trim() || 'Custom Timer';
  set('customName', state.customName);
  render();
}

function openRename() {
  haptic('tap');
  rename.input.value = state.customName === 'Custom Timer' ? '' : state.customName;
  renameDialog.show().then(() => requestAnimationFrame(() => rename.input.focus())); // the native <dialog> opens a frame later
}

// Focus intention: what this focus time is for, shown on the chip ("Focus · Writing").
const intention = textField('What are you focusing on?', 40, 'Leave it empty to clear it');
const saveIntention = () => set('intention', intention.input.value.trim());
const intentionDialog = makeDialog({
  title: 'Focus intention',
  content: [intention.field],
  cls: 'field-dialog',
  actions: [
    { text: 'Cancel' },
    { text: 'Save', confirm: true, onClick: saveIntention },
  ],
});
intention.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    haptic('confirm');
    saveIntention();
    intentionDialog.hide();
  }
});

function openIntention() {
  haptic('tap');
  intention.input.value = settings.intention || '';
  intentionDialog.show().then(() => requestAnimationFrame(() => intention.input.focus()));
}

// ---------------------------------------------------------------------------
// Settings: a full-screen page on compact windows, a modal side sheet otherwise
// ---------------------------------------------------------------------------

let deferredInstall = null;

// Settings follow M3's list-detail pattern in a single pane: a list of sections
// (General, what applies everywhere; one per mode; Insights), each opening its own
// page; Back steps back a level. (Six tabs were more than M3's four, and tabs over
// sliders invite swiping the wrong thing.) Inside a page, options are grouped into
// segmented lists (M3 Expressive lists: contained items, 2px gaps, large outer and
// small inner corners).
const SETTINGS_PAGES = [
  { id: 'general', label: 'General', icon: 'tune', note: 'Appearance, night light, screen and touch' },
  ...MODES.map((m) => ({ id: m.id, label: m.label, icon: m.icon, note: { clock: 'Face, time and date, ticking', pomodoro: 'Lengths, between phases, alarm', custom: 'Quick timers, alarm', stopwatch: 'Indicator' }[m.id] })),
  { id: 'insights', label: 'Insights', icon: 'bar_chart', note: 'Short sessions, history' },
  { id: 'data', label: 'Your data', icon: 'database', note: 'Export and import, to carry on on another device' },
];
const panels = {};
const pageLinks = {};
const settingsHome = h('div', { class: 'settings__home settings__group', role: 'group', 'aria-label': 'Settings sections' });
for (const p of SETTINGS_PAGES) {
  panels[p.id] = h('section', { class: 'settings__page', 'data-page': p.id, 'aria-label': p.label, hidden: true });
  // Named by its headline and described by its note, so a screen reader says "General,
  // button" and then what it holds, not one run-on name.
  const label = labelText(p.label, p.note);
  const [head, note] = label.children;
  head.id = `settings-link-${p.id}`;
  note.id = `settings-link-${p.id}-note`;
  const link = h(
    'button',
    { type: 'button', class: 'settings__item settings__link', 'aria-labelledby': head.id, 'aria-describedby': note.id },
    h('span', { class: 'settings__link-icon' }, iconEl(p.icon)),
    label,
    iconEl('chevron_right'),
  );
  link.addEventListener('click', () => (haptic('tap'), showSettingsPage(p.id)));
  pageLinks[p.id] = link;
  settingsHome.append(link);
}
const settingsVersion = h('p', { class: 'settings__version' }, `Material Timer ${APP_VERSION} · Allo typeface by Josh Puckett (OFL) · Components by @m3e/web`);
const settingsHomeWrap = h('div', { class: 'settings__page settings__page--home', 'data-page': 'home' }, settingsHome, settingsVersion);
const settingsEl = h('div', { class: 'settings' }, settingsHomeWrap, ...Object.values(panels));

/** A titled group of settings on a page: a segmented list. `note` explains a shared group. */
function group(panel, title, note) {
  const list = h('div', { class: 'settings__group', role: 'group', 'aria-label': title });
  const g = h('section', { class: 'settings__section' }, h('h3', { class: 'settings__title' }, title, note ? h('span', { class: 'settings__shared' }, note) : null), list);
  panels[panel].append(g);
  list.section = g;
  return list;
}

function labelText(label, note) {
  return h('span', { class: 'settings__label' }, h('span', { class: 'settings__headline' }, label), note ? h('span', { class: 'settings__note' }, note) : null);
}

/** A list item with a trailing control. */
function row(parent, label, control, note) {
  const r = h('div', { class: 'settings__item settings__row' }, labelText(label, note), control);
  parent.append(r);
  return r;
}

const switches = [];
/** A switch bound to a boolean setting; the whole item is its label. */
function switchRow(parent, label, key, note) {
  const sw = h('m3e-switch', { checked: settings[key], icons: 'selected' });
  const r = h('label', { class: 'settings__item settings__row settings__switch' }, labelText(label, note), sw);
  sw.addEventListener('change', () => {
    haptic('tap');
    withTransition(key, () => set(key, !!sw.checked));
  });
  parent.append(r);
  switches.push({ sw, key });
  return r;
}

/** A list item whose label sits above a full-width control. */
function labelled(parent, label, control, cls) {
  const l = h('div', { class: 'settings__label' }, h('span', { class: 'settings__headline' }, label));
  const block = h('div', { class: `settings__item settings__block ${cls || ''}` }, l, control);
  parent.append(block);
  return { block, label: l.firstChild };
}

const groups = [];
/** Two or three options: a connected button group on one line (M3: groups don't wrap). */
function choiceBlock(parent, label, key, options, onPick) {
  const g = choiceGroup(label, options, settings[key], (v) => {
    haptic('tap');
    withTransition(key, () => set(key, v));
    onPick?.(v);
  });
  groups.push({ g, key });
  return labelled(parent, label, g);
}

const optionLists = [];
/** Another segmented list in the same section, after `after` (a list). */
function subList(after) {
  const l = h('div', { class: 'settings__group', role: 'group', 'aria-label': after.getAttribute('aria-label') });
  after.after(l);
  return l;
}

/**
 * Four or more options: one list item each, the chosen one checked (M3 single-select
 * list). The radios fill `list` if it is still empty, or get a list of their own after
 * it, so a radiogroup holds only radios (no switch or slider). Returns their list.
 */
function optionList(list, label, key, options, onPick) {
  const parent = list.children.length ? subList(list) : list;
  parent.setAttribute('role', 'radiogroup');
  parent.setAttribute('aria-label', label);
  const items = options.map((o) => {
    const it = h('button', { type: 'button', class: 'settings__item settings__option', role: 'radio', 'data-value': o.value }, labelText(o.text, o.note), iconEl('check'));
    it.addEventListener('click', () => {
      haptic('tap');
      withTransition(key, () => set(key, o.value));
      onPick?.(o.value);
    });
    it.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = items[(items.indexOf(it) + d + items.length) % items.length];
      next.focus();
      next.click();
    });
    parent.append(it);
    return it;
  });
  const sync = () =>
    items.forEach((it) => {
      const on = it.dataset.value === String(settings[key]);
      it.setAttribute('aria-checked', String(on));
      it.tabIndex = on ? 0 : -1;
    });
  optionLists.push(sync);
  return parent;
}

const sliders = []; // every slider, re-synced when the settings open

/** A slider bound to a numeric setting; `text(v)` is its label, kept current while dragging. */
function sliderBlock(parent, key, { min, max, step = 1, text, ariaLabel, live }) {
  const thumb = h('m3e-slider-thumb', { value: settings[key], 'aria-label': ariaLabel });
  const slider = h('m3e-slider', { min, max, step, labelled: true, class: 'settings-slider' }, thumb);
  const { block, label } = labelled(parent, text(settings[key]), slider, 'settings__slider');
  let lastV = settings[key];
  const val = () => Math.round(Number(thumb.value));
  // M3: a slider's change takes effect at once, while it is dragged.
  thumb.addEventListener('input', () => {
    const v = val();
    if (v === lastV) return;
    haptic('tick');
    lastV = v;
    label.textContent = text(v);
    if (live) live(v);
    else set(key, v);
  });
  thumb.addEventListener('change', () => set(key, val()));
  const entry = {
    block,
    slider,
    thumb,
    label,
    sync: () => {
      thumb.value = settings[key];
      lastV = settings[key];
      label.textContent = text(settings[key]);
    },
  };
  sliders.push(entry);
  return entry;
}

// ---- General -------------------------------------------------------------------

const look = group('general', 'Appearance');
const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
PRESET_SEEDS.forEach((hex) => {
  const b = h('button', { type: 'button', class: 'swatch', 'data-hex': hex, title: presetName(hex), role: 'radio', 'aria-label': presetName(hex), html: icon('check') });
  b.style.setProperty('--swatch', hex);
  b.addEventListener('click', () => {
    haptic('tap');
    withTransition('seed', () => set('seed', hex));
  });
  swatches.append(b);
});
const colourBlock = labelled(look, 'Colour', swatches);
choiceBlock(look, 'Theme', 'theme', [
  { text: 'System', value: 'system', iconName: 'brightness_auto' },
  { text: 'Light', value: 'light', iconName: 'light_mode' },
  { text: 'Dark', value: 'dark', iconName: 'dark_mode' },
]);
choiceBlock(look, 'Typeface', 'fontStyle', [
  { text: 'Rounded', value: 'round', class: 'font-sample--round' },
  { text: 'Sharp', value: 'sharp', class: 'font-sample--sharp' },
]);
const sizeSlider = sliderBlock(look, 'timeScale', {
  min: 70,
  max: 130,
  step: 5,
  text: (v) => `Digit size · ${v}%`,
  ariaLabel: 'Digit size',
  live: (v) => {
    [document, pip.window()?.document].forEach((d) => d?.documentElement.style.setProperty('--time-scale', String(v / 100)));
    followFill();
  },
});
sizeSlider.block.classList.add('peek-keep');

const nightGroup = group('general', 'Night light');
switchRow(nightGroup, 'Dim at night', 'nightLight', 'A dark, warm, low-glare theme between the hours below, whatever the theme');
const hourText = (hr) => `${String(hr).padStart(2, '0')}:00`;
const nightFrom = sliderBlock(nightGroup, 'nightFrom', { min: 0, max: 23, text: (v) => `Starts at ${hourText(v)}`, ariaLabel: 'Night light starts at' });
const nightTo = sliderBlock(nightGroup, 'nightTo', { min: 0, max: 23, text: (v) => `Ends at ${hourText(v)}`, ariaLabel: 'Night light ends at' });

const deviceGroup = group('general', 'Screen and touch');
if ('wakeLock' in navigator) switchRow(deviceGroup, 'Keep the screen on', 'wakeLock', 'While Material Timer is open and in front');
switchRow(deviceGroup, 'Power save', 'powerSave', 'Turns everything black but a dim time when idle. Good for OLED screens');
const psBlock = sliderBlock(deviceGroup, 'powerSaveMinutes', { min: 1, max: 30, text: (v) => `Power save after ${v} min idle`, ariaLabel: 'Minutes before power save' }).block;
if (hapticsAvailable && touchOnly.matches) switchRow(deviceGroup, 'Vibration', 'haptics', 'A light tap when you press, drag or swipe');
const NOTIFY_NOTE = "When a timer ends while Material Timer isn't in front";
const notifyRow = notifySupported ? switchRow(deviceGroup, 'Notifications', 'notify', NOTIFY_NOTE) : null;
switchRow(deviceGroup, 'Fade the controls while running', 'calmControls', 'So the time has your attention. They come back when you move, tap or press a key');

const appGroup = group('general', 'App');
const installBtn = button('Install', { variant: 'filled', size: 'small', iconName: 'install_desktop' });
installBtn.addEventListener('click', async () => {
  if (!deferredInstall) return;
  haptic('confirm');
  deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice;
  if (outcome === 'accepted') installSection.hidden = true;
  deferredInstall = null;
});
const installSection = row(appGroup, 'Install the app', installBtn, 'Its own window, and it works offline');
installSection.hidden = true;
const keysRow = row(appGroup, 'Keyboard shortcuts', button('Show', { variant: 'tonal', size: 'small', iconName: 'keyboard', onClick: () => openShortcuts() }), 'Press ? at any time');
keysRow.classList.add('settings__keys');
const clearHistoryDialog = makeDialog({
  title: 'Clear history?',
  content: [h('p', { class: 'dialog-text' }, "Insights forgets every day and session it has recorded, and today's count starts again. This can't be undone. Your daily goals stay.")],
  actions: [
    { text: 'Cancel' },
    {
      text: 'Clear',
      confirm: true,
      onClick: () => {
        hist.clear();
        render();
        snack('History cleared');
      },
    },
  ],
});

// ---- Your data: export and import (backup.js), a section of its own ---------------

// One JSON file with the settings, the Insights history and the timers, to carry on
// on another device. An import merges the history with this device's or replaces it
// (the user chooses in the dialog); the page then reloads, with Undo in a snackbar.
const dataGroup = group('data', 'Export and import');
row(dataGroup, 'Export data', button('Export', { variant: 'tonal', size: 'small', iconName: 'download', onClick: exportData }), 'Settings, Insights history and timers, in one file');
const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
document.body.append(importInput);
row(dataGroup, 'Import data', button('Import', { variant: 'tonal', size: 'small', iconName: 'upload', onClick: () => (haptic('tap'), (importInput.value = ''), importInput.click()) }), 'From a file exported on this or another device');

function exportData() {
  haptic('confirm');
  saveTimers();
  const data = backup.backup(APP_VERSION);
  backup.download(data);
  const n = data.history.log.length;
  snack(`Exported ${n} ${n === 1 ? 'session' : 'sessions'}, your settings and timers`);
}

let importing = null; // { data, summary } of the file being imported
let importMode = 'merge';
// An import reloads the app: not while anything runs or rings.
const importBlocked = () => state.running || alarmOpen || state.timers.some((t) => t.running);
const importText = h('p', { class: 'dialog-text' });
const importBusy = h('p', { class: 'dialog-text import-busy' }, 'Stop your timers first: importing reloads the app.');
const importChoice = choiceGroup('What happens to this device’s history', [
  { value: 'merge', text: 'Merge' },
  { value: 'replace', text: 'Replace' },
], 'merge', (v) => (haptic('tick'), (importMode = v), syncImportNote(v)));
const importNote = h('p', { class: 'dialog-text import-note' });
function syncImportNote(mode) {
  importNote.textContent = mode === 'merge'
    ? 'Sessions from both are kept; ones already here are skipped. Settings and timers come from the file.'
    : 'This device becomes a copy of the file: its own history, settings and timers are replaced.';
}
const importDialog = makeDialog({
  title: 'Import data',
  content: [importText, importChoice, importNote, importBusy],
  cls: 'import-dialog',
  actions: [
    { text: 'Cancel' },
    {
      text: 'Import',
      confirm: true,
      keepOpen: true,
      onClick: () => {
        if (!importing || importBlocked()) return;
        leaving = true;
        haptic('confirm');
        backup.restore(importing.data, importMode, APP_VERSION);
        location.reload();
      },
    },
  ],
});
const importBtn = importDialog.querySelector('.dialog-actions m3e-button:last-child');

importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  const parsed = backup.parse(await file.text());
  if (!parsed) return snack("That file isn't a Material Timer export");
  importing = parsed;
  const s = parsed.summary;
  const since = s.first ? ` since ${new Date(`${s.first}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
  const when = s.exportedAt ? `Exported ${new Date(s.exportedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. ` : '';
  importText.textContent = `${when}${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'}${since} · ${s.timers} ${s.timers === 1 ? 'timer' : 'timers'} · settings.`;
  importMode = 'merge';
  importChoice.setValue('merge');
  syncImportNote('merge');
  const busy = importBlocked();
  importBusy.hidden = !busy;
  importBtn.disabled = busy;
  importDialog.show();
});

// After an import's reload: say what happened, with one Undo (back to before it).
{
  const note = backup.takeImportNote();
  if (note) {
    const what = note.mode === 'merge' ? `Imported and merged: ${note.added} new ${note.added === 1 ? 'session' : 'sessions'}` : 'Imported: this device now matches the file';
    setTimeout(() => snack(what, { action: 'Undo', duration: 8000, onAction: () => backup.undo() && ((leaving = true), location.reload()) }), 700);
  }
}

// ---- Insights ------------------------------------------------------------------

// Short runs (a start and a quick stop) clutter Insights: a run shorter than this
// makes no entry. "Remove short entries" applies it to what is already recorded.
hist.setMinSecs(settings.minEntrySecs);
onChange((key, v) => key === 'minEntrySecs' && hist.setMinSecs(v));
const insGroup = group('insights', 'Ignore sessions shorter than');
optionList(
  insGroup,
  'Ignore sessions shorter than',
  'minEntrySecs',
  [
    { value: 0, text: 'Keep every session' },
    { value: 5, text: '5 seconds' },
    { value: 10, text: '10 seconds' },
    { value: 30, text: '30 seconds' },
    { value: 60, text: '1 minute' },
  ],
);
const historyGroup = group('insights', 'History');
const removeShortBtn = button('Remove', {
  variant: 'tonal',
  size: 'small',
  iconName: 'delete',
  onClick: () => {
    const gone = hist.remove(hist.shortIds(settings.minEntrySecs));
    haptic('confirm');
    render();
    syncShortRow();
    if (!gone.length) return snack('No short entries');
    snack(`Removed ${gone.length} short ${gone.length === 1 ? 'entry' : 'entries'}`, { action: 'Undo', onAction: () => (haptic('tap'), hist.restore(gone), render(), syncShortRow()) });
  },
});
const removeShortNote = h('span', { class: 'settings__note' });
row(historyGroup, 'Remove short entries', removeShortBtn).querySelector('.settings__label').append(removeShortNote);
function syncShortRow() {
  const n = settings.minEntrySecs ? hist.shortIds(settings.minEntrySecs).length : 0;
  removeShortBtn.disabled = !n;
  removeShortNote.textContent = !settings.minEntrySecs
    ? 'Choose a length above first'
    : n
      ? `${n} recorded ${n === 1 ? 'entry is' : 'entries are'} shorter than ${settings.minEntrySecs < 60 ? `${settings.minEntrySecs} seconds` : '1 minute'}`
      : `None shorter than ${settings.minEntrySecs < 60 ? `${settings.minEntrySecs} seconds` : '1 minute'}`;
}
onChange((key) => key === 'minEntrySecs' && syncShortRow());
hist.onChange(syncShortRow);
syncShortRow();
row(historyGroup, 'Clear history', button('Clear', { variant: 'tonal', size: 'small', iconName: 'delete', onClick: () => clearHistoryDialog.show() }), 'Every day and session in Insights');

// ---- Clock ---------------------------------------------------------------------

const faceGroup = group('clock', 'Clock face');
choiceBlock(faceGroup, 'Style', 'clockFace', [
  { text: 'Digital', value: 'digital' },
  { text: 'Analog', value: 'analog' },
]);
const numbersRow = switchRow(faceGroup, 'Numbers on the dial', 'analogNumbers');

const formatGroup = group('clock', 'Time and date');
const clock24Row = switchRow(formatGroup, '24-hour time', 'clock24');
switchRow(formatGroup, 'Seconds', 'clockSeconds');
switchRow(formatGroup, 'Date', 'clockDate');

const tickGroup = group('clock', 'Ticking');
switchRow(tickGroup, 'Tick every second', 'tickSound', 'Starts after your first tap or key press');
const tickVolume = sliderBlock(tickGroup, 'tickVolume', { min: 5, max: 100, step: 5, text: (v) => `Tick volume · ${v}%`, ariaLabel: 'Tick volume' });

const elsewhereGroup = group('clock', 'In the other modes');
choiceBlock(elsewhereGroup, 'Small clock above the timer', 'miniClock', [
  { text: 'Off', value: 'off' },
  { text: 'Time', value: 'time' },
  { text: 'Time and date', value: 'datetime' },
]);

// ---- Focus and Timer -------------------------------------------------------------

const focusGroup = group('pomodoro', 'Lengths');
sliderBlock(focusGroup, 'focusMinutes', { min: 5, max: 90, step: 5, text: (v) => `Focus · ${v} min`, ariaLabel: 'Focus length' });
sliderBlock(focusGroup, 'shortMinutes', { min: 1, max: 30, text: (v) => `Short break · ${v} min`, ariaLabel: 'Short break length' });
sliderBlock(focusGroup, 'longMinutes', { min: 5, max: 60, step: 5, text: (v) => `Long break · ${v} min`, ariaLabel: 'Long break length' });
sliderBlock(focusGroup, 'cycleSessions', { min: 2, max: 8, text: (v) => `Long break after ${v} sessions`, ariaLabel: 'Focus sessions before a long break' });
const flowGroup = group('pomodoro', 'Between phases');
switchRow(flowGroup, 'Start the next phase automatically', 'autoStart', 'The sound plays once and the next phase begins, with no alarm to stop');

// The alarm and the progress style belong to both countdowns: the same settings show
// on the Focus and the Timer page, and stay in step.
const progressBlocks = [];
function countdownGroups(panel, other) {
  const alarmGroup = group(panel, 'Alarm', `Also used by ${other}`);
  optionList(
    alarmGroup,
    'Alarm sound',
    'alarmSound',
    sound.SOUNDS.map((o) => ({ text: o.text, value: o.value })),
    (v) => sound.playOnce(v, { volume: settings.alarmVolume, audio: els.alarmAudio }),
  );
  const alarmMore = subList(alarmGroup);
  sliderBlock(alarmMore, 'alarmVolume', { min: 0, max: 100, step: 5, text: (v) => `Volume · ${v}%`, ariaLabel: 'Alarm volume' });
  switchRow(alarmMore, 'Fade in', 'alarmFade', 'Starts quiet and rises over 10 seconds. Stops by itself after a minute');
  const progress = group(panel, 'Progress', `Also used by ${other}`);
  choiceBlock(progress, 'Show time passing as', 'progressStyle', [
    { text: 'Fill', value: 'fill' },
    { text: 'Wavy bar', value: 'wave' },
  ]);
  progressBlocks.push(progress.section);
}
countdownGroups('pomodoro', 'Timer');

const quickGroup = group('custom', 'Quick timers');
const clearRecents = button('Clear', {
  variant: 'tonal',
  size: 'small',
  iconName: 'history',
  onClick: () => {
    const before = settings.recentTimers || [];
    haptic('confirm');
    set('recentTimers', []);
    buildPresets();
    snack('Recent timers cleared', { action: 'Undo', onAction: () => (haptic('tap'), set('recentTimers', before), buildPresets()) });
  },
});
row(quickGroup, 'Recent timers', clearRecents, 'Your last three timers show next to the presets');
countdownGroups('custom', 'Focus');

// ---- Stopwatch -----------------------------------------------------------------

const swGroup = group('stopwatch', 'Indicator');
switchRow(swGroup, 'Show an indicator', 'swIndicatorOn', 'Something that keeps moving while the stopwatch runs');
const swStyleList = optionList(swGroup, 'Indicator style', 'swIndicator', [
  { text: 'Pendulum', value: 'pendulum' },
  { text: 'Wave', value: 'wave' },
  { text: 'Dots', value: 'dots', note: 'One dot for each second of the minute' },
  { text: 'Ripple', value: 'ripple' },
]);
const swIdleRow = switchRow(swGroup, 'Keep it when the controls fade', 'swIndicatorIdle', 'While running, and in full screen');

// One container: a native modal <dialog>. On phones a full-screen page (an M3 top
// app bar: back and the title); from 600px a side sheet on the leading edge, beside
// the rail's Settings button (title
// and close; back while a section is open). m3e has no side sheet or full-screen
// dialog to use instead.
const sideBack = iconButton('arrow_back', 'Back', { onClick: () => (haptic('tap'), settingsBack()) });
const sideClose = iconButton('close', 'Close settings', { onClick: () => (haptic('tap'), closeSide()) });
const sideTitle = h('h2', { id: 'side-title' }, 'Settings');
const sideBody = h('div', { class: 'side-sheet__body' }, settingsEl);
const settingsSide = h('dialog', { class: 'side-sheet', 'aria-labelledby': 'side-title' }, h('header', { class: 'side-sheet__header' }, sideBack, sideTitle, sideClose), sideBody);
document.body.append(settingsSide);
// An alarm preview stops with Settings.
settingsSide.addEventListener('close', () => sound.stopPreview());
closesOnBack(settingsSide, () => closeSide(), { opened: 'mt-open', closed: 'close' });
settingsSide.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeSide();
});
settingsSide.addEventListener('click', (e) => {
  // A click on the scrim (the dialog's own box outside its content) closes it.
  if (e.target !== settingsSide) return;
  const r = settingsSide.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSide();
});
function closeSide() {
  if (!settingsSide.open || settingsSide.classList.contains('closing')) return;
  leavePage(); // its Back entry goes first
  if (reducedMotion()) return settingsSide.close();
  settingsSide.classList.add('closing');
  settingsSide.addEventListener(
    'animationend',
    () => {
      settingsSide.classList.remove('closing');
      settingsSide.close();
    },
    { once: true },
  );
}
const settingsOpen = () => settingsSide.open;

// Pages. A section page is a Back level of its own (pageLevel), so Back returns to
// the list; the list's Back closes Settings. Pages change on M3's shared axis X: the
// old one slides a little toward the side it leaves and fades, the new one comes in
// from the other side.
let settingsPage = 'home';
const pageLevel = document.createElement('span');
closesOnBack(pageLevel, () => showSettingsPage('home', { fromBack: true }), { opened: 'mt-open', closed: 'mt-close' });
function leavePage() {
  if (settingsPage !== 'home') pageLevel.dispatchEvent(new Event('mt-close'));
}
function settingsBack() {
  if (settingsPage === 'home') closeSide();
  else showSettingsPage('home');
}
function showSettingsPage(id, { fromBack = false, instant = false } = {}) {
  if (id === settingsPage) return;
  const from = settingsPage === 'home' ? settingsHomeWrap : panels[settingsPage];
  const to = id === 'home' ? settingsHomeWrap : panels[id];
  const forward = id !== 'home';
  if (forward && settingsPage === 'home') pageLevel.dispatchEvent(new Event('mt-open'));
  else if (!forward && !fromBack) pageLevel.dispatchEvent(new Event('mt-close'));
  const back = settingsPage; // the section we return from, to focus its link
  settingsPage = id;
  sideTitle.textContent = forward ? SETTINGS_PAGES.find((p) => p.id === id).label : 'Settings';
  settingsSide.classList.toggle('on-page', forward);
  from.hidden = true;
  to.hidden = false;
  sideBody.scrollTop = 0;
  if (!instant && !reducedMotion()) {
    // Shared axis X: the slide on the default spatial spring, the fade on default effects.
    const dx = forward ? 30 : -30;
    to.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], SPRING.defaultSpatial);
    to.animate([{ opacity: 0 }, { opacity: 1 }], SPRING.defaultEffects);
  }
  // Focus returns to the section left; its ring shows only after keyboard use.
  if (!forward && pageLinks[back]) pageLinks[back].focus({ preventScroll: true, focusVisible: lastInput === 'keyboard' });
}

let settingsUiReady = false;
function syncSettingsUI() {
  swatches.querySelectorAll('.swatch').forEach((b) => {
    const sel = b.dataset.hex.toLowerCase() === settings.seed.toLowerCase();
    b.classList.toggle('selected', sel);
    b.setAttribute('aria-checked', String(sel));
  });
  colourBlock.label.textContent = `Colour · ${presetName(settings.seed.toLowerCase())}`;
  switches.forEach(({ sw, key }) => sw.checked !== settings[key] && (sw.checked = settings[key]));
  groups.forEach(({ g, key }) => g.setValue(settings[key]));
  optionLists.forEach((sync) => sync());
  // Items that depend on a switch or a choice expand and collapse (seen, not snapped).
  const show = (el, on) => (settingsUiReady ? reveal(el, on) : (el.hidden = !on));
  show(psBlock, settings.powerSave);
  show(nightFrom.block, settings.nightLight);
  show(nightTo.block, settings.nightLight);
  show(numbersRow, settings.clockFace === 'analog');
  show(swStyleList, settings.swIndicatorOn);
  show(swIdleRow, settings.swIndicatorOn);
  show(tickVolume.block, settings.tickSound);
  // 24-hour time only changes digits: the digital face, or the small clock in the other modes.
  show(clock24Row, settings.clockFace === 'digital' || settings.miniClock !== 'off');
  // Notifications: say so when the browser blocks them for this site.
  if (notifyRow) {
    const note = notifyRow.querySelector('.settings__note');
    const blocked = Notification.permission === 'denied';
    const text = blocked ? "Blocked for this site in your browser's settings" : NOTIFY_NOTE;
    if (note && note.textContent !== text) note.textContent = text;
  }
  // Shortcuts need a keyboard.
  keysRow.hidden = touchOnly.matches;
  // The wavy bar is for wider windows; compact ones always use the fill.
  progressBlocks.forEach((g) => (g.hidden = isCompact()));
  clearRecents.disabled = !(settings.recentTimers || []).length;
  sliders.forEach((sl) => sl.sync());
  settingsUiReady = true;
}

/** Opens Settings on the page for the mode in use (Insights' while it is open). */
function openSettings() {
  if (settingsSide.open) return;
  syncSettingsUI();
  settingsSide.classList.toggle('full', isCompact());
  showSettingsPage('home', { instant: true });
  settingsSide.showModal();
  settingsSide.dispatchEvent(new Event('mt-open'));
  // Straight to the page for what is on screen; Back goes to the list.
  showSettingsPage(insightsOn ? 'insights' : state.mode, { instant: true });
}

// Digit size, on a phone: while the slider is being dragged the page fades away (all
// but the slider's card), so the digits behind it can be seen at their new size.
sizeSlider.slider.addEventListener('pointerdown', (e) => {
  if (!isCompact() || e.pointerType === 'mouse') return;
  settingsSide.classList.add('peek');
  document.body.classList.add('peeking');
  const end = () => {
    settingsSide.classList.remove('peek');
    document.body.classList.remove('peeking');
    document.removeEventListener('pointerup', end, true);
    document.removeEventListener('pointercancel', end, true);
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
});

// Changes that recolour the whole page (colour, theme, night light, typeface) cross-fade
// with a view transition, where the browser has one. Changes to the face alone fade
// through on the face (out, change, in): a page-wide snapshot taken while the settings
// sheet is open in the top layer flashed for a frame.
const PAGE_KEYS = new Set(['seed', 'theme', 'fontStyle', 'nightLight']);
const FACE_KEYS = new Set(['clockFace', 'analogNumbers', 'clock24', 'clockSeconds', 'clockDate', 'miniClock', 'swIndicator', 'swIndicatorOn', 'progressStyle']);
let viewTransition = null;
function withTransition(key, fn) {
  const still = reducedMotion() || document.hidden;
  if (FACE_KEYS.has(key) && !still) return fadeThrough(els.inner, fn);
  if (!PAGE_KEYS.has(key) || still || !document.startViewTransition || pip.window()) return fn();
  viewTransition?.skipTransition();
  viewTransition = document.startViewTransition(() => {
    fn();
  });
  viewTransition.finished.finally(() => (viewTransition = null));
}

// ---------------------------------------------------------------------------
// Full screen (desk / monitor mode): chrome fades while running or in Clock mode
// ---------------------------------------------------------------------------

let cvTimer = null;
/** How long the controls stay after the last input while running (calm, full screen). */
const CALM_MS = 5000;

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

function updateFsChrome() {
  if (!document.fullscreenElement) return;
  document.body.classList.add('cv');
  clearTimeout(cvTimer);
  if (state.running || state.mode === 'clock') cvTimer = setTimeout(() => document.body.classList.remove('cv'), CALM_MS);
}

// ---------------------------------------------------------------------------
// Calm: while a mode runs, the face's controls fade after a few seconds without
// input, so the time has the attention. The time, its indicator (Settings → Stopwatch
// → Keep it), the fill and the navigation stay. Any input brings them back; the first
// press on the faded face only wakes it, so a tap doesn't hit a control it can't see.
// The class is on #face, so it works in the PiP window too.
// ---------------------------------------------------------------------------

let calmTimer = null;
let calm = false;

const calmAllowed = () => settings.calmControls && state.running && state.mode !== 'clock' && !insightsOn && !alarmOpen && !timeEdit.open && !psActive;

function setCalm(on) {
  if (calm === on) return;
  calm = on;
  els.face.classList.toggle('calm', on);
}

/** Starts the wait, unless it is already counting or calm. */
function armCalm() {
  if (calm || calmTimer || !calmAllowed()) return;
  calmTimer = setTimeout(() => {
    calmTimer = null;
    if (!calmAllowed()) return;
    // A keyboard user working in the controls keeps them.
    const doc = els.face.ownerDocument;
    if (lastInput === 'keyboard' && els.face.contains(doc.activeElement) && doc.activeElement.closest('.soft')) return armCalm();
    setCalm(true);
  }, CALM_MS);
}

/** Input: the controls come back and the wait starts again. */
function wakeCalm() {
  clearTimeout(calmTimer);
  calmTimer = null;
  setCalm(false);
  armCalm();
}

/** From render(): ends calm when it no longer applies, starts the wait when it does. */
function syncCalm() {
  els.face.classList.toggle('keep-ind', settings.swIndicatorIdle);
  if (calmAllowed()) return armCalm();
  clearTimeout(calmTimer);
  calmTimer = null;
  setCalm(false);
}

function watchCalm(doc) {
  doc.addEventListener(
    'pointerdown',
    (e) => {
      if (calm && els.face.contains(e.target)) {
        // The first press only wakes the controls; its click is swallowed too.
        e.preventDefault();
        e.stopPropagation();
        const swallow = (c) => (c.stopPropagation(), c.preventDefault());
        doc.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => doc.removeEventListener('click', swallow, true), 600);
      }
      wakeCalm();
    },
    true,
  );
  doc.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && wakeCalm(), { passive: true });
  ['keydown', 'wheel', 'focusin'].forEach((ev) => doc.addEventListener(ev, wakeCalm, { passive: true }));
}
watchCalm(document);

document.addEventListener('fullscreenchange', () => {
  const fs = !!document.fullscreenElement;
  document.body.classList.toggle('fs', fs);
  actions.forEach((a) => {
    if (!a.fs) return;
    a.fs.setIcon(fs ? 'fullscreen_exit' : 'fullscreen');
    a.fs.setLabel(fs ? 'Exit full screen' : 'Full screen');
  });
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

/** The browser's UI colour follows the face: the break surface on a break, black in power save. */
function syncChromeColor() {
  const phase = engine.phase();
  setChromeColor(psActive ? 'black' : phase === 'short' || phase === 'long' ? 'break' : 'surface');
}

function wakeUp() {
  if (!psActive) return;
  psActive = false;
  document.body.classList.remove('ps-active');
  syncChromeColor();
  pendulum.sync();
  indicators.sync();
}

/** Everything but the dim time goes: open sheets, dialogs and snackbars close too. */
function enterPowerSave() {
  psActive = true;
  closeInsights();
  if (settingsSide.open) {
    leavePage();
    settingsSide.close();
  }
  if (keypadSheet.open) keypadSheet.hide();
  dialogs.forEach((d) => d.isOpen() && d.hide());
  M3eSnackbar.dismiss();
  if (timeEdit.open) closeTimeEdit();
  document.body.classList.add('ps-active');
  syncChromeColor();
  pendulum.sync();
  indicators.sync();
}

function resetIdle() {
  wakeUp();
  clearTimeout(psTimer);
  if (settings.powerSave) psTimer = setTimeout(enterPowerSave, settings.powerSaveMinutes * 60000);
}

/** Input on a document (the page, or the PiP window's) counts as activity. */
function watchIdle(doc) {
  doc.addEventListener(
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
  ['pointermove', 'keydown', 'wheel'].forEach((ev) => doc.addEventListener(ev, resetIdle, { passive: true }));
}
watchIdle(document);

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

window.addEventListener('pagehide', () => hist.flush());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hist.flush();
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
  ['L', 'Lap (Stopwatch)'],
  ['A', 'Add a timer (Timer)'],
  ['↑ ↓', 'Focus length ± 5 min'],
  ['T', 'Set a timer'],
  ['1 2 3 4', 'Clock, Focus, Timer, Stopwatch'],
  ['5', 'Insights'],
  ['F', 'Full screen'],
  ['P', 'Picture-in-picture'],
  ['C', 'Copy a link to this timer'],
  ['Esc', 'Stop the alarm, close a dialog'],
  ['?', 'This list'],
];

const shortcutList = h('dl', { class: 'shortcuts' });
for (const [keys, what] of SHORTCUTS) {
  shortcutList.append(h('dt', { html: keys.split(' ').map((k) => `<kbd>${k}</kbd>`).join('') }), h('dd', {}, what));
}
const shortcutsDialog = makeDialog({ title: 'Keyboard shortcuts', content: [shortcutList], actions: [{ text: 'Close' }], cls: 'shortcuts-dialog' });

function openShortcuts() {
  if (shortcutsDialog.isOpen()) return;
  shortcutsDialog.show();
}

const inOverlay = (t) => t?.closest?.('input, textarea, select, [contenteditable], dialog, m3e-dialog, m3e-bottom-sheet') || t?.isContentEditable;

function onKey(e) {
  if (keypadOpen()) {
    if (e.target === kpName.input) return; // typing the name
    if (e.key >= '0' && e.key <= '9') {
      keyInput(e.key);
      e.preventDefault();
    } else if (e.key === 'Backspace') {
      keyInput('back');
      e.preventDefault();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commitKeypad();
    }
    return;
  }
  const t = e.target;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (inOverlay(t) || dialogs.some((d) => d.isOpen()) || settingsOpen()) return;
  if (alarmOpen && (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault();
    stopAlarm(true);
    return;
  }
  const k = e.key.toLowerCase();
  // Over Insights only the destinations, Esc and ? work: the timer keys would act unseen.
  if (insightsOn) {
    if (e.key === 'Escape') return closeInsights();
    if (!((k >= '1' && k <= '4') || k === '?')) return;
    if (k !== '?') closeInsights();
  }
  if (k === '5' && !e.shiftKey) openInsights();
  else if (k === ' ' && !t.closest?.('button, m3e-button, m3e-icon-button')) {
    e.preventDefault();
    toggleRun();
  } else if (k === 'r') doReset();
  else if (k === 'f' && document.fullscreenEnabled) toggleFullscreen();
  else if (k === 'p' && pipAllowed()) pip.toggle().catch(() => {});
  else if (k === 'n') doSkip();
  else if (k === 'l') doLap();
  else if (k === 'a' && state.mode === 'custom') doAddTimer();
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
      executeModeSwitch('custom').then(openTimeEdit);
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
    if (win) {
      // Shortcuts, power save and the input type also work in the PiP window: the
      // tab behind it may be hidden, and would otherwise black out while in use.
      win.addEventListener('keydown', onKey);
      trackInput(win.document);
      watchIdle(win.document);
      watchCalm(win.document);
      resetIdle();
    }
    // Smaller controls in the small window.
    const inWin = open && !!win;
    playBtn.setAttribute('size', inWin ? 'medium' : playSize());
    resetBtn.setAttribute('size', inWin ? 'small' : 'medium');
    skipBtn.setAttribute('size', inWin ? 'small' : 'medium');
    actions.forEach((a) => a.pipBtn && a.pipBtn.setIcon(open ? 'pip_exit' : 'picture_in_picture_alt'));
    pendulum.restart();
    indicators.restart();
    measureTrim();
    render();
  },
});

$('pip-return-slot').append(button('Back to tab', { variant: 'tonal', size: 'medium', iconName: 'pip_exit', onClick: () => pip.close() }));

// Rail (≥600px) and top bar (compact) each get their own action buttons.
const railActions = makeActions();
const topActions = makeActions();
const actions = [railActions, topActions];
els.rail.append(rail, h('div', { class: 'rail-actions' }, ...railActions.all));
els.topActions.append(...topActions.all);

// ---------------------------------------------------------------------------
// Layout. Compact windows: the time sits at the centre of the space between the
// top bar and the navigation bar, measured (not guessed), whatever their heights.
// The digits' box is trimmed to the glyphs (cap height to baseline), so the gap
// above the time and the gap below it are equal and mean what they look like.
// ---------------------------------------------------------------------------

const roomObserver = new ResizeObserver(() => {
  const compact = isCompact();
  const top = compact ? els.topBar.getBoundingClientRect().height : 0;
  const bottom = compact ? els.bottomNav.getBoundingClientRect().height : 0;
  // On the root, so the snackbar (outside #app) can sit above the navigation bar too.
  document.documentElement.style.setProperty('--top-room', `${Math.round(top)}px`);
  document.documentElement.style.setProperty('--bottom-room', `${Math.round(bottom)}px`);
});
roomObserver.observe(els.topBar);
roomObserver.observe(els.bottomNav);

/** Measures the font's space above the digits and below their baseline, as fractions of 1em. */
function measureTrim() {
  const win = els.time.ownerDocument.defaultView || window;
  const cs = win.getComputedStyle(els.time);
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return;
  c.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
  const m = c.measureText('0123456789');
  const asc = m.fontBoundingBoxAscent;
  const desc = m.fontBoundingBoxDescent;
  if (!asc || !m.actualBoundingBoxAscent) return;
  // line-height 1: the line box is 1em, the font's content area sits in it centred.
  const half = (100 - (asc + desc)) / 2;
  const top = (half + asc - m.actualBoundingBoxAscent) / 100;
  const bottom = (half + desc - Math.max(0, m.actualBoundingBoxDescent)) / 100;
  els.time.style.setProperty('--trim-top', top.toFixed(4));
  els.time.style.setProperty('--trim-bottom', bottom.toFixed(4));
}
measureTrim();
document.fonts?.ready.then(() => {
  measureTrim();
  followFill();
});
document.fonts?.addEventListener?.('loadingdone', () => measureTrim());

// ---------------------------------------------------------------------------
// Settings reactions
// ---------------------------------------------------------------------------

const DURATION_KEYS = new Set(['focusMinutes', 'shortMinutes', 'longMinutes', 'cycleSessions']);
const QUIET_KEYS = new Set(['lastMode', 'recentTimers', 'customSeconds', 'customName', 'tickVolume']);

onChange((key, value) => {
  if (key === 'powerSave' || key === 'powerSaveMinutes') resetIdle();
  if (key === 'wakeLock') syncWakeLock();
  if (key === 'notify' && value) askNotificationPermission(); // the switch itself is a gesture
  if (key === 'swIndicatorIdle') document.body.dataset.swIdle = String(value);
  if (key === 'tickSound' || key === 'tickVolume') {
    sound.unlock(); // the switch itself is a gesture
    syncTicking();
  }
  if (key === 'fontStyle') {
    measureTrim();
    digits.reset();
  }
  if (DURATION_KEYS.has(key)) engine.refreshDurations();
  if (key === 'seed' || key === 'theme' || key === 'nightLight') syncChromeColor();
  syncSettingsUI();
  if (!QUIET_KEYS.has(key)) render();
});

[shortQuery, tinyQuery].forEach((q) => q.addEventListener('change', () => !pip.window() && playBtn.setAttribute('size', playSize())));
compactQuery.addEventListener('change', () => {
  if (!pip.window()) playBtn.setAttribute('size', playSize());
  // An open Settings turns into the full-screen page or the side sheet.
  settingsSide.classList.toggle('full', isCompact());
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

document.body.dataset.swIdle = String(settings.swIndicatorIdle);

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
// The timers from last time: running ones carry on in Timer mode (not over a link's time).
let endedWhileAway = [];
try {
  const saved = JSON.parse(localStorage.getItem(TIMERS_KEY));
  if (saved) endedWhileAway = engine.loadTimers(saved, { resume: firstMode === 'custom' && !fromUrl.seconds });
} catch {}
if (fromUrl.seconds) setCustom(fromUrl.seconds, fromUrl.name || 'Custom Timer');
else if (fromUrl.name && fromUrl.mode === 'custom') setCustom(state.customDur, fromUrl.name);
if (state.running) scheduleCompletion();
if (endedWhileAway.length) {
  const at = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  setTimeout(() => snack(endedWhileAway.map((t) => `${t.name} ended at ${at.format(t.at)}`).join(' · '), { duration: 8000 }), 600);
}

// Night light and the day's focus count follow the clock, whatever the mode.
setInterval(() => {
  if (syncNight()) {
    syncChromeColor();
    render();
  } else {
    trackHistory(); // checkpoints a long run
    renderToday();
  }
}, 20000);

// Audio may only start after a gesture: unlock it on the first one.
const unlockAudio = () => {
  sound.unlock();
  ['pointerdown', 'keydown'].forEach((ev) => document.removeEventListener(ev, unlockAudio, true));
};
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, unlockAudio, true));

// The colour split over the fill depends on the layout: the face's and the digits'.
const splitObserver = new ResizeObserver(() => (followFill(), layoutLaps()));
[els.face, els.tMove, els.subline].forEach((el) => splitObserver.observe(el));
syncSettingsUI();
render();
resetIdle();
syncWakeLock();
document.body.classList.add('ready');

// For automated checks only: read-only view of the state.
window.__mt = { state, engine, settings, pip, sound: sound.debug, night: isNight, indicator: indicators.debug, digits: () => digits.cells().map((c) => c.ch).join('') };
