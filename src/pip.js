// Picture-in-Picture.
//
// 1. Document Picture-in-Picture (window.documentPictureInPicture): the live #face
//    element, with its controls, moves into an always-on-top window and back.
// 2. Otherwise, where the browser can put a <video> in PiP: the face is drawn on a
//    canvas once per tick and streamed into a muted video; play/pause/skip go through
//    the Media Session API, which the PiP window shows as buttons.
// 3. Neither: unsupported, and the app hides its PiP button.
// Support is detected, never assumed from the browser's name.

import { attachDocument } from './theme.js';

const hasDocumentPiP = () => 'documentPictureInPicture' in window;
const hasVideoPiP = () =>
  !!document.pictureInPictureEnabled &&
  typeof HTMLVideoElement !== 'undefined' &&
  'requestPictureInPicture' in HTMLVideoElement.prototype &&
  typeof HTMLCanvasElement !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype;

/**
 * @param {object} o
 * @param {HTMLElement} o.face          the element shown in PiP
 * @param {HTMLElement} o.home          where the face lives in the page
 * @param {HTMLElement} o.placeholder   shown in the page while the face is away
 * @param {(open: boolean, win?: Window) => void} o.onChange
 * @param {() => {time: string, label: string, sub: string, progress: number, running: boolean, countdown: boolean}} o.snapshot
 * @param {{play: () => void, pause: () => void, skip?: () => void}} o.actions
 */
export function createPiP(o) {
  let pipWin = null;
  let video = null;
  let canvas = null;
  let detachTheme = null;

  const supported = hasDocumentPiP() ? 'document' : hasVideoPiP() ? 'video' : null;

  // Document PiP ----------------------------------------------------------------

  async function openDocument() {
    const rect = o.face.getBoundingClientRect();
    const width = Math.round(Math.min(480, Math.max(300, rect.width * 0.4)));
    pipWin = await window.documentPictureInPicture.requestWindow({ width, height: Math.round(width * 0.62) });
    const doc = pipWin.document;

    const base = doc.createElement('base');
    base.href = document.baseURI;
    doc.head.append(base);
    doc.title = document.title;
    const lock = doc.createElement('meta');
    lock.name = 'darkreader-lock'; // the app has its own dark themes
    doc.head.append(lock);
    // Copy the page's stylesheets: <link>s by URL, inline <style>s by text.
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
      if (node.tagName === 'LINK') {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = node.href;
        doc.head.append(link);
      } else {
        const style = doc.createElement('style');
        style.textContent = node.textContent;
        doc.head.append(style);
      }
    });
    doc.documentElement.classList.add('pip');
    doc.body.classList.add('pip', 'ready');
    detachTheme = attachDocument(doc);

    doc.body.append(o.face);
    o.placeholder.hidden = false;
    o.onChange(true, pipWin);

    pipWin.addEventListener('pagehide', () => {
      o.home.append(o.face);
      o.placeholder.hidden = true;
      if (detachTheme) detachTheme();
      detachTheme = null;
      pipWin = null;
      o.onChange(false);
    });
  }

  // Video PiP fallback ----------------------------------------------------------

  function ensureVideo() {
    if (video) return;
    canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0';
    document.body.append(video);
    video.srcObject = canvas.captureStream();
    video.addEventListener('leavepictureinpicture', () => {
      video.pause();
      o.onChange(false);
    });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      const safe = (action, fn) => {
        try {
          ms.setActionHandler(action, fn);
        } catch {}
      };
      safe('play', () => o.actions.play());
      safe('pause', () => o.actions.pause());
      if (o.actions.skip) safe('nexttrack', () => o.actions.skip());
    }
  }

  // The face's own phase roles (app.css), so the video matches the page.
  function css(name) {
    return getComputedStyle(o.face).getPropertyValue(name).trim();
  }

  /** Draws the current state on the canvas the PiP video streams. */
  function draw() {
    if (!canvas) return;
    const s = o.snapshot();
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const font = getComputedStyle(document.body).fontFamily;
    ctx.fillStyle = css('--c-face') || '#fff';
    ctx.fillRect(0, 0, W, H);
    const fillTop = H * (1 - (s.countdown ? s.progress : 0));
    if (s.countdown && s.progress > 0) {
      ctx.fillStyle = css('--c-fill') || '#ddd';
      ctx.beginPath();
      ctx.roundRect(0, fillTop, W, H - fillTop + 40, [40, 40, 0, 0]);
      ctx.fill();
    }
    // Colour on colour: text over the fill takes the fill's on-colour.
    const on = (y, own) => (y > fillTop ? css('--c-on-fill') : own) || '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = on(H * 0.2, css('--c-on-surface-variant'));
    ctx.font = `500 28px ${font}`;
    ctx.fillText(s.label, W / 2, H * 0.2);
    ctx.fillStyle = on(H * 0.55, css('--c-digits'));
    const size = s.time.length > 5 ? 128 : 160;
    ctx.font = `${s.running ? 600 : 300} ${size}px ${font}`;
    ctx.fontVariantNumeric = 'tabular-nums';
    ctx.fillText(s.time, W / 2, H * 0.55);
    if (s.sub) {
      ctx.fillStyle = on(H * 0.85, css('--c-on-surface-variant'));
      ctx.font = `400 26px ${font}`;
      ctx.fillText(s.sub, W / 2, H * 0.85);
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = s.running ? 'playing' : 'paused';
      } catch {}
    }
  }

  async function openVideo() {
    ensureVideo();
    draw();
    await video.play();
    await video.requestPictureInPicture();
    o.onChange(true);
  }

  // Public ----------------------------------------------------------------------

  const isOpen = () => !!pipWin || (!!video && document.pictureInPictureElement === video);

  async function open() {
    if (isOpen()) return;
    if (supported === 'document') await openDocument();
    else if (supported === 'video') await openVideo();
  }

  function close() {
    if (pipWin) pipWin.close();
    else if (video && document.pictureInPictureElement === video) document.exitPictureInPicture();
  }

  return {
    supported,
    isOpen,
    open,
    close,
    toggle: () => (isOpen() ? close() : open()),
    /** The PiP window while Document PiP is open: timers run on it, so they are not throttled with the hidden tab. */
    window: () => pipWin,
    /** Call on every tick: repaints the video fallback. */
    render: () => {
      if (video && document.pictureInPictureElement === video) draw();
    },
  };
}
