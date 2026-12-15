// Generates the colour schemes for the preset seeds at build time (M3 2025 colour
// spec, tonal-spot variant), so the page needs no colour library at run time.
import { applyScheme, createScheme, tonalSpot } from 'material/theme/2025';

export const PRESET_SEEDS = ['#4c8346', '#1a6ca8', '#b5264c', '#6750a4', '#b25e02', '#006b5f'];

export function buildSchemes() {
  const out = {};
  for (const seed of PRESET_SEEDS) {
    out[seed] = {};
    for (const mode of ['light', 'dark']) {
      const vars = {};
      const target = { style: { setProperty: (k, v) => (vars[k] = v) } };
      applyScheme(createScheme(seed, { variant: tonalSpot, mode, spec: '2025' }), target);
      out[seed][mode] = vars;
    }
  }
  return out;
}
