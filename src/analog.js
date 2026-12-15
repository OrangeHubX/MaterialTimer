// Analog clock face: a 12-sided cookie dial (Material shape library) with hour,
// minute and optional second hands. Hands turn with the shortest rotation, so the
// spring transition never spins a hand backwards round the dial at :59 → :00.
import { materialShapePath } from 'material/core/shapes';

const NS = 'http://www.w3.org/2000/svg';

export function createAnalog() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('class', 'analog');
  svg.setAttribute('aria-hidden', 'true');
  const marks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const r = i % 3 === 0 ? 4.5 : 3;
    return `<circle class="a-mark" cx="${(100 + 76 * Math.sin(a)).toFixed(2)}" cy="${(100 - 76 * Math.cos(a)).toFixed(2)}" r="${r}"/>`;
  }).join('');
  svg.innerHTML = `
    <path class="a-dial" d="${materialShapePath('cookie12Sided', 200)}"/>
    ${marks}
    <line class="a-hand a-hour" x1="100" y1="108" x2="100" y2="54"/>
    <line class="a-hand a-min" x1="100" y1="112" x2="100" y2="32"/>
    <line class="a-hand a-sec" x1="100" y1="118" x2="100" y2="26"/>
    <circle class="a-hub" cx="100" cy="100" r="7"/>`;
  const hands = {
    hour: { el: svg.querySelector('.a-hour'), deg: null },
    min: { el: svg.querySelector('.a-min'), deg: null },
    sec: { el: svg.querySelector('.a-sec'), deg: null },
  };

  function turn(hand, target) {
    if (hand.deg === null) hand.deg = target;
    else hand.deg += ((((target - hand.deg) % 360) + 540) % 360) - 180;
    hand.el.style.transform = `rotate(${hand.deg}deg)`;
    hand.el.dataset.angle = String(((hand.deg % 360) + 360) % 360);
  }

  return {
    element: svg,
    /** Sets the hands for a time; `seconds` shows the second hand. */
    set(now, seconds) {
      const d = new Date(now);
      const s = d.getSeconds();
      const m = d.getMinutes() + s / 60;
      const h = (d.getHours() % 12) + m / 60;
      turn(hands.hour, h * 30);
      turn(hands.min, m * 6);
      turn(hands.sec, s * 6);
      hands.sec.el.style.display = seconds ? '' : 'none';
    },
  };
}
