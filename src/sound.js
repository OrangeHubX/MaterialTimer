// Alarm sounds. Chime, Marimba and Soft beep are synthesised with Web Audio (no
// files). Classic is the v1 mp3. Every repeat for the whole ring is scheduled on the
// audio clock up front, so a throttled background tab cannot stall it. The ring stops
// by itself after RING_SECONDS.

export const SOUNDS = [
  { value: 'chime', text: 'Chime' },
  { value: 'marimba', text: 'Marimba' },
  { value: 'beep', text: 'Soft beep' },
  { value: 'classic', text: 'Classic' },
];

const RING_SECONDS = 60;
const FADE_SECONDS = 10;
const FADE_FROM = 0.2;

let ctx = null;
let ring = null; // { master, nodes, timer, audio }

function context() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

/** Call from a user gesture: browsers only let audio start after one. */
export function unlock() {
  const c = context();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

/** One struck note: sine partials with an exponential decay. */
function note(c, out, nodes, t, freq, { partials, attack, decay, peak, type = 'sine' }) {
  for (const [ratio, amp] of partials) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * amp, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay * (ratio > 1 ? 0.6 : 1));
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
    nodes.push(osc);
  }
}

const BELL = { partials: [[1, 1], [2.76, 0.45], [5.4, 0.18]], attack: 0.006, decay: 2.4, peak: 0.28 };
const MARIMBA = { partials: [[1, 1], [4, 0.3], [10, 0.08]], attack: 0.004, decay: 0.7, peak: 0.34 };
const BEEP = { partials: [[1, 1]], attack: 0.012, decay: 0.16, peak: 0.22, type: 'triangle' };

/** Each pattern: notes [offset s, Hz] and how often it repeats. */
const PATTERNS = {
  chime: { every: 3.2, voice: BELL, notes: [[0, 1046.5], [0.38, 784], [0.76, 659.25]] },
  marimba: { every: 2.6, voice: MARIMBA, notes: [[0, 440], [0.14, 554.37], [0.28, 659.25], [0.42, 880]] },
  beep: { every: 1.6, voice: BEEP, notes: [[0, 880], [0.22, 880]] },
};

function schedule(kind, out, start, until) {
  const c = ctx;
  const p = PATTERNS[kind];
  const nodes = [];
  for (let t = start; t < until; t += p.every) {
    for (const [off, f] of p.notes) note(c, out, nodes, t + off, f, p.voice);
  }
  return nodes;
}

/** Starts ringing. `volume` 0..100; `fade` ramps from 20% to full over 10 s. */
export function start(kind, { volume = 70, fade = true, audio } = {}) {
  stop();
  const level = Math.max(0, Math.min(1, volume / 100));
  if (kind === 'classic' || !PATTERNS[kind]) {
    if (!audio) return;
    audio.loop = true;
    audio.currentTime = 0;
    audio.volume = fade ? level * FADE_FROM : level;
    audio.play().catch(() => {});
    const t0 = performance.now();
    const fader = fade
      ? setInterval(() => {
          const k = Math.min(1, (performance.now() - t0) / (FADE_SECONDS * 1000));
          audio.volume = level * (FADE_FROM + (1 - FADE_FROM) * k);
          if (k >= 1) clearInterval(fader);
        }, 250)
      : null;
    ring = { audio, fader, timer: setTimeout(stop, RING_SECONDS * 1000) };
    return;
  }
  const c = context();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const master = c.createGain();
  const t = c.currentTime + 0.05;
  master.gain.setValueAtTime(fade ? level * FADE_FROM : level, t);
  if (fade) master.gain.linearRampToValueAtTime(level, t + FADE_SECONDS);
  master.connect(c.destination);
  const nodes = schedule(kind, master, t, t + RING_SECONDS);
  ring = { master, nodes, timer: setTimeout(stop, (RING_SECONDS + 3) * 1000) };
}

export function stop() {
  if (!ring) return;
  clearTimeout(ring.timer);
  if (ring.fader) clearInterval(ring.fader);
  if (ring.audio) {
    ring.audio.pause();
    ring.audio.currentTime = 0;
  }
  if (ring.master) {
    const t = ctx.currentTime;
    // A short release instead of a click.
    ring.master.gain.cancelScheduledValues(t);
    ring.master.gain.setValueAtTime(ring.master.gain.value, t);
    ring.master.gain.linearRampToValueAtTime(0, t + 0.08);
    const { master, nodes } = ring;
    setTimeout(() => {
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      master.disconnect();
    }, 120);
  }
  ring = null;
}

/** Plays one round of a sound (settings preview, or the cue when a phase auto-starts). */
export function playOnce(kind, { volume = 70, audio } = {}) {
  const level = Math.max(0, Math.min(1, volume / 100));
  if (kind === 'classic' || !PATTERNS[kind]) {
    if (!audio) return;
    stop();
    audio.loop = false;
    audio.volume = level;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    ring = { audio, timer: setTimeout(stop, 3000) };
    return;
  }
  const c = context();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const out = c.createGain();
  out.gain.value = level;
  out.connect(c.destination);
  const t = c.currentTime + 0.03;
  schedule(kind, out, t, t + 0.01);
  setTimeout(() => out.disconnect(), 4000);
}

/** For automated checks. */
export const debug = () => ({ ringing: !!ring, nodes: ring?.nodes?.length || 0, context: ctx?.state || 'none' });
