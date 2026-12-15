// Small helpers for building the UI out of @m3e/web elements and plain DOM.
import { icon } from './icons.js';

/**
 * Creates an element. `props`: `class`, `style` (string), `text`, `html`, `on` ({ event: fn }),
 * and attributes (true → empty attribute, false/null/undefined → none).
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'props') Object.assign(el, v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

/** An icon from the page's sprite, as an element. */
export function iconEl(name, slot) {
  const t = document.createElement('template');
  t.innerHTML = icon(name);
  const svg = t.content.firstElementChild;
  if (slot) svg.setAttribute('slot', slot);
  return svg;
}

/**
 * An m3e icon button. `opts`: variant (standard|filled|tonal|outlined), size
 * (extra-small … extra-large), width (narrow|default|wide), shape (rounded|square), title.
 */
export function iconButton(name, label, opts = {}) {
  const { variant = 'standard', size = 'small', width, shape, title, onClick, class: cls } = opts;
  const b = h('m3e-icon-button', { variant, size, width, shape, 'aria-label': label, title: title ?? null, class: cls }, iconEl(name));
  if (onClick) b.addEventListener('click', onClick);
  b.setIcon = (n) => b.replaceChildren(iconEl(n));
  b.setLabel = (l) => b.setAttribute('aria-label', l);
  return b;
}

/** An m3e button with an optional leading icon. */
export function button(text, opts = {}) {
  const { variant = 'text', size = 'small', shape, iconName, onClick, class: cls } = opts;
  const b = h('m3e-button', { variant, size, shape, class: cls }, iconName ? iconEl(iconName, 'icon') : null, text);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/**
 * A connected button group with single, required selection (M3 Expressive: the
 * selected button morphs to a full round shape).
 * @param {{text: string, value: string, iconName?: string, class?: string}[]} options
 */
export function choiceGroup(label, options, value, onPick) {
  const g = h('m3e-button-group', { variant: 'connected', size: 'small', role: 'radiogroup', 'aria-label': label, class: 'choice-group' });
  const buttons = options.map((o) => {
    const b = h('m3e-button', { variant: 'tonal', size: 'small', toggle: true, selected: o.value === value, class: o.class, 'data-value': o.value }, o.iconName ? iconEl(o.iconName, 'icon') : null, o.text);
    // Required selection: the selected one can't be turned off by pressing it again.
    b.addEventListener('beforeinput', (e) => b.selected && e.preventDefault());
    b.addEventListener('change', () => {
      if (!b.selected) return;
      buttons.forEach((x) => x !== b && (x.selected = false));
      onPick(o.value);
    });
    return b;
  });
  g.append(...buttons);
  g.setValue = (v) => buttons.forEach((b) => (b.selected = b.dataset.value === v));
  return g;
}

/** M3 Expressive spring curves (app.css has the same values as CSS custom properties). */
export const SPRING = {
  fastSpatial: { duration: 425, easing: 'linear(0, 0.102, 0.323, 0.57, 0.784, 0.942, 1.039, 1.085, 1.094, 1.082, 1.06, 1.037, 1.018, 1.004, 0.995, 0.992, 0.991, 0.992, 0.995, 0.997, 0.999, 1, 1.001, 1.001, 1)' },
  defaultSpatial: { duration: 450, easing: 'linear(0, 0.055, 0.18, 0.332, 0.483, 0.619, 0.733, 0.823, 0.891, 0.94, 0.973, 0.994, 1.007, 1.013, 1.015, 1.015, 1.013, 1.011, 1.009, 1.006, 1.005, 1.003, 1.002, 1.001, 1)' },
  slowSpatial: { duration: 625, easing: 'linear(0, 0.056, 0.182, 0.335, 0.488, 0.624, 0.738, 0.827, 0.895, 0.943, 0.975, 0.996, 1.007, 1.013, 1.015, 1.015, 1.013, 1.011, 1.008, 1.006, 1.004, 1.003, 1.002, 1.001, 1)' },
  fastEffects: { duration: 175, easing: 'linear(0, 0.075, 0.227, 0.39, 0.537, 0.657, 0.751, 0.822, 0.874, 0.912, 0.939, 0.958, 0.971, 0.98, 0.987, 0.991, 0.994, 0.996, 0.997, 0.998, 0.999, 0.999, 0.999, 1, 1)' },
  defaultEffects: { duration: 250, easing: 'linear(0, 0.066, 0.203, 0.355, 0.496, 0.616, 0.713, 0.788, 0.845, 0.888, 0.92, 0.943, 0.96, 0.971, 0.98, 0.986, 0.99, 0.993, 0.995, 0.997, 0.998, 0.998, 0.999, 0.999, 1)' },
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduced.matches;

/**
 * Shows or hides an element with a height and opacity animation (expand/collapse),
 * so a settings row that appears or disappears is seen to do so.
 */
export function reveal(el, show) {
  if (!el) return;
  const shown = el._revealTarget ?? !el.hidden;
  if (shown === show) return;
  el._revealTarget = show;
  el.getAnimations().forEach((a) => a.cancel());
  // Nothing to see (closed sheet, reduced motion): just switch it.
  const visible = el.isConnected && (show ? el.parentElement?.getClientRects().length : el.getClientRects().length);
  if (reducedMotion() || !visible) {
    el.hidden = !show;
    return;
  }
  if (show) {
    el.hidden = false;
    const hgt = el.getBoundingClientRect().height;
    el.animate(
      [
        { height: '0px', opacity: 0, overflow: 'clip' },
        { height: `${hgt}px`, opacity: 1, overflow: 'clip' },
      ],
      // Small, quick: the fast effects curve (no overshoot on a height), a little longer.
      { duration: 250, easing: SPRING.fastEffects.easing },
    );
  } else {
    const hgt = el.getBoundingClientRect().height;
    const a = el.animate(
      [
        { height: `${hgt}px`, opacity: 1, overflow: 'clip' },
        { height: '0px', opacity: 0, overflow: 'clip' },
      ],
      { duration: SPRING.fastEffects.duration, easing: SPRING.fastEffects.easing },
    );
    a.onfinish = () => (el.hidden = true);
  }
}
