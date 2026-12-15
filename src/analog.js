// Analog clock face: a 12-sided cookie dial (Material shape library) with hour,
// minute and optional second hands, and optional numerals. Hands turn with the
// shortest rotation, so the spring never spins a hand backwards round the dial at
// :59 → :00.
//
// Fidgets: a tap bounces the dial; any hand can be grabbed and turned, and springs
// back to the time when let go. Listeners sit on the elements themselves (pointer
// capture), so this also works after the face moves into a PiP window.
//
// The hands and the hub are drawn on a canvas over the SVG dial, at the screen's
// pixel density. As SVG they went through Chrome's tiled raster, which on Windows
// showed stepped edges while a hand moved (a drag, the spring back) and only
// sharpened a moment after it stopped. A canvas draws every frame with the same
// anti-aliasing. The SVG keeps the dial, the marks, the numerals and the invisible
// grab lines; the hidden hand shapes there only carry the colours (CSS sets them,
// with the night, break and power-save rules), which the canvas reads.
import { materialShapePath } from 'material/core/shapes';

const NS = 'http://www.w3.org/2000/svg';
// Springs as easing samples (the same curves as --spring-fast-spatial and
// --spring-bouncy in app.css).
const FAST = { ms: 425, pts: [0, 0.102, 0.323, 0.57, 0.784, 0.942, 1.039, 1.085, 1.094, 1.082, 1.06, 1.037, 1.018, 1.004, 0.995, 0.992, 0.991, 0.992, 0.995, 0.997, 0.999, 1, 1.001, 1.001, 1] };
const BOUNCY = { ms: 950, pts: [0, 0.06, 0.212, 0.415, 0.634, 0.839, 1.011, 1.138, 1.217, 1.251, 1.248, 1.217, 1.17, 1.115, 1.061, 1.013, 0.976, 0.952, 0.938, 0.936, 0.941, 0.952, 0.965, 0.979, 0.992, 1.003, 1.01, 1.015, 1.016, 1.016, 1.013, 1.01, 1.007, 1.003, 1, 0.998, 1] };
const ease = (pts, t) => {
  if (t >= 1) return 1;
  const x = Math.max(0, t) * (pts.length - 1);
  const i = Math.floor(x);
  return pts[i] + (pts[i + 1] - pts[i]) * (x - i);
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const HANDS = [
  // name, tail (y), tip (y), width
  ['hour', 108, 54, 10],
  ['min', 112, 32, 6],
  ['sec', 118, 26, 2.5],
];
// A dragged hand gives a step (a haptic tick) at each mark it passes: hours for
// the hour hand, minutes for the others.
const STEP = { hour: 30, min: 6, sec: 6 };

/**
 * @param {{ onGrab?: () => void, onStep?: () => void, onLand?: () => void }} [o]
 *   onGrab: a hand is picked up; onStep: a dragged hand passed a mark;
 *   onLand: a let-go hand finished springing back to the time.
 */
export function createAnalog({ onGrab, onStep, onLand } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'analog-wrap';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('class', 'analog');
  svg.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  canvas.className = 'a-hands';
  canvas.setAttribute('aria-hidden', 'true');
  // The canvas sits under the SVG's grab lines (pointer-events: none on it).
  const hitLayer = document.createElementNS(NS, 'svg');
  hitLayer.setAttribute('viewBox', '0 0 200 200');
  hitLayer.setAttribute('class', 'analog analog-hit');
  hitLayer.setAttribute('aria-hidden', 'true');
  wrap.append(svg, canvas, hitLayer);
  const at = (i, r) => {
    const a = (i * Math.PI) / 6;
    return [(100 + r * Math.sin(a)).toFixed(2), (100 - r * Math.cos(a)).toFixed(2)];
  };
  const marks = Array.from({ length: 12 }, (_, i) => {
    const [x, y] = at(i, 76);
    return `<circle class="a-mark" cx="${x}" cy="${y}" r="${i % 3 === 0 ? 4.5 : 3}"/>`;
  }).join('');
  const nums = Array.from({ length: 12 }, (_, i) => {
    const [x, y] = at(i, 79);
    return `<text class="a-num" x="${x}" y="${y}">${i === 0 ? 12 : i}</text>`;
  }).join('');
  const line = (cls, y1, y2) => `<line class="${cls}" x1="100" y1="${y1}" x2="100" y2="${y2}"/>`;
  svg.innerHTML = `
    <path class="a-dial" d="${materialShapePath('cookie12Sided', 200)}"/>
    ${marks}${nums}
    ${HANDS.map(([n]) => `<rect class="a-hand a-${n}" width="0" height="0"/>`).join('')}
    <circle class="a-hub" r="0"/>`;
  hitLayer.innerHTML = HANDS.map(([n, , y2]) => line(`a-grab a-grab-${n}`, 100, y2)).join('');

  const hands = Object.fromEntries(
    HANDS.map(([n]) => [
      n,
      { el: svg.querySelector(`.a-${n}`), grab: hitLayer.querySelector(`.a-grab-${n}`), step: STEP[n], deg: null, shown: 0, anim: null, held: false },
    ]),
  );

  const hub = svg.querySelector('.a-hub');
  let drawQueued = false;

  function paint(hand, deg) {
    hand.shown = deg;
    const t = `rotate(${deg.toFixed(3)} 100 100)`;
    if (hand.grab.getAttribute('transform') !== t) hand.grab.setAttribute('transform', t);
    queueDraw();
  }

  /** One draw per task, however many hands moved. */
  function queueDraw() {
    if (drawQueued) return;
    drawQueued = true;
    queueMicrotask(draw);
  }

  // Draws the hands and the hub, in the dial's 200-unit space, at device pixels.
  function draw() {
    drawQueued = false;
    const win = wrap.ownerDocument.defaultView;
    if (!win) return;
    const size = wrap.getBoundingClientRect().width;
    if (!size) return;
    const dpr = Math.min(3, win.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (canvas.width !== px) canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    const k = px / 200;
    for (const [n, tail, tip, w] of HANDS) {
      const hand = hands[n];
      if (hand.deg === null || hand.el.style.display === 'none') continue;
      ctx.setTransform(k, 0, 0, k, 100 * k, 100 * k);
      ctx.rotate((hand.shown * Math.PI) / 180);
      ctx.fillStyle = win.getComputedStyle(hand.el).fill;
      ctx.beginPath();
      ctx.roundRect(-w / 2, tip - 100 - w / 2, w, tail - tip + w, w / 2);
      ctx.fill();
    }
    ctx.setTransform(k, 0, 0, k, 100 * k, 100 * k);
    ctx.fillStyle = win.getComputedStyle(hub).fill;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Redraw at the new size; the face's window may change (PiP), so set() also redraws.
  new ResizeObserver(queueDraw).observe(wrap);

  // One frame loop for all hands, on the window that holds the face (the PiP
  // window while it is open).
  let frame = 0;
  let frameWin = null;
  function step() {
    frame = 0;
    const now = performance.now();
    let busy = false;
    for (const hand of Object.values(hands)) {
      const a = hand.anim;
      if (!a) continue;
      const t = (now - a.start) / a.spring.ms;
      paint(hand, a.from + (hand.deg - a.from) * ease(a.spring.pts, t));
      if (t >= 1) {
        hand.anim = null;
        if (a.land) onLand?.();
      } else busy = true;
    }
    if (busy) loop();
  }
  function loop() {
    const win = svg.ownerDocument.defaultView;
    if (!win) return;
    if (frame && frameWin !== win) frameWin.cancelAnimationFrame(frame), (frame = 0);
    if (!frame) (frameWin = win), (frame = win.requestAnimationFrame(step));
  }

  /** Moves a hand to `hand.deg`: at once, or with a spring from where it is now. */
  function show(hand, spring) {
    hand.el.dataset.angle = String(((hand.deg % 360) + 360) % 360);
    if (!spring || reduce.matches || hand.deg === hand.shown) {
      hand.anim = null;
      paint(hand, hand.deg);
      return;
    }
    hand.anim = { from: hand.shown, start: performance.now(), spring };
    loop();
  }

  /** Turns a hand to an angle the shortest way round. */
  function turn(hand, target, spring) {
    if (hand.held) return;
    if (hand.deg === null) {
      hand.deg = target;
      show(hand, null);
      return;
    }
    hand.deg += ((((target - hand.deg) % 360) + 540) % 360) - 180;
    show(hand, spring);
  }

  let last = { now: Date.now(), seconds: false };
  let bouncy = false; // the next set() springs back with the bouncy spring

  // Grab and turn a hand; it springs back to the time when let go.
  for (const hand of Object.values(hands)) {
    const angleAt = (e) => {
      const r = svg.getBoundingClientRect();
      return (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    };
    hand.grab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      hand.grab.setPointerCapture(e.pointerId);
      hand.held = true;
      hand.anim = null;
      hand.deg = hand.shown;
      hand.grab.classList.add('dragging');
      onGrab?.();
    });
    hand.grab.addEventListener('pointermove', (e) => {
      if (!hand.held) return;
      const target = angleAt(e);
      const mark = Math.floor(hand.deg / hand.step);
      hand.deg += ((((target - hand.deg) % 360) + 540) % 360) - 180;
      show(hand, null);
      if (Math.floor(hand.deg / hand.step) !== mark) onStep?.();
    });
    const release = () => {
      if (!hand.held) return;
      hand.held = false;
      hand.grab.classList.remove('dragging');
      bouncy = true;
      api.set(Date.now(), last.seconds);
      bouncy = false;
      if (hand.anim) hand.anim.land = true;
    };
    hand.grab.addEventListener('pointerup', release);
    hand.grab.addEventListener('pointercancel', release);
    hand.grab.addEventListener('lostpointercapture', release);
  }

  const api = {
    element: wrap,
    /** Sets the hands for a time; `seconds` shows the second hand. */
    set(now, seconds, numbers = svg.classList.contains('numbers')) {
      last = { now, seconds };
      const d = new Date(now);
      const s = d.getSeconds();
      // The minute hand steps once a minute and the hour hand moves with it. Turned a
      // fraction of a degree every second with a bouncy spring, their long edges
      // wobbled under a pixel each second and the edge steps visibly crawled.
      const m = d.getMinutes();
      const h = (d.getHours() % 12) + m / 60;
      const spring = bouncy ? BOUNCY : FAST;
      turn(hands.hour, h * 30, spring);
      turn(hands.min, m * 6, spring);
      turn(hands.sec, s * 6, spring);
      hands.sec.el.style.display = hands.sec.grab.style.display = seconds ? '' : 'none';
      svg.classList.toggle('numbers', numbers);
      queueDraw(); // colours may have changed (theme, night, break, power save)
    },
    /** True while a hand is held. */
    held: () => Object.values(hands).some((h) => h.held),
  };
  return api;
}
