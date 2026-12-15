# Material Timer: notes for agents

A PWA desk clock, Pomodoro timer, countdown and stopwatch. It is built in Material 3 Expressive with the `material` npm package (the library documented at md3.io, by floor, MIT). It does not use Google's `@material/web`: that library is in maintenance mode and has no Expressive components.

## Build

- `npm ci`, then `npm run build` → `dist/` (esbuild, `scripts/build.mjs`). `npm run dev` watches and serves on :8080.
- The build:
  - bundles `src/main.js` and the CSS it imports into `dist/assets/app-[hash].{js,css}`;
  - copies `public/`;
  - fills `%APP_CSS%`, `%APP_JS%` and `%APP_VERSION%` into `src/index.html`;
  - writes the service worker's precache list and cache version into `dist/sw.js`.
- The version comes from `package.json` (`2.0.0` → `v2.0`), injected as `__APP_VERSION__`.
- Colour schemes are generated at build time by `scripts/schemes.mjs`. They use the M3 2025 colour spec with the tonal-spot variant, and are injected as `__SCHEMES__` (`{ names, schemes, night }`), so no colour library ships.
  - There is one light and one dark scheme per warm preset seed, plus a night scheme (dark Honey).
  - Don't switch to the `expressive` scheme *variant*: it rotates hue, and a green seed comes out red.
  - Each scheme adds break roles from its own tertiary palette:
    - `--app-break-surface`: the face on a break (tone 95 light, 15 dark);
    - `--app-break-accent`: the digits on a break (tertiary in light; tone 80 in dark, because 2025 dark tertiary is nearly white);
    - `--app-break-container` / `--app-on-break-container`: the break fill. In light schemes these are the 2025 tertiary-container pair. In dark schemes they are tones 30/90, because the 2025 dark tertiary-container is a light tone that would flood the screen.
- **The build fails on low contrast.** `checkContrast` tests every foreground/background pair in `PAIRS` and `NIGHT_PAIRS`, in every scheme. If you draw a colour on a new background, add the pair there.
- Pages deploys `dist/` on push to `main`.

## Layout of src/

