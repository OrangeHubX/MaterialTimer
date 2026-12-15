// Analog clock face: a 12-sided cookie dial (Material shape library) with hour,
// minute and optional second hands, and optional numerals. Hands turn with the
// shortest rotation, so the spring never spins a hand backwards round the dial at
// :59 → :00.
//
// Fidgets: a tap bounces the dial; any hand can be grabbed and turned, and springs
// back to the time when let go. Listeners sit on the elements themselves (pointer
// capture), so this also works after the face moves into a PiP window.
import { materialShapePath } from 'material/core/shapes';

const NS = 'http://www.w3.org/2000/svg';
const HANDS = [
  ['hour', 108, 54],
  ['min', 112, 32],
  ['sec', 118, 26],
];

export function createAnalog({ onGrab } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('class', 'analog');
  svg.setAttribute('aria-hidden', 'true');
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
    ${HANDS.map(([n, y1, y2]) => line(`a-hand a-${n}`, y1, y2)).join('')}
    <circle class="a-hub" cx="100" cy="100" r="7"/>
    ${HANDS.map(([n, , y2]) => line(`a-grab a-hand a-grab-${n}`, 100, y2)).join('')}`;

  const hands = Object.fromEntries(
    HANDS.map(([n]) => [n, { el: svg.querySelector(`.a-${n}`), grab: svg.querySelector(`.a-grab-${n}`), deg: null, held: false }]),
  );

  function show(hand) {
    const t = `rotate(${hand.deg}deg)`;
    hand.el.style.transform = t;
    hand.grab.style.transform = t;
    hand.el.dataset.angle = String(((hand.deg % 360) + 360) % 360);
  }

  /** Turns a hand to an angle the shortest way round. */
  function turn(hand, target) {
    if (hand.held) return;
    if (hand.deg === null) hand.deg = target;
    else hand.deg += ((((target - hand.deg) % 360) + 540) % 360) - 180;
    show(hand);
  }

  let last = { now: Date.now(), seconds: false };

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
      hand.el.classList.remove('springing');
      hand.el.classList.add('dragging');
      hand.grab.classList.add('dragging');
      onGrab?.();
    });
    hand.grab.addEventListener('pointermove', (e) => {
      if (!hand.held) return;
      const target = angleAt(e);
      hand.deg += ((((target - hand.deg) % 360) + 540) % 360) - 180;
      show(hand);
    });
    const release = () => {
      if (!hand.held) return;
      hand.held = false;
      hand.el.classList.remove('dragging');
      hand.grab.classList.remove('dragging');
      hand.el.classList.add('springing');
      api.set(Date.now(), last.seconds);
      setTimeout(() => hand.el.classList.remove('springing'), 1000);
    };
    hand.grab.addEventListener('pointerup', release);
    hand.grab.addEventListener('pointercancel', release);
    hand.grab.addEventListener('lostpointercapture', release);
  }

  const api = {
    element: svg,
    /** Sets the hands for a time; `seconds` shows the second hand. */
    set(now, seconds, numbers = svg.classList.contains('numbers')) {
      last = { now, seconds };
      const d = new Date(now);
      const s = d.getSeconds();
      const m = d.getMinutes() + s / 60;
      const h = (d.getHours() % 12) + m / 60;
      turn(hands.hour, h * 30);
      turn(hands.min, m * 6);
      turn(hands.sec, s * 6);
      hands.sec.el.style.display = hands.sec.grab.style.display = seconds ? '' : 'none';
      svg.classList.toggle('numbers', numbers);
    },
    /** True while a hand is held. */
    held: () => Object.values(hands).some((h) => h.held),
  };
  return api;
}
