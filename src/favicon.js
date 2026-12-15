// Live tab icon: a progress ring with the minutes left (seconds in the last minute),
// in the scheme's colours, so a pinned or background tab still shows the timer.
// Redrawn only when what it shows changes. Some browsers (Safari) may not update a
// tab icon at run time; the static icon then stays.

const SIZE = 64;
let link = null;
let staticHref = '';
let staticSizes = '';
let lastKey = '';
let canvas = null;

function ensure() {
  if (link) return true;
  link = document.querySelector('link[rel="icon"]');
  if (!link) return false;
  staticHref = link.getAttribute('href');
  staticSizes = link.getAttribute('sizes') || '';
  return true;
}

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--mtrl-sys-color-${name}`).trim();

/** Back to the app icon. */
export function clearFavicon() {
  if (!ensure() || lastKey === '') return;
  lastKey = '';
  link.setAttribute('href', staticHref);
  if (staticSizes) link.setAttribute('sizes', staticSizes);
}

/**
 * @param {{ fraction: number, text: string, accent: 'primary'|'tertiary', font: string }} d
 *   fraction: 0..1 of the ring to draw; text: what to print in the middle.
 */
export function drawFavicon({ fraction, text, accent = 'primary', font }) {
  if (!ensure()) return;
  const colours = ['surface', 'on-surface', accent, 'surface-container-highest'].map(cssVar);
  const key = `${Math.round(fraction * 48)}|${text}|${accent}|${colours.join(',')}|${font}`;
  if (key === lastKey) return;
  lastKey = key;
  const [surface, onSurface, ring, track] = colours;
  canvas ||= document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  const c = SIZE / 2;
  g.fillStyle = surface;
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.strokeStyle = track;
  g.beginPath();
  g.arc(c, c, c - 6, 0, Math.PI * 2);
  g.stroke();
  if (fraction > 0) {
    g.strokeStyle = ring;
    g.beginPath();
    g.arc(c, c, c - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, fraction));
    g.stroke();
  }
  g.fillStyle = onSurface;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const px = text.length >= 3 ? 22 : 30;
  g.font = `700 ${px}px ${font}`;
  g.fillText(text, c, c + 2);
  link.setAttribute('href', canvas.toDataURL('image/png'));
  link.setAttribute('sizes', `${SIZE}x${SIZE}`);
}