| File | What it does |
|---|---|
| `index.html` | Page shell; `@font-face` rules for Allo; pre-paint script for font and dark mode |
| `main.js` | All UI: material factories, rendering, ticking, alarm, dialogs, settings, full screen, power save, wake lock, shortcuts, PiP wiring |
| `engine.js` | Timer state. **Timestamp-based** (`endAt`, `swStartAt`): the display is derived from `Date.now()`, never decremented per tick |
| `pendulum.js` | Stopwatch pendulum. **Frozen design**: the user asked to keep it exactly as in v1.5. Only its colours come from tokens |
| `indicators.js` | The other stopwatch indicators (Settings → Stopwatch indicator → Style, key `swIndicator`): `wave` (material wavy bar through each minute; `data-theme` `sw-run`/`sw-still` starts and stops its drift), `dots` (60, two rows of six groups of five), `breath` (4-4-4-4 box breathing). Drawn from elapsed time on the face window's frames, like the pendulum. `showPendulum` still switches the indicator on and off |
| `haptics.js` | Named haptic levels on the Vibration API, a 35 ms throttle, and the iOS 18 `<input type=checkbox switch>` workaround where there is no Vibration API (unverified on devices) |
| `sheet-swipe.js` | `swipeToClose(sheet)`: drag a bottom sheet down from its header, or from its content while scrolled to the top; touch events, so it can claim the gesture from scrolling |
| `url.js` | Bookmarkable state: parses `?mode= / ?t= / name / focus / short / long / sessions`, and keeps the address bar current with `replaceState`. Links never auto-start |
| `sound.js` | Alarm sounds: Web Audio chime, marimba and beep, plus the Classic mp3. A whole 60 s ring is scheduled on the audio clock up front. `unlock()` runs on the first gesture. `ticking()` keeps Clock-mode ticks scheduled about 1.5 s ahead, aligned to wall-clock seconds |
| `favicon.js` | Live tab icon: a canvas ring with the minutes left, redrawn only when it changes |
| `analog.js` | Analog face: `materialShapePath('cookie12Sided')` dial, optional numerals, hands turned by the shortest way. Each hand has an invisible wide `.a-grab` line on top to drag it (pointer capture); on release it springs back to the time. **Hands turn through the SVG `transform` attribute with a JS spring, never a CSS transform/transition**: Chrome gives a CSS-transformed SVG element its own compositor layer, and where the GPU compositor skips layer-edge anti-aliasing (Windows) the hands' long sides come out jagged |
| `pip.js` | Document Picture-in-Picture (moves `#face` into the PiP window), plus a canvas → video PiP fallback with Media Session controls |
| `theme.js` | Applies the scheme, light/dark/system, and font style to the page and to the PiP document |
| `settings.js` | localStorage settings, with types (`BOOL`, `NUM` with ranges, `JSON_KEYS`). v1.x keys (`seed`, `theme`, `showPendulum`, `showPendulumIdle`, `psEnabled`, `psMinutes`) are read unchanged. Old seeds map to the nearest warm preset (`SEED_MIGRATION`) |
| `icons.js` | Material Symbols SVGs (rounded + sharp) as an in-page `<symbol>` sprite; `icon(name)` returns `<svg><use href="#i-name">`. The outer viewBox must start at 0 (`0 0 24 24`), or the symbol renders out of view |
| `styles/app.css` | Layout, M3 Expressive spring tokens (copied from material's motion tokens), states (`fs`, `cv`, `ps-active`, `pip`) |

## Rules

- **Use material's factories (`createButton` …), not its `<m-*>` web components.** The web components use shadow DOM with constructed stylesheets, which can't be shared with the Document PiP window. Factories render light DOM styled by global `.mtrl-*` CSS, which is copied into that window.
- Compact window (< 600px): the modes are an M3 navigation bar at the bottom (`#bottom-nav`), the top bar holds only the actions, sheets are bottom sheets, and progress is **always the full-screen fill**. `#face-inner` keeps the same room (`--bar-room`) above and below, so the time stays centred. ≥ 600px: navigation rail, side sheet and dialogs, and the Fill or Wavy bar setting.
- **Touch gestures:** a horizontal swipe on `#face` changes mode (`swipeModes()`, through `trySwitchMode`, so it confirms when dirty). It ignores swipes that start on `SWIPE_SKIP` (hands, presets, buttons, chips, inputs), and swallows the click a swipe ends with. `#face` is `touch-action: pan-y`. Sheets close on a downward swipe (`sheet-swipe.js`).
- **Haptics:** call `haptic('tick' | 'tap' | 'confirm' | 'heavy')` from `haptics.js`, never `navigator.vibrate` (except `alarmBuzz()` for the alarm). It throttles to one per 35 ms and respects Settings → Vibration. PiP is hidden on touch-only devices (`pipAllowed()`).
- **Face layout:** `#face-inner` is a three-row grid (`#face-top`, `#face-mid`, `#face-bottom`, rows `1fr auto 1fr`), so the time sits at the face's centre whether or not the chrome shows. Put new elements in the top or bottom group, not between them.
- **Digits:** `#time` is the click target; its text is in `.t-wrap`, which is what moves (bounce) and what carries the colour split, so the target never shrinks under the pointer. Size is `--t` per context × `--time-scale` (Settings → Digit size). Weight springs 300 → 600 when running (`--spring-weight`, 400 ms: start and pause should feel immediate). Tests read `#time .t-wrap`, because `#time` also holds the in-place editor (`.t-edit`).
- **Colour on colour:** every foreground uses the `on-*` role of the surface under it. Digits use `--c-digits` (the phase accent; on-surface-variant under night light). Over the progress fill, `.t-wrap` and `#subline` are painted with a hard-stop gradient (`background-clip: text`): `--c-above` above the fill's edge, `--c-on-fill` below it. `--split` is written by `splitOverFill()` from the fill's live position, every frame only while the edge crosses the text (`followFill()`).
- **Progress fill:** `#progress-fill` is face-sized and moved with `transform: translateY()`. While running, one linear transition over the remaining time carries it to the end (smooth, sub-pixel, on the compositor). `syncFill()`, called from `render()`, sets its exact position on any state change, so a pause stops it at once. Call `springFill()` before `render()` to ease a jump (reset, skip, a new phase) with a spring. Don't animate `height`: it snaps to whole pixels and steps.
- **Phases:** `#face[data-phase=focus|short|long]`. Breaks switch the face to the break surface and accent, and remap the primary roles to tertiary inside the face. Tonal buttons keep secondary-container: the break container would hide them over the break fill. The wavy bar draws on canvas and only re-reads colours when a `data-theme` attribute changes: `theme.js` sets one on `<html>`, `render()` one on the bar.
- Timers run on the PiP window's `setTimeout` while it is open, because the opener tab may be hidden and throttled. Countdown completion also has its own single `setTimeout`, outside the tick chain.
- **Dialogs:** don't use material's `dialog.confirm()`: it adds a new pair of buttons on every call. Build the dialog once with fixed buttons (see `switchDialog`).
- **Keypad sheet:** the sheet sets a 20px line height, so the display sets its own (1.2), or the 48px digits clip at the top. Typed digits are `span.on` in primary, the zeros still waiting in outline; keys are neutral (surface-container-highest).
- **Time entry:** touch opens the keypad sheet; mouse, pen and keyboard edit the digits in place (`openTimeEntry()` decides by the last input type).
- Adding an icon: add its name to the list in `src/icons.js`, in both the rounded and the sharp imports, and to the two maps.
- Fonts: `public/fonts/allo-{round,sharp}-{latin,cyrillic}.woff2` are generated by `scripts/subset-font.py` and committed. `ROND` is pinned to 100 or 0; `wght` and `opsz` stay variable.

## Checking changes

There is no test runner in the repo. Serve `dist/` and drive it with Playwright (Chromium is preinstalled in cloud sessions). Use `page.clock` for timer accuracy. To test PiP in headless Chromium, stub `documentPictureInPicture.requestWindow` with `window.open`. `window.__mt` exposes state, settings and the PiP controller, read-only, for checks.
