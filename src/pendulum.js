// The stopwatch pendulum: 15 bars, one lit bar sweeping across once a second with
// a cosine ease and a small bounce at each end. This is the v1.5 design and motion,
// moved here unchanged; only its colours come from the theme tokens now (app.css).
// Do not redesign it.

export const PENDULUM_BARS = 15;

export function pendulumMarkup() {
  return '<div class="pline"></div>'.repeat(PENDULUM_BARS);
}

/**
 * @param {HTMLElement} el      the #sw-pendulum container
 * @param {() => boolean} shouldRun   whether it should animate now
 * @param {() => number} elapsedMs    the stopwatch's elapsed time in ms
 */
export function createPendulum(el, shouldRun, elapsedMs) {
  // { win, id } of the pending frame: the window matters once the element has moved
  // into a Picture-in-Picture window, whose frames are its own.
  let pendTicker = null;

  function request() {
    const win = el.ownerDocument.defaultView || window;
    pendTicker = { win, id: win.requestAnimationFrame(animatePendulum) };
  }

  function animatePendulum() {
    if (!shouldRun()) {
      flattenPendulum();
      return;
    }

    const lines = el.querySelectorAll('.pline');
    const N = lines.length;
    const elapsed = elapsedMs();

    const phaseTime = (elapsed % 1000) / 1000;
    const direction = Math.floor(elapsed / 1000) % 2;

    let k = (1 - Math.cos(phaseTime * Math.PI)) / 2;
    if (direction === 1) k = 1 - k;

    let idx = Math.floor(k * N);
    idx = Math.min(Math.max(idx, 0), N - 1);

    const edgeMs = elapsed % 1000;
    let bounceAmt = 0;
    if (edgeMs < 150) {
      bounceAmt = Math.sin((edgeMs / 150) * Math.PI) * 4.5;
    }

    lines.forEach((line, i) => {
      line.className = 'pline';
      line.style.height = '';

      if (i === idx) {
        line.classList.add('active');
        if (idx === 0 || idx === N - 1) {
          line.style.height = 14 + bounceAmt + 'px';
        }
      } else if (Math.abs(i - idx) === 1) line.classList.add('adj-1');
      else if (Math.abs(i - idx) === 2) line.classList.add('adj-2');
    });

    request();
  }

  function flattenPendulum() {
    el.querySelectorAll('.pline').forEach((line) => {
      line.className = 'pline';
      line.style.height = '';
    });
    if (pendTicker) {
      pendTicker.win.cancelAnimationFrame(pendTicker.id);
      pendTicker = null;
    }
  }

  /** Starts or stops the animation to match shouldRun(). Call after any state change. */
  function sync() {
    if (shouldRun()) {
      if (!pendTicker) request();
    } else flattenPendulum();
  }

  /** Call when the element moves to another window (PiP): its rAF belongs to that window. */
  function restart() {
    if (pendTicker) {
      pendTicker.win.cancelAnimationFrame(pendTicker.id);
      pendTicker = null;
    }
    sync();
  }

  return { sync, restart, flatten: flattenPendulum };
}
