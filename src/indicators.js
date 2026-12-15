// Stopwatch indicators besides the pendulum (pendulum.js, which stays as it is):
// - wave: a wavy bar through each minute; its wave drifts only while running;
// - dots: sixty dots, two rows of six groups of five, one more lit each second;
// - breath: a circle that grows and shrinks in a 4-4-4-4 box-breathing rhythm.
// Each is drawn from the stopwatch's elapsed time, never counted per frame, so it
// is exact after a pause or a hidden tab. Frames come from the window that holds the
// face (the PiP window while it is open).

export const INDICATORS = ['pendulum', 'wave', 'dots', 'breath'];

const BREATH = [
  { label: 'Breathe in', from: 0.5, to: 1 },
  { label: 'Hold', from: 1, to: 1 },
  { label: 'Breathe out', from: 1, to: 0.5 },
  { label: 'Hold', from: 0.5, to: 0.5 },
];
const BREATH_STEP = 4000;

/**
 * @param {HTMLElement} el  the indicator container
 * @param {object} o
 * @param {(config: object) => any} o.createProgress  material's factory
 * @param {() => string} o.kind        'wave' | 'dots' | 'breath' (or 'pendulum': nothing here)
 * @param {() => boolean} o.visible    whether the container shows
 * @param {() => boolean} o.running    whether the stopwatch runs
 * @param {() => number} o.elapsedMs   the stopwatch's elapsed time
 */
export function createIndicators(el, { createProgress, kind, visible, running, elapsedMs }) {
  const wave = createProgress({ variant: 'linear', shape: 'wavy', value: 0, ariaLabel: 'Progress through the minute', class: 'ind-wave' });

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

  const breath = document.createElement('div');
  breath.className = 'ind-breath';
  breath.innerHTML = '<div class="ind-breath__orb"><div class="ind-breath__core"></div></div><div class="ind-breath__label" aria-live="off"></div>';
  const orb = breath.querySelector('.ind-breath__core');
  const breathLabel = breath.querySelector('.ind-breath__label');

  el.append(wave.element, dots, breath);

  let lastSecond = -1;
  let lastLabel = '';
  let lastTheme = '';

  function draw() {
    const k = kind();
    el.dataset.kind = k;
    const ms = Math.max(0, elapsedMs());
    const run = running();

    if (k === 'wave') {
      // The wave drifts only while running: its speed comes from a CSS token that
      // the bar re-reads when its data-theme changes.
      const theme = run ? 'sw-run' : 'sw-still';
      if (theme !== lastTheme) wave.element.dataset.theme = lastTheme = theme;
      wave.setValue(((ms % 60000) / 60000) * 100, false);
    } else if (k === 'dots') {
      const second = ms === 0 ? -1 : Math.floor(ms / 1000) % 60;
      if (second !== lastSecond) {
        lastSecond = second;
        dotEls.forEach((d, i) => {
          d.className = i < second ? 'done' : i === second ? 'now' : '';
        });
      }
    } else if (k === 'breath') {
      const t = ms % (BREATH_STEP * 4);
      const step = BREATH[Math.floor(t / BREATH_STEP)];
      const f = (t % BREATH_STEP) / BREATH_STEP;
      const eased = (1 - Math.cos(f * Math.PI)) / 2;
      const scale = ms === 0 ? 0.5 : step.from + (step.to - step.from) * eased;
      orb.style.transform = `scale(${scale.toFixed(4)})`;
      const label = ms === 0 ? 'Box breathing' : step.label;
      if (label !== lastLabel) breathLabel.textContent = lastLabel = label;
    }
  }

  // { win, id } of the pending frame, as in the pendulum.
  let frame = null;
  function loop() {
    frame = null;
    if (!(visible() && running() && kind() !== 'pendulum')) return draw();
    draw();
    const win = el.ownerDocument.defaultView || window;
    frame = { win, id: win.requestAnimationFrame(loop) };
  }
  function stop() {
    if (frame) frame.win.cancelAnimationFrame(frame.id);
    frame = null;
  }

  return {
    /** Starts or stops the frames to match the state, and draws once. Call after any state change. */
    sync() {
      if (!visible() || kind() === 'pendulum') return stop();
      if (running()) {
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
    debug: () => ({ kind: el.dataset.kind, framing: !!frame, wave: wave.getValue?.(), dots: dotEls.filter((d) => d.className).length, breath: breathLabel.textContent }),
  };
}
