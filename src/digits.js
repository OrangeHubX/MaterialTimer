// Rolling digits: the time is drawn one cell per character, and a digit that changes
// rolls to its new value (the old glyph slides out, the new one slides in) on the M3
// Expressive fast spatial spring, like an odometer. Countdowns roll down, count-ups roll up.
//
// Two layers hold the same cells: the base layer (.t-wrap, read by checks and screen
// readers through #time's label) and an aria-hidden copy (.t-over) clipped to where the
// progress fill is under the digits, painted in the fill's on-colour. Both roll together.
//
// A cell's text is always its current character, so textContent is the plain time; the
// outgoing character is drawn by ::after from data-prev while it rolls away.
import { SPRING, reducedMotion } from './ui.js';

/**
 * @param {HTMLElement[]} layers  elements that each get a copy of the cells
 */
/** Must match --roll-fade in app.css. */
const ROLL_FADE = '0.22em';

export function createDigits(layers) {
  let shape = ''; // the structure of the current cells: segment classes and lengths
  let cells = []; // per layer: [{ d, g, ch }]

  function build(segments) {
    cells = layers.map((layer) => {
      const list = [];
      layer.replaceChildren(
        ...segments.map((seg) => {
          const s = document.createElement('span');
          s.className = `seg ${seg.cls || ''}`;
          for (const ch of seg.text) {
            const d = document.createElement('span');
            d.className = /\d/.test(ch) ? 'd' : 'd sep';
            const g = document.createElement('span');
            g.className = 'g';
            g.textContent = ch;
            d.append(g);
            s.append(d);
            list.push({ d, g, ch });
          }
          return s;
        }),
      );
      return list;
    });
  }

  /**
   * @param {{text: string, cls?: string}[]} segments
   * @param {'up'|'down'|null} dir  roll direction for changed digits; null: no motion
   */
  function render(segments, dir = null) {
    const next = segments.map((s) => `${s.cls || ''}:${s.text.length}`).join('|');
    if (next !== shape) {
      shape = next;
      build(segments);
      return;
    }
    const chars = segments.map((s) => s.text).join('');
    const animate = dir && !reducedMotion();
    for (const list of cells) {
      [...chars].forEach((ch, i) => {
        const c = list[i];
        if (c.ch === ch) return;
        const prev = c.ch;
        c.ch = ch;
        c.g.textContent = ch;
        if (!animate || !/\d/.test(ch)) return;
        c.g.getAnimations().forEach((a) => a.cancel());
        c.d.dataset.dir = dir;
        c.g.dataset.prev = prev;
        c.d.classList.add('rolling');
        // One cell plus the fade band (--roll-fade in app.css): the glyph that comes
        // in starts, and the one that goes out ends, wholly outside the cell's
        // visible box. At only 100% the glyph's ink already showed in the band.
        const from = dir === 'down' ? `calc(-100% - ${ROLL_FADE})` : `calc(100% + ${ROLL_FADE})`;
        const a = c.g.animate([{ transform: `translateY(${from})` }, { transform: 'translateY(0)' }], SPRING.fastSpatial);
        a.onfinish = a.oncancel = () => {
          if (c.g.getAnimations().length) return;
          c.d.classList.remove('rolling');
          delete c.g.dataset.prev;
        };
      });
    }
  }

  return {
    render,
    /** The base layer's cells, for the keypad's flight into place. */
    cells: () => (cells[0] || []).map((c) => ({ el: c.d, ch: c.ch })),
    /** Forget the structure: the next render rebuilds without motion. */
    reset: () => (shape = ''),
  };
}
