// Generates the colour schemes for the preset seeds at build time (M3 2025 colour
// spec, tonal-spot variant), so the page needs no colour library at run time, and
// checks every foreground/background pair the app draws for WCAG contrast. The build
// fails if a pair falls short.
import { applyScheme, createScheme, tonalSpot } from 'material/theme/2025';

/** Warm presets. Tonal-spot takes the neutrals from the seed's hue, so warm seeds give warm surfaces. */
export const PRESETS = [
  { name: 'Clay', seed: '#b5654a' },
  { name: 'Sage', seed: '#6f8f5c' },
  { name: 'Honey', seed: '#b8862b' },
  { name: 'Rose', seed: '#b05c76' },
  { name: 'Lavender', seed: '#7d6bb0' },
  { name: 'Sea', seed: '#3d8590' },
];

/** Night light: the dark scheme of this seed, whatever preset is picked. */
export const NIGHT_SEED = '#b8862b';

/**
 * [foreground role, background role, minimum ratio, where]. 4.5:1 for text (WCAG 1.4.3),
 * 3:1 for display-size text and graphics (1.4.3 large text, 1.4.11 non-text).
 */
export const PAIRS = [
  ['on-surface', 'surface', 4.5, 'digits, labels on the face'],
  ['on-surface', 'surface-container', 4.5, 'rail labels, page'],
  ['on-surface', 'surface-container-low', 4.5, 'sheets'],
  ['on-surface', 'surface-container-high', 4.5, 'alarm title, dialogs'],
  ['on-surface-variant', 'surface', 4.5, 'date, hints, notes'],
  ['on-surface-variant', 'surface-container', 4.5, 'rail labels'],
  ['on-surface-variant', 'surface-container-low', 4.5, 'settings notes'],
  ['primary', 'surface', 3, 'digits (display size)'],
  ['primary', 'surface-container', 3, 'digits on the page (display size)'],
  ['primary', 'surface-container-low', 4.5, 'settings section titles'],
  ['primary', 'surface', 4.5, 'settings section titles on the full-screen page'],
  ['on-error-container', 'error-container', 3, 'Insights: the bin under a swiped entry'],
  ['error', 'surface-container-high', 4.5, 'import dialog: stop your timers first'],
  ['on-surface-variant', 'surface-container-high', 4.5, 'dialog text'],
  ['on-primary', 'primary', 4.5, 'filled buttons'],
  ['on-secondary-container', 'secondary-container', 4.5, 'tonal buttons'],
  ['on-primary-container', 'primary-container', 4.5, 'digits over the focus fill'],
  ['on-tertiary-container', 'tertiary-container', 4.5, 'digits over the break fill'],
  ['primary', 'surface-container-high', 3, 'analog hour hand on the dial'],
  ['on-surface', 'surface-container-high', 3, 'analog minute hand on the dial'],
  ['tertiary', 'surface-container-high', 3, 'analog second hand on the dial'],
  ['on-tertiary', 'tertiary', 4.5, 'play button on breaks'],
  ['--app-on-break-container', '--app-break-container', 4.5, 'digits over the break fill'],
  ['--app-break-accent', '--app-break-surface', 3, 'digits on a break (display size)'],
  ['on-surface', '--app-break-surface', 4.5, 'labels on a break'],
  ['on-surface-variant', '--app-break-surface', 4.5, 'date, today line on a break'],
  ['on-surface-variant', '--app-break-container', 3, 'outlines and hints over the break fill'],
  ['on-surface', 'surface-container-highest', 4.5, 'keypad keys'],
  ['--app-on-break-tonal', '--app-break-tonal', 4.5, 'tonal buttons on a break'],
  ['on-surface-variant', '--app-break-bar', 4.5, 'nav labels on a break'],
  ['on-surface', '--app-break-bar', 4.5, 'nav active label on a break'],
  ['--app-on-break-tonal', '--app-break-bar', 4.5, 'nav active icon on a break'],
  ['on-surface', 'surface-container-high', 4.5, 'dialog text, side sheet'],
  ['inverse-on-surface', 'inverse-surface', 4.5, 'slider value label, snackbar'],
  ['outline', 'surface-container-low', 3, 'keypad digits not typed yet (display size)'],
  ['on-surface', 'surface-bright', 4.5, 'settings list items'],
  ['on-surface-variant', 'surface-bright', 4.5, 'settings notes in list items'],
  ['on-surface-variant', 'surface-container-high', 4.5, 'analog numerals on the dial'],
  ['primary', 'primary-container', 3, 'play button over the focus fill (non-text, clustered)'],
  ['tertiary', '--app-break-container', 3, 'play button over the break fill (non-text, clustered)'],
  ['primary-container', 'on-primary-container', 4.5, 'icons of tonal buttons over the fill'],
  ['on-surface', 'surface-container-high', 4.5, 'lap rows'],
  ['on-error-container', 'error-container', 4.5, 'slowest lap label'],
  ['secondary', 'surface-container', 3, 'Insights bars short of the goal'],
  ['primary', 'surface-container', 3, 'Insights bars that hit the goal, intention bars, tile icons'],
  ['on-surface-variant', 'surface-container', 3, 'Insights goal line'],
  ['on-secondary-container', 'secondary-container', 4.5, "Insights today's day label, log icons"],
  ['on-primary-container', 'primary-container', 4.5, 'Insights week card'],
  ['primary', 'primary-container', 3, 'Insights week progress'],
  ['primary', 'secondary-container', 3, "the face timer's ring on its card"],
  ['on-surface-variant', 'surface-container-high', 4.5, 'timer card names and buttons'],
  // The focus indicator (--focus-ring, 3px secondary) on every surface it is drawn over.
  ['secondary', 'surface', 3, 'focus ring on the face and the full-screen settings page'],
  ['secondary', 'surface-container', 3, 'focus ring on the page around the face'],
  ['secondary', 'surface-container-low', 3, 'focus ring in the side sheet'],
  ['secondary', 'surface-bright', 3, 'focus ring on settings list items'],
  ['secondary', 'surface-container-high', 3, 'focus ring on timer cards and dialogs'],
  ['secondary', '--app-break-surface', 3, 'focus ring on the face on a break'],
];

