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
  // A new icon fades through (out on fast effects, in from 80% on fast spatial), so a
  // toggle's play ↔ pause, or the editor's ✓, changes in step with its shape instead
  // of in one frame. Asked again while the old one fades, the latest name wins.
  let shown = name;
  let out = null;
  b.setIcon = (n) => {
    if (n === shown) return;
    shown = n;
    const cur = b.querySelector(':scope > svg');
    if (!cur || reducedMotion() || !b.isConnected || b.ownerDocument.hidden) return b.replaceChildren(iconEl(n));
    if (out) return;
    out = cur.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_THROUGH.out, easing: SPRING.fastEffects.easing, fill: 'forwards' });
    out.finished
      .catch(() => {})
      .then(() => {
        out = null;
        const next = iconEl(shown);
        b.replaceChildren(next);
        next.animate([{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: SPRING.fastSpatial.duration, easing: SPRING.fastSpatial.easing });
      });
  };
  b.setLabel = (l) => b.setAttribute('aria-label', l);
  return b;
}

/**
 * Runs `fn` once an m3e button is no longer pressed. m3e keeps its pressed state for
 * at least 225ms (minPressedDuration), so after a quick click the button is still
 * "pressed" when the click's own render runs: a press target changed then turned the
 * shape back mid-press. The latest call wins.
 */
const pressWaits = new WeakMap();
export function afterPress(el, fn) {
  const pressed = () => {
    try {
      return el.matches(':state(--pressed)');
    } catch {
      return false;
    }
  };
  if (!pressed()) {
    pressWaits.delete(el);
    return fn();
  }
  const first = !pressWaits.has(el);
  pressWaits.set(el, fn);
  if (!first) return;
  const win = el.ownerDocument.defaultView || window;
  const tick = () => {
    const f = pressWaits.get(el);
    if (!f) return;
    if (pressed() && el.isConnected) return win.requestAnimationFrame(tick);
    pressWaits.delete(el);
    f();
  };
  win.requestAnimationFrame(tick);
}

/** CSS properties a snapshot copies (ghost()), so it looks the same outside its rules. */
const GHOST_PROPS = [
  'display', 'box-sizing', 'width', 'height', 'min-width', 'min-height',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-style', 'border-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
  'background-color', 'background-image', 'background-clip', '-webkit-background-clip', 'color', '-webkit-text-fill-color',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variation-settings', 'font-feature-settings', 'font-variant-numeric',
  'letter-spacing', 'line-height', 'text-align', 'white-space', 'text-transform',
  'align-items', 'justify-content', 'flex-direction', 'flex-wrap', 'gap', 'vertical-align',
  'position', 'top', 'left', 'right', 'bottom', 'transform', 'opacity', 'visibility', 'overflow',
];

/**
 * A snapshot of `el`, fixed where it is now, in a layer of its own over the page: a
 * copy with every element's computed look written inline, so it keeps its size and
 * type after the rules that styled it (#time.editing…) no longer apply. `frame`: an
 * element whose box and outline the snapshot sits in (the edit frame around the fields).
 * Returns { layer, node, rect }; remove the layer when done.
 */
