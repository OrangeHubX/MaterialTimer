// Stopwatch indicators besides the pendulum (pendulum.js, which stays as it is). Each
// is a loop that shows time passing; none of them is a progress bar, because a
// stopwatch has nothing to reach.
// - wave: a wave that travels sideways, one wavelength a second;
// - dots: sixty dots, two rows of six groups of five, one more lit each second;
// - ripple: a grainy ring spreading from a dot once a second (ripple.js).
// Each is drawn from the stopwatch's elapsed time, never counted per frame, so it is
// exact after a pause or a hidden tab. Frames come from the window that holds the face
// (the PiP window while it is open).
import { createRipple } from './ripple.js';

export const INDICATORS = ['pendulum', 'wave', 'dots', 'ripple'];

const WAVELENGTH = 36; // CSS px, travelled once a second
const AMPLITUDE = 4;
const STROKE = 4;

/**
 * @param {HTMLElement} el  the indicator container
 * @param {object} o
 * @param {() => string} o.kind        'wave' | 'dots' | 'ripple' (or 'pendulum': nothing here)
 * @param {() => boolean} o.visible    whether the container shows
 * @param {() => boolean} o.running    whether the stopwatch runs
 * @param {() => number} o.elapsedMs   the stopwatch's elapsed time
 * @param {() => boolean} [o.paused]   power save: stop drawing frames
 */
export function createIndicators(el, { kind, visible, running, elapsedMs, paused = () => false }) {
  const wave = document.createElement('canvas');
  wave.className = 'ind-wave';
  wave.setAttribute('aria-hidden', 'true');

  const dots = document.createElement('div');
  dots.className = 'ind-dots';
  dots.setAttribute('aria-hidden', 'true');
  for (let g = 0; g < 12; g++) {
    const group = document.createElement('div');
    group.className = 'ind-dot-group';
    for (let i = 0; i < 5; i++) group.append(document.createElement('span'));
    dots.append(group);
  }
  const dotEls = [...dots.querySelectorAll('span')];

  const rippleCanvas = document.createElement('canvas');
  rippleCanvas.className = 'ind-ripple';
  rippleCanvas.setAttribute('aria-hidden', 'true');
  const ripple = createRipple(rippleCanvas);

  el.append(wave, dots, rippleCanvas);

  let lastSecond = -1;
  let wavePhase = 0;

  function drawWave(ms) {
    const win = wave.ownerDocument.defaultView || window;
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    const w = wave.clientWidth;
    const hgt = wave.clientHeight;
    if (!w) return;
    if (wave.width !== Math.round(w * dpr)) wave.width = Math.round(w * dpr);
    if (wave.height !== Math.round(hgt * dpr)) wave.height = Math.round(hgt * dpr);
    const ctx = wave.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    ctx.strokeStyle = win.getComputedStyle(wave).color;
    ctx.lineWidth = STROKE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // The wave moves left to right: phase is the elapsed time in wavelengths.
    wavePhase = (ms / 1000) % 1;
    const shift = wavePhase * WAVELENGTH;
    const mid = hgt / 2;
    ctx.beginPath();
    const pad = STROKE;
    for (let x = pad; x <= w - pad; x += 1) {
      const y = mid + AMPLITUDE * Math.sin(((x - shift) / WAVELENGTH) * Math.PI * 2);
      if (x === pad) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function draw() {
    const k = kind();
    el.dataset.kind = k;
    const ms = Math.max(0, elapsedMs());
    if (k === 'wave') drawWave(ms);
    else if (k === 'dots') {
      const second = ms === 0 ? -1 : Math.floor(ms / 1000) % 60;
      if (second !== lastSecond) {
        lastSecond = second;
        dotEls.forEach((d, i) => {
          d.className = i < second ? 'done' : i === second ? 'now' : '';
        });
      }
    } else if (k === 'ripple') ripple.draw(ms);
  }

  // { win, id } of the pending frame, as in the pendulum.
  let frame = null;
  const shouldRun = () => visible() && running() && kind() !== 'pendulum' && !paused();
  function loop() {
    frame = null;
    draw();
    if (!shouldRun()) return;
    // Dots change once a second: no need for every frame.
    const win = el.ownerDocument.defaultView || window;
    if (kind() === 'dots') {
      const wait = 1000 - (Math.max(0, elapsedMs()) % 1000) + 4;
      frame = { win, id: win.setTimeout(loop, wait), timer: true };
    } else frame = { win, id: win.requestAnimationFrame(loop) };
  }
  function stop() {
    if (frame) {
      if (frame.timer) frame.win.clearTimeout(frame.id);
      else frame.win.cancelAnimationFrame(frame.id);
    }
    frame = null;
  }

  return {
    /** Starts or stops the frames to match the state, and draws once. Call after any state change. */
    sync() {
      if (!visible() || kind() === 'pendulum') return stop();
      if (shouldRun()) {
        if (!frame) loop();
      } else {
        stop();
        draw();
      }
    },
    /** Call when the face moves to another window (PiP): frames belong to that window. */
    restart() {
      stop();
      this.sync();
    },
    /** For checks. */
    debug: () => ({ kind: el.dataset.kind, framing: !!frame, wavePhase, dots: dotEls.filter((d) => d.className).length, webgl: ripple.usesWebGL() }),
  };
}