/** Night light draws the digits in on-surface-variant, dimmer than on-surface. */
export const NIGHT_PAIRS = [
  ['on-surface-variant', 'surface', 4.5, 'night digits'],
  ['on-primary-container', 'primary-container', 4.5, 'night digits over the fill'],
  ['--app-on-break-container', '--app-break-container', 4.5, 'night digits over the break fill'],
  ['on-surface-variant', '--app-break-surface', 4.5, 'night digits on a break'],
];

const hex = (argb) => `#${(argb & 0xffffff).toString(16).padStart(6, '0')}`;

/**
 * The 2025 scheme, plus the break roles, all from the scheme's own tertiary palette:
 * - break surface: the face on a break, a tertiary-tinted surface (tone 95 light,
 *   15 dark), so a break is obvious at a glance;
 * - break accent: the digits on a break. Light uses tertiary. Dark 2025 tertiary is
 *   nearly white, so dark takes tone 80, which keeps the hue visible;
 * - break container: the fill. Dark 2025 schemes put tertiary-container at a light
 *   tone, which would flood a dark room with light, so dark schemes take tone 30 (the
 *   classic M3 dark container tone) with tone 90 on it.
 */
function schemeVars(seed, mode) {
  const vars = {};
  // material's generator writes --mtrl-sys-color-*; @m3e/web reads the standard
  // --md-sys-color-* roles, so the keys are renamed.
  const target = { style: { setProperty: (k, v) => (vars[k.replace('--mtrl-sys-', '--md-sys-')] = v) } };
  const scheme = createScheme(seed, { variant: tonalSpot, mode, spec: '2025' });
  applyScheme(scheme, target);
  const dark = mode === 'dark';
  vars['--app-break-container'] = dark ? hex(scheme.tertiaryPalette.tone(30)) : vars['--md-sys-color-tertiary-container'];
  vars['--app-on-break-container'] = dark ? hex(scheme.tertiaryPalette.tone(90)) : vars['--md-sys-color-on-tertiary-container'];
  vars['--app-break-surface'] = hex(scheme.tertiaryPalette.tone(dark ? 15 : 95));
  vars['--app-break-accent'] = dark ? hex(scheme.tertiaryPalette.tone(80)) : vars['--md-sys-color-tertiary'];
  // Tonal buttons and the nav's active pill on a break: a tertiary tone that stands
  // apart from both the break surface and the break fill (which sit at 88-95 in light
  // schemes and 15/30 in dark ones).
  vars['--app-break-tonal'] = hex(scheme.tertiaryPalette.tone(dark ? 40 : 80));
  vars['--app-on-break-tonal'] = hex(scheme.tertiaryPalette.tone(dark ? 95 : 10));
  // The navigation bar and top bar on a break: a tertiary-tinted surface container.
  vars['--app-break-bar'] = hex(scheme.tertiaryPalette.tone(dark ? 20 : 90));
  return vars;
}

export function buildSchemes() {
  const schemes = {};
  for (const { seed } of PRESETS) schemes[seed] = { light: schemeVars(seed, 'light'), dark: schemeVars(seed, 'dark') };
  return {
    names: Object.fromEntries(PRESETS.map((p) => [p.seed, p.name])),
    schemes,
    night: schemeVars(NIGHT_SEED, 'dark'),
  };
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Returns the failing pairs, [] when every pair passes. */
export function checkContrast(built, pairs = PAIRS, nightPairs = NIGHT_PAIRS) {
  const fails = [];
  const role = (vars, r) => vars[r.startsWith('--') ? r : `--md-sys-color-${r}`];
  const run = (label, vars, list) => {
    for (const [fg, bg, min, where] of list) {
      const ratio = contrast(role(vars, fg), role(vars, bg));
      if (ratio < min) fails.push(`${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${min}:1 (${where})`);
    }
  };
  for (const [seed, modes] of Object.entries(built.schemes)) {
    for (const [mode, vars] of Object.entries(modes)) run(`${built.names[seed]} ${mode}`, vars, pairs);
  }
  run('Night', built.night, [...pairs, ...nightPairs]);
  return fails;
}
