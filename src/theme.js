// Colour (M3 2025 colour spec, tonal-spot variant, generated at build time for each
// preset seed by scripts/schemes.mjs), light/dark/system mode, and the Allo roundness.
// Applied to the main document and to any extra document (the Document
// Picture-in-Picture window).
import { settings, onChange } from './settings.js';
import { installSprite } from './icons.js';

/** { [seed]: { light: { '--mtrl-sys-color-…': '#hex' }, dark: {…} } } */
const SCHEMES = __SCHEMES__;
export const PRESET_SEEDS = Object.keys(SCHEMES);

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const docs = new Set([document]);

export const isDark = () => (settings.theme === 'system' ? darkQuery.matches : settings.theme === 'dark');

function applyTo(doc) {
  const dark = isDark();
  const seed = SCHEMES[settings.seed?.toLowerCase()] ? settings.seed.toLowerCase() : PRESET_SEEDS[0];
  const vars = SCHEMES[seed][dark ? 'dark' : 'light'];
  const root = doc.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.font = settings.fontStyle;
  root.style.colorScheme = dark ? 'dark' : 'light';
  installSprite(doc, settings.fontStyle);
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = vars['--mtrl-sys-color-surface'];
}

export function applyTheme() {
  docs.forEach(applyTo);
}

/** Keeps another document (a PiP window) themed like the page until it is removed. */
export function attachDocument(doc) {
  docs.add(doc);
  applyTo(doc);
  return () => docs.delete(doc);
}

darkQuery.addEventListener('change', () => settings.theme === 'system' && applyTheme());
onChange((key) => {
  if (key === 'seed' || key === 'theme' || key === 'fontStyle') applyTheme();
});