export function ghost(el, frame) {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const rect = el.getBoundingClientRect();
  const copy = el.cloneNode(true);
  const src = [el, ...el.querySelectorAll('*')];
  const dst = [copy, ...copy.querySelectorAll('*')];
  src.forEach((s, i) => {
    const d = dst[i];
    if (!d) return;
    const cs = win.getComputedStyle(s);
    d.style.cssText = GHOST_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
    if (s.localName === 'input') d.value = s.value;
    d.removeAttribute('id');
  });
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  const layer = doc.createElement('div');
  layer.className = 'fly-layer';
  layer.setAttribute('aria-hidden', 'true');
  let box = rect;
  let node = copy;
  if (frame) {
    box = frame.getBoundingClientRect();
    const fs = win.getComputedStyle(frame);
    node = doc.createElement('div');
    node.style.cssText = ['outline-style', 'outline-width', 'outline-color', 'outline-offset', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius'].map((p) => `${p}:${fs.getPropertyValue(p)}`).join(';');
    Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${rect.left - box.left}px`, top: `${rect.top - box.top}px` });
    node.append(copy);
  }
  Object.assign(node.style, { position: 'absolute', margin: '0', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, transformOrigin: '0 0' });
  layer.append(node);
  doc.body.append(layer);
  return { layer, node, rect: box };
}

/** An m3e button with an optional leading icon. */
export function button(text, opts = {}) {
  const { variant = 'text', size = 'small', shape, iconName, onClick, class: cls } = opts;
  const b = h('m3e-button', { variant, size, shape, class: cls }, iconName ? iconEl(iconName, 'icon') : null, text);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/**
 * Springs an m3e button's corners on every shape change. m3e transitions the radius
 * only once the button has been pressed (its --resting state), so a shape set by
 * script (a choice deselected, the play button's toggle) snapped. Added as a
 * <style data-mt> in its shadow root once it has rendered.
 */
export function springRadius(el) {
  customElements
    .whenDefined(el.localName)
    .then(() => el.updateComplete)
    .then(() => {
      const root = el.shadowRoot;
      if (!root || root.querySelector('style[data-mt-radius]')) return;
      const st = document.createElement('style');
      st.dataset.mtRadius = '';
      st.textContent = '@media (prefers-reduced-motion: no-preference) { .base { transition: background-color var(--spring-fast-effects), border-radius var(--spring-fast-spatial) !important; } }';
      root.append(st);
    });
}

const SIZE_PREFIXES = ['', 'extra-small-', 'small-', 'medium-', 'large-', 'extra-large-'];

/**
 * Where an m3e button's press takes its corners: the shape it will have once the
 * click lands. m3e presses every button toward a squarer "pressed morph"; on a
 * toggle that changes shape, that went square first and only then to the new shape.
 * Aimed at the new shape, the press starts the morph and the release finishes it.
 */
export function morphTarget(el, radius) {
  const kind = el.localName === 'm3e-icon-button' ? 'icon-button' : 'button';
  afterPress(el, () => {
    for (const s of SIZE_PREFIXES) el.style.setProperty(`--m3e-${kind}-${s}shape-pressed-morph`, radius);
  });
}

/**
 * A connected button group with single, required selection (M3 Expressive: the
 * selected button morphs to a full round shape). Its round is exactly half its
 * height (a 9999px radius morphs as a snap), and a press heads for that round, the
 * shape a pressed choice ends in (app.css).
 * @param {{text: string, value: string, iconName?: string, class?: string}[]} options
 */
export function choiceGroup(label, options, value, onPick) {
  const g = h('m3e-button-group', { variant: 'connected', size: 'small', role: 'radiogroup', 'aria-label': label, class: 'choice-group' });
  new ResizeObserver(() => g.offsetHeight && g.style.setProperty('--choice-round', `${g.offsetHeight / 2}px`)).observe(g);
  const buttons = options.map((o) => {
    const b = h('m3e-button', { variant: 'tonal', size: 'small', toggle: true, selected: o.value === value, class: o.class, 'data-value': o.value }, o.iconName ? iconEl(o.iconName, 'icon') : null, o.text);
    springRadius(b);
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

/**
 * The M3 Expressive springs, read from app.css (--spring-*, the only place they are
 * written): { duration (ms), easing (CSS linear()), pts (its samples, for curves drawn
 * by script) }. The stylesheet is in place before module scripts run.
 */
function readSpring(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--spring-${name}`).trim();
  const cut = v.indexOf(' ');
  const easing = cut > 0 ? v.slice(cut + 1).trim() : 'linear';
  const pts = (easing.match(/linear\(([^)]*)\)/)?.[1] || '0, 1').split(',').map(Number);
  return { duration: parseFloat(v) || 0, easing, pts };
}
export const SPRING = {
  fastSpatial: readSpring('fast-spatial'),
  defaultSpatial: readSpring('default-spatial'),
  slowSpatial: readSpring('slow-spatial'),
  fastEffects: readSpring('fast-effects'),
  defaultEffects: readSpring('default-effects'),
  slowEffects: readSpring('slow-effects'),
};

