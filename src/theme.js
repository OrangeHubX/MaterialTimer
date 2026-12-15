// Colour (M3 2025 colour spec, tonal-spot variant, generated at build time for each
// preset seed by scripts/schemes.mjs), light/dark/system mode, night light, and the
// Allo roundness. Applied to the main document and to any extra document (the
// Document Picture-in-Picture window).
import { settings, onChange } from './settings.js';
import { installSprite } from './icons.js';

/** { names: { [seed]: 'Clay' }, schemes: { [seed]: { light: {'--md-sys-color-…': '#hex', '--app-break-…': '#hex'}, dark } }, night } */
const BUILT = __SCHEMES__;
export const PRESET_SEEDS = Object.keys(BUILT.schemes);
export const presetName = (seed) => BUILT.names[seed] || seed;

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const docs = new Set([document]);
let night = false;

export const isDark = () => night || (settings.theme === 'system' ? darkQuery.matches : settings.theme === 'dark');
export const isNight = () => night;

/** True when night light is on and the local hour is inside its window (which may wrap midnight). */
export function nightDue(now = new Date()) {
  if (!settings.nightLight) return false;
  const h = now.getHours();
  const { nightFrom: from, nightTo: to } = settings;
  if (from === to) return true;
  return from < to ? h >= from && h < to : h >= from || h < to;
}

const currentSeed = () => (BUILT.schemes[settings.seed?.toLowerCase()] ? settings.seed.toLowerCase() : PRESET_SEEDS[0]);

/** The scheme in use: { vars, key }. */
export function currentScheme() {
  if (night) return { vars: BUILT.night, key: 'night' };
  const mode = isDark() ? 'dark' : 'light';
  return { vars: BUILT.schemes[currentSeed()][mode], key: `${currentSeed()}-${mode}` };
}

function applyTo(doc) {
  const { vars, key } = currentScheme();
  const dark = isDark();
  const root = doc.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.font = settings.fontStyle;
  root.style.setProperty('--time-scale', String(settings.timeScale / 100));
  // Components that draw on canvas (the wavy progress bar) re-read their colours
  // when a data-theme attribute changes.
  root.dataset.theme = `mt-${key}`;
  root.toggleAttribute('data-night', night);
  root.style.colorScheme = dark ? 'dark' : 'light';
  installSprite(doc, settings.fontStyle);
  syncChrome(doc);
}

// The browser's own UI colour (Android's status and toolbar): the page surface, the
// break surface on a break, black in power save.
let chrome = 'surface';
function syncChrome(doc = document) {
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const { vars } = currentScheme();
  meta.content = chrome === 'black' ? '#000000' : chrome === 'break' ? vars['--app-break-surface'] : vars['--md-sys-color-surface'];
}

/** 'surface' | 'break' | 'black' */
export function setChromeColor(kind) {
  if (kind === chrome) return;
  chrome = kind;
  syncChrome();
}

export function applyTheme() {
  docs.forEach(applyTo);
}

/** Re-checks the night-light window; returns true if it changed. */
export function syncNight(now = new Date()) {
  const due = nightDue(now);
  if (due === night) return false;
  night = due;
  applyTheme();
  return true;
}

/** Keeps another document (a PiP window) themed like the page until it is removed. */
export function attachDocument(doc) {
  docs.add(doc);
  applyTo(doc);
  return () => docs.delete(doc);
}

darkQuery.addEventListener('change', () => settings.theme === 'system' && applyTheme());
onChange((key) => {
  if (key === 'seed' || key === 'theme' || key === 'fontStyle' || key === 'timeScale') applyTheme();
  if (key === 'nightLight' || key === 'nightFrom' || key === 'nightTo') {
    if (!syncNight()) applyTheme();
  }
});

night = nightDue();
