// Swipe down to close a bottom sheet from anywhere on it, as on Android: from the
// header, or from the content while it is scrolled to the top. material's own
// drag works only on the 48px handle, so that stays as it is and is skipped here.
//
// Touch events, not pointer events: the browser decides between scrolling and a
// drag on the first touchmove, and only a non-passive touchmove can claim it.

const SLOP = 8; // px before a gesture counts as a drag
const CLOSE_SHARE = 0.25; // of the sheet's height
const CLOSE_SPEED = 0.5; // px per ms, downward
const SPRING = 'linear(0, 0.102, 0.323, 0.57, 0.784, 0.942, 1.039, 1.085, 1.094, 1.082, 1.06, 1.037, 1.018, 1.004, 0.995, 0.992, 0.991, 0.992, 0.995, 0.997, 0.999, 1, 1.001, 1.001, 1)';

/**
 * @param {object} sheet  a material bottom sheet (createBottomSheet)
 * @param {{ onThreshold?: (past: boolean) => void }} [o]  called when the drag crosses the close point
 */
export function swipeToClose(sheet, { onThreshold } = {}) {
  const root = sheet.element;
  const box = root.querySelector('.mtrl-bottom-sheet__container');
  const content = root.querySelector('.mtrl-bottom-sheet__content');
  if (!box || !content) return;

  let g = null; // the gesture: { x0, y0, fromHeader, drag, dy, height, past, samples }

  const reset = () => {
    box.style.transition = '';
    box.style.transform = '';
  };

  box.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || !sheet.isOpen()) return (g = null);
      const t = e.target;
      if (t.closest('.mtrl-bottom-sheet__handle, input, textarea, .mtrl-slider, [data-no-swipe]')) return (g = null);
      const p = e.touches[0];
      g = {
        x0: p.clientX,
        y0: p.clientY,
        fromHeader: !content.contains(t),
        drag: null, // null: undecided, true: ours, false: the browser's (scroll)
        dy: 0,
        height: box.getBoundingClientRect().height,
        past: false,
        samples: [{ y: p.clientY, t: e.timeStamp }],
      };
    },
    { passive: true },
  );

  box.addEventListener(
    'touchmove',
    (e) => {
      if (!g || g.drag === false) return;
      const p = e.touches[0];
      const dx = p.clientX - g.x0;
      const dy = p.clientY - g.y0;
      if (g.drag === null) {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        g.drag = dy > 0 && Math.abs(dy) > Math.abs(dx) && (g.fromHeader || content.scrollTop <= 0);
        if (!g.drag) return;
        g.y0 = p.clientY; // start from here, so the sheet doesn't jump by the slop
        box.getAnimations().forEach((a) => a.cancel());
      }
      e.preventDefault();
      g.dy = Math.max(0, p.clientY - g.y0);
      box.style.transition = 'none';
      box.style.transform = `translateY(${g.dy}px)`;
      g.samples.push({ y: p.clientY, t: e.timeStamp });
      if (g.samples.length > 8) g.samples.shift();
      const past = g.dy > g.height * CLOSE_SHARE;
      if (past !== g.past) {
        g.past = past;
        onThreshold?.(past);
      }
    },
    { passive: false },
  );

  const end = (e) => {
    const gesture = g;
    g = null;
    if (!gesture || !gesture.drag) return;
    const s = gesture.samples.filter((x) => e.timeStamp - x.t < 100);
    const speed = s.length > 1 ? (s[s.length - 1].y - s[0].y) / Math.max(1, s[s.length - 1].t - s[0].t) : 0;
    if (gesture.past || speed > CLOSE_SPEED) {
      // Hand over to the sheet's own close transition, from where the finger left it.
      reset();
      sheet.close();
      return;
    }
    const from = `translateY(${gesture.dy}px)`;
    reset();
    if (gesture.dy > 0) box.animate([{ transform: from }, { transform: 'translateY(0)' }], { duration: 400, easing: SPRING });
  };
  box.addEventListener('touchend', end);
  box.addEventListener('touchcancel', end);
}