/** ms from the start of a spring to its overshoot's peak. */
export const springPeak = (s) => Math.round((s.pts.indexOf(Math.max(...s.pts)) / (s.pts.length - 1)) * s.duration);

/** M3 fade through, between top-level destinations: out quickly, then in (ms). */
export const FADE_THROUGH = { out: 90, in: 210 };

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduced.matches;

/** The incoming half of M3 fade through: fades in, growing from 92%. */
export function fadeIn(el) {
  if (reducedMotion()) return;
  el.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: FADE_THROUGH.in, easing: SPRING.defaultEffects.easing });
}

/**
 * M3 fade through: `el` fades out, `change()` runs, and it fades back in. Changes asked
 * for while it is out wait for the same swap. Resolves once the change has run.
 */
const fading = new WeakMap();
export function fadeThrough(el, change) {
  const queued = fading.get(el);
  if (queued) {
    queued.fns.push(change);
    return queued.done;
  }
  if (reducedMotion() || el.ownerDocument.hidden) {
    change();
    return Promise.resolve();
  }
  const job = { fns: [change] };
  job.done = new Promise((resolve) => {
    const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_THROUGH.out, easing: SPRING.fastEffects.easing, fill: 'forwards' });
    const swap = () => {
      if (fading.get(el) !== job) return;
      fading.delete(el);
      job.fns.forEach((f) => f());
      out.cancel();
      fadeIn(el);
      resolve();
    };
    out.onfinish = swap;
    out.oncancel = swap;
  });
  fading.set(el, job);
  return job.done;
}

/**
 * FLIP: `change()` moves `elements` (a layout change), and each glides from where it
 * was to where it is now on the default spatial spring, instead of jumping.
 */
export function flip(elements, change) {
  const before = elements.map((el) => el.getBoundingClientRect());
  change();
  if (reducedMotion()) return;
  elements.forEach((el, i) => {
    const after = el.getBoundingClientRect();
    const dx = before[i].left - after.left;
    const dy = before[i].top - after.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: SPRING.defaultSpatial.duration, easing: SPRING.defaultSpatial.easing, composite: 'add' });
  });
}

/**
 * Swipe to dismiss (snackbars, Insights entries, timer cards), begun from a touch or pen
 * `down` event. axis 'x' goes either way, 'up' only upward. The element follows the
 * finger (through the `translate` property, so a component's own transform is left
 * alone). Let go past `threshold` (a fraction of its size along the axis) or with a
 * fling, and it carries on at the finger's speed, linearly, then onDismiss(animation)
 * runs; otherwise it springs back on fast spatial and onCancel runs.
 * onStart runs once the swipe is recognised (past 10px, along the axis); onMove(d, armed).
 */
