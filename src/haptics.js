// Haptics, by level rather than by milliseconds, so the whole app feels the same:
//   tick     a faint click: drag steps, thresholds, keypad digits, steppers
//   tap      a light tap: buttons, chips, switches, navigation
//   confirm  a firm tap: start and pause, a mode switched, a timer set
//   heavy    a heavier tap: reset, skip
// At most one every 35 ms, so a fast drag gives distinct clicks, not a buzz.
//
// Android browsers have the Vibration API. iOS Safari has none; from iOS 18 a
// checkbox with the `switch` attribute gives a system haptic when it toggles, so
// clicking its label stands in for any level there. That is a workaround, not an
// API: Apple may change it, and it may not fire outside a direct tap.
//
// The alarm buzzes through alarmBuzz(), outside the Vibration setting: it is a
// notification, not feedback.
import { settings } from './settings.js';

const LEVELS = { tick: 8, tap: 14, confirm: 22, heavy: 34 };
const GAP = 35;

const canVibrate = typeof navigator.vibrate === 'function';
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let last = -Infinity;
let iosLabel = null;

function iosTap() {
  if (!iosLabel) {
    iosLabel = document.createElement('label');
    iosLabel.setAttribute('aria-hidden', 'true');
    iosLabel.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:-10px';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    iosLabel.append(input);
    document.body.append(iosLabel);
  }
  iosLabel.click();
}

/** Plays a haptic level, if the device can and the Vibration setting is on. */
export function haptic(level = 'tap') {
  if (!settings.haptics) return;
  const now = performance.now();
  if (now - last < GAP) return;
  last = now;
  if (canVibrate) navigator.vibrate(LEVELS[level] ?? LEVELS.tap);
  else if (isIOS) iosTap();
}

/** The alarm's pattern (Android only). */
export function alarmBuzz(pattern) {
  if (canVibrate) navigator.vibrate(pattern);
}

/** Whether this device can give any haptic at all, for the setting's note. */
export const hapticsAvailable = canVibrate || isIOS;