const SLOP = 10;
const FLING = 0.6; // px/ms
export function dragDismiss(down, el, { axis = 'x', threshold = 0.35, fade = false, onStart, onMove, onDismiss, onCancel } = {}) {
  const doc = el.ownerDocument;
  const x = axis === 'x';
  const along = (ev) => (x ? ev.clientX : ev.clientY);
  const across = (ev) => (x ? ev.clientY - down.clientY : ev.clientX - down.clientX);
  const size = () => (x ? el.offsetWidth : el.offsetHeight);
  const clamp = (d) => (axis === 'up' ? Math.min(0, d) : d);
  const at = (d) => (x ? `${d}px 0` : `0 ${d}px`);
  const g = { on: false, from: 0, last: 0, t: 0, v: 0 };
  const place = (d) => {
    el.style.translate = at(d);
    if (fade) el.style.opacity = String(Math.max(0, 1 - Math.abs(d) / size()));
  };
  const move = (m) => {
    if (m.pointerId !== down.pointerId) return;
    if (!g.on) {
      const d0 = along(m) - along(down);
      if (Math.abs(across(m)) > SLOP) return stop(); // the other way: a scroll
      if (Math.abs(d0) < SLOP || clamp(d0) === 0) return;
      // Follow from here, not from the touch: measured from there it jumped by the slop.
      Object.assign(g, { on: true, from: along(m), last: along(m), t: m.timeStamp });
      onStart?.();
    }
    const d = clamp(along(m) - g.from);
    g.v = (along(m) - g.last) / Math.max(1, m.timeStamp - g.t);
    g.last = along(m);
    g.t = m.timeStamp;
    place(d);
    onMove?.(d, Math.abs(d) > size() * threshold);
  };
  const up = (u) => {
    if (u.pointerId !== down.pointerId) return;
    stop();
    if (!g.on) return;
    const d = clamp(along(u) - g.from);
    const dir = Math.sign(d || g.v);
    const fling = Math.abs(g.v) > FLING && Math.sign(g.v) === dir && clamp(dir) !== 0;
    const from = { translate: at(d), ...(fade ? { opacity: el.style.opacity || '1' } : {}) };
    if (u.type === 'pointerup' && dir && (Math.abs(d) > size() * threshold || fling)) {
      const to = dir * size();
      const ms = Math.min(200, Math.max(90, Math.abs(to - d) / Math.max(1, Math.abs(g.v))));
      const a = el.animate([from, { translate: at(to), ...(fade ? { opacity: 0 } : {}) }], { duration: ms, easing: 'linear', fill: 'forwards' });
      a.finished.then(() => onDismiss?.(a), () => {});
      return;
    }
    el.style.translate = '';
    if (fade) el.style.opacity = '';
    onCancel?.();
    if (!reducedMotion()) el.animate([from, { translate: '0 0', ...(fade ? { opacity: 1 } : {}) }], SPRING.fastSpatial);
  };
  const stop = () => {
    doc.removeEventListener('pointermove', move, true);
    doc.removeEventListener('pointerup', up, true);
    doc.removeEventListener('pointercancel', up, true);
  };
  doc.addEventListener('pointermove', move, true);
  doc.addEventListener('pointerup', up, true);
  doc.addEventListener('pointercancel', up, true);
}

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
  if (show) el.hidden = false;
  // Everything that takes room goes to and from 0, not just the height: list items
  // have padding and an M3 min-height (56/72px), and a list after another its margin,
  // so animating the height alone left them popping in at that size.
  const cs = getComputedStyle(el);
  const px = (p) => parseFloat(cs[p]) || 0;
  const frame = cs.boxSizing === 'border-box' ? 0 : px('paddingTop') + px('paddingBottom') + px('borderTopWidth') + px('borderBottomWidth');
  const open = { height: `${el.getBoundingClientRect().height - frame}px`, minHeight: cs.minHeight, opacity: 1, overflow: 'clip' };
  const shut = { height: '0px', minHeight: '0px', opacity: 0, overflow: 'clip' };
  for (const p of ['paddingTop', 'paddingBottom', 'marginTop', 'marginBottom', 'borderTopWidth', 'borderBottomWidth']) {
    open[p] = cs[p];
    shut[p] = '0px';
  }
  // A segmented list's 2px gap before it closes too (its margin pulls it back).
  const gap = parseFloat(getComputedStyle(el.parentElement).rowGap) || 0;
  if (el.previousElementSibling && gap) shut.marginTop = `${-gap}px`;
  // An effects spring: no overshoot on a height. Default in, fast out.
  if (show) el.animate([shut, open], { duration: SPRING.defaultEffects.duration, easing: SPRING.defaultEffects.easing });
  else {
    // Held at its end until hidden: without the fill it was back at full size for a
    // frame before `hidden` took it away.
    const a = el.animate([open, shut], { duration: SPRING.fastEffects.duration, easing: SPRING.fastEffects.easing, fill: 'forwards' });
    a.onfinish = () => {
      el.hidden = true;
      a.cancel();
    };
  }
}
