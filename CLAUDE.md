# Material Timer: notes for agents

Material Timer is a PWA desk clock, Pomodoro timer, countdown and stopwatch in **Material 3 Expressive**. Its components are **`@m3e/web`** (Lit web components by matraic, MIT, pinned).

**Read `docs/m3-expressive.md` before any UI work.** It holds:
- the M3 Expressive rules this app follows (springs, shapes, colour roles, component specs), with their sources;
- the m3e specifics.

Update it when you learn something new about M3E or m3e. m3.material.io renders client-side: read it in a real browser (Claude in Chrome), not with a plain fetch.

## Design rules (the short version of the doc)

- **Motion:** springs only, from the tokens (`--spring-*` in CSS; `SPRING` in JS reads the same properties, so app.css is the one source). Spatial springs move things; effects springs fade and recolour. Fast is for small things, default for most, slow for full-screen. No hard-coded `0.3s` or `ease-out`. The one exit curve is `--motion-exit`; loops (the running dot, the pendulum, the card ring) keep their own timing.
- **Colour:** every foreground uses the `on-*` role of the surface under it. Text needs 4.5:1, non-text and clustered buttons 3:1. Add each new pair to `PAIRS`: the build fails on low contrast.
- **Type:** M3 roles only (display, headline, title, body, label), with tabular figures for times. Use emphasized (weight 500+) for selected and committing elements. In CSS, text takes `font: var(--type-<role>)` (rem, so it scales with the browser's font size like m3e's): no px font sizes. `font` resets `font-variant-numeric`, so put `tabular-nums` after it.
- **Shape:** the corner scale only (4/8/12/16/20/28/32/48/full), as `--shape-xs` … `--shape-xxl` / `--shape-full`: no literal radius in CSS. Grouped items get large outer and small inner corners.
  - **Nested shapes are concentric:** the outer radius is the inner radius plus the gap between them, with the same gap on every side (M3 optical roundness: inner = outer − padding). Derive one from the other in CSS (`calc`), never pick both by eye. An outline's radius is the border radius plus `outline-offset`.
- **Components:**
  - connected button groups for 2–3 options, on one line, spanning their container;
  - a single-select list for four or more;
  - dialogs: at most two text-button actions, confirm at the trailing edge;
  - Settings' side sheet on the **leading** edge, next to its rail button (the user's decision; M3 puts side sheets on the trailing edge);
  - labels never truncated.
- **Haptics:** by level from `haptics.js`, matched to importance (see the doc). Every control that does something gives feedback.
- **Back** closes the top sheet or dialog (`closesOnBack()`). Register every new overlay.

## Build

- `npm ci`, then `npm run build` → `dist/` (esbuild, `scripts/build.mjs`). `npm run dev` watches and serves on :8080. The build runs on Windows too: paths come from `fileURLToPath`, and output paths are turned to forward slashes for the asset regexes and the service worker's precache list.
- The build:
  - bundles `src/main.js` and the CSS it imports into `dist/assets/app-[hash].{js,css}`;
  - copies `public/`;
  - fills `%APP_CSS%`, `%APP_JS%` and `%APP_VERSION%` into `src/index.html`;
  - writes the service worker's precache list and cache version into `dist/sw.js`.
- The version comes from `package.json` (`3.3.0` → `v3.3`), injected as `__APP_VERSION__`.
- Colour schemes are generated at build time by `scripts/schemes.mjs`, from `material/theme/2025` (M3 2025 colour spec, tonal-spot variant). They are injected as `__SCHEMES__` (`{ names, schemes, night }`), so no colour library ships.
  - The `material` package stays a dependency for this, and for `materialShapePath` in `analog.js` (tree-shaken, about 9 KB).
  - Its UI components are no longer used.
  - Scheme keys are standard `--md-sys-color-*` roles, which m3e reads directly.
  - There is one light and one dark scheme per warm preset seed, plus a night scheme (dark Honey).
  - Don't switch to the `expressive` scheme *variant*: it rotates hue, and a green seed comes out red.
  - Each scheme adds break roles from its own tertiary palette:
    - `--app-break-surface`: the face on a break;
    - `--app-break-accent`: the digits on a break;
    - `--app-break-container` / `--app-on-break-container`: the break fill (in dark schemes, tones 30/90, because the 2025 dark tertiary-container is light);
    - `--app-break-tonal` / `--app-on-break-tonal`: tonal buttons and the nav pill on a break;
    - `--app-break-bar`: nav bar, top bar and page on a break.
- **The build fails on low contrast.** `checkContrast` tests every pair in `PAIRS` and `NIGHT_PAIRS`, in every scheme. If you draw a colour on a new background, add the pair there.
- Pages deploys `dist/` on push to `main`.

## Layout of src/

| File | What it does |
|---|---|
| `index.html` | Page shell; `@font-face` rules for Allo; pre-paint script for font and dark mode; `<meta name="darkreader-lock">` (the app has its own dark themes: Dark Reader recoloured the dial, hands and state layers) |
| `shady.js` | **Must be `main.js`'s first import.** Sets `window.ShadyCSS = { nativeShadow: false }` so Lit puts component styles in `<style>` tags instead of adoptedStyleSheets, which are lost when `#face` moves into the PiP window. Relies on a Lit internal: after any Lit/m3e upgrade, open PiP and check the controls are styled |
| `m3e.js` | The `@m3e/web` modules in use. Import only what you use (the library is about 528 KB minified) |
| `ui.js` | DOM helpers: `h()`, `iconEl()`, `iconButton()`, `button()`, `choiceGroup()` (connected button group with one required selection), `SPRING` (the M3E springs for WAAPI, read from the CSS tokens), `springPeak()`, `reducedMotion()`, `reveal(el, show)` (animated height, padding, min-height, margins and opacity from 0, so a row makes room in place; reversible mid-way), `flip(els, change)` (layout moves glide on default spatial), `springRadius(el)` / `morphTarget(el, radius)` (shape morphs that go straight to the new shape, see the doc), `afterPress(el, fn)` (runs once m3e's pressed state ends), `ghost(el, frame)` (a fixed snapshot with its computed look inlined, for fades and flights), `iconButton().setIcon()` (the new icon fades through), `fadeThrough(el, change)` / `fadeIn(el)` (M3 fade through), `dragDismiss(down, el, opts)` (swipe to dismiss: snackbars, Insights entries, timer cards) |
| `main.js` | All UI: rendering, ticking, alarm, dialogs, settings, full screen, power save, wake lock, shortcuts, PiP wiring, layout measurement, keypad flight, back handling |
| `digits.js` | Rolling digits. Each character is a cell. A changed digit rolls in on the fast spatial spring: down for a countdown, up for count-up and the clock. The same cells are built in both colour layers (`.t-wrap`, `.t-over`), so they roll in sync |
| `engine.js` | Timer state. **Timestamp-based** (`endAt`, `swStartAt`): the display is derived from `Date.now()`, never decremented per tick |
| `pendulum.js` | Stopwatch pendulum. **Frozen design**: the user asked to keep it exactly as in v1.5. Only its colours come from tokens |
| `indicators.js` | The other stopwatch indicators (Settings → Stopwatch → Indicator, key `swIndicator`). All are drawn from elapsed time on the face window's frames, like the pendulum. `swIndicatorOn` switches the indicator on and off |
| `ripple.js` | The Ripple indicator: a WebGL fragment shader (ring, turbulence wobble, per-pixel grain, sparkles), with a 2D-canvas fallback |
| `haptics.js` | Named haptic levels on the Vibration API, a 35 ms throttle, and the iOS 18 `<input type=checkbox switch>` workaround where there is no Vibration API (unverified on devices) |
| `url.js` | Bookmarkable state: parses `?mode= / ?t= / name / focus / short / long / sessions`, and keeps the address bar current with `replaceState`. Links never auto-start |
| `sound.js` | Alarm sounds: Web Audio chime, marimba and beep, plus the Classic mp3. A whole 60 s ring is scheduled on the audio clock up front. `unlock()` runs on the first gesture. `ticking()` keeps Clock-mode ticks scheduled about 1.5 s ahead, aligned to wall-clock seconds |
| `favicon.js` | Live tab icon: a canvas ring with the minutes left, redrawn only when it changes |
| `analog.js` | Analog face (see "Analog face" under Rules) |
| `pip.js` | Document Picture-in-Picture (moves `#face` into the PiP window, with copies of the page's styles and the Dark Reader lock), plus a canvas → video PiP fallback with Media Session controls |
| `theme.js` | Applies the scheme, light/dark/system and font style to the page and to the PiP document. `setChromeColor('surface' \| 'break' \| 'black')` sets `meta theme-color` (the browser's own toolbar) |
| `history.js` | Time history for Insights (localStorage `mtHistory`, a year): seconds per day for Focus, Timer and Stopwatch, Focus sessions, seconds per intention, a session log, daily goals. `track()` is fed by `trackHistory()` on every render. `rename()`, and `exportData()` / `describe()` / `merge()` / `replaceAll()` for backups (`normalize()` checks every store read from outside) |
| `insights.js` | The Insights destination: week card, filter chips, bar chart, tiles, intentions, session log, lifetime, goal dialog. Plain HTML/CSS charts |
| `settings.js` | localStorage settings, with types (`BOOL`, `NUM` with ranges, `JSON_KEYS`, `ENUMS`). See "Settings keys" under Rules. `exportSettings()` / `storeSettings()` for backups |
| `backup.js` | Export and import (Settings → Your data): one JSON file `{ app: 'material-timer', format: 1, version, exportedAt, settings, history, timers }`; `parse()` validates, `restore(data, 'merge' \| 'replace')` writes, `undo()` puts back the state before the last import (kept in sessionStorage) |
| `icons.js` | Material Symbols SVGs (rounded + sharp) as an in-page `<symbol>` sprite; `icon(name)` returns `<svg><use href="#i-name">`. The outer viewBox must start at 0 (`0 0 24 24`), or the symbol renders out of view |
| `styles/app.css` | Layout, M3E spring and shape tokens, break and power-save states, m3e overrides |

The indicators in `indicators.js`:
- `wave`: a travelling sine wave on canvas, one wavelength a second. **It is not a progress bar:** a stopwatch has nothing to reach.
- `dots`: 60 dots, two rows of six groups of five.
- `ripple`: drawn by `ripple.js`.

## Rules

- **Components are `@m3e/web` elements** (`m3e-button`, `m3e-icon-button`, `m3e-dialog`, `m3e-bottom-sheet`, …), created with the helpers in `ui.js`. Style them through their `--m3e-*` variables and the `--md-sys-*` tokens, not by reaching into shadow DOM.
  - Slotted SVG icons are sized by m3e (`::slotted(svg)` 1em). Don't size `.app-icon` from page CSS: page rules beat `::slotted`.
- **Compact window (< 600px):**
  - The modes are an `m3e-nav-bar` at the bottom (`#bottom-nav`), and the top bar holds only the actions. The bar has at least 12px at each side (more for safe areas), so the end items and their pills keep off the screen's edges.
  - Every item shows its label (M3: nav bar labels always shown). Until v3.3 only the selected one did; five labels fit a 360px bar untruncated.
  - Settings is a full-screen page (`.side-sheet.full`: an M3 small top app bar with back and the title; no close, Back leaves); the keypad is a bottom sheet.
  - Progress is **always the full-screen fill**.
  - A `ResizeObserver` measures the top bar and the nav bar into `--top-room` / `--bottom-room` on `:root`. `#face-inner` pads by them, so the time is centred in the space between the bars; the snackbar sits above the nav with them.
- **≥ 600px:**
  - navigation rail; Settings is a modal side sheet on the **leading (left) edge**, beside the rail's Settings button (`.side-sheet`, a native `<dialog>`, because m3e has no side sheet). The user asked for it there; M3's default is the trailing edge. RTL mirrors it;
  - the Fill or Wavy bar setting applies.
- **Face layout:**
  - `#face-inner` is a three-row grid (`#face-top`, `#face-mid`, `#face-bottom`, rows `1fr auto 1fr`), so the time sits at the centre.
  - Each group centres in its own row, so the room between a group and the digits is about the room between it and the face's edge (the user's request). `--face-gap` is only the least room on the digits' side.
  - Except what belongs to the time: the focus dots (`#sessions`) and the stopwatch indicator (`#sw-pendulum`, `#sw-ind`) stay `--face-gap` above the digits (`order: 2`). The chip, small clock and today's count centre in the room above them, between `#face-top`'s `::before` and `::after` spacers.
  - `.t-move` is trimmed to the glyphs with negative margins (`--trim-top` / `--trim-bottom`, measured from the font by `measureTrim()`), so the gaps are what they look like.
  - The line under the time (`#subline`: the date, the editing keys) belongs to the time as well: `order: -1` in `#face-bottom`, `--face-gap` below the digits, and the actions centre in the room below it between `#face-bottom`'s `::before`/`::after` spacers (with no line, exactly where `align-self: center` put them).
  - **Phones (< 600px) centre the whole block instead,** in three parts (the user's hierarchy): 1. name and progress (small clock, chip, today); 2. the time with its indicator above and its line below, `--near` (16px) from the glyphs; 3. the actions. Parts are `--between` (40px) apart, items inside a part 16px (`body`-prefixed, to beat the short-screen gaps; `#dur-row` has no extra margin there). When part 1 and an indicator both show, `#face-top::after` is a fixed spacer between them. Rows `auto auto auto` with `align-content: center`. Measured on 360 and 412px frames, in every mode: the gaps are exact and the block's space above and below is equal within 1px. Laps and timer cards hang below the block (`position: absolute`), so they never move it.
  - Measure gaps from `#time`'s box (the glyphs), not `.t-move`'s, which reaches past them by the trim.
  - Put new elements in the top or bottom group, never between them.
  - Don't give the first or last element of a group an outer margin (that is why `#dur-row` has `margin-bottom`, not `#controls` a `margin-top`).
  - Hide empty elements with `display: none`, not `visibility`.
- **Digits:**
  - `#time` is the click target. Inside it, `.t-move` (the part that bounces) holds two identical layers:
    - `.t-wrap` in `--c-digits`;
    - `.t-over` (`aria-hidden`) in `--c-on-fill`, clipped by `clip-path: inset(var(--split) …)` to below the fill's edge.
  - `splitOverFill()` writes `--split`: px while the edge crosses the digits, and a ±100000px sentinel when the fill is wholly below or above. A later resize (font swap, size change) therefore can't leave a band.
  - `#subline` uses the same split with `background-clip: text`.
  - Size is `--t` per context × `--time-scale` (Settings → Digit size). Weight springs 300 → 600 when running.
  - Tests read `#time .t-wrap` (plain time text) or `#time`'s `aria-label`, because `#time` also holds the in-place editor (`.t-edit`).
  - Call `digits.reset()` when the time jumps for a non-tick reason (mode switch, new time), so it doesn't roll.
  - Each digit cell reaches `--roll-fade` (0.22em) beyond its glyph, through padding with an equal negative margin. The roll's mask fades only in that band, so the resting glyph is never faded and nothing pops when the mask comes off.
  - A roll travels one cell plus that band (`ROLL_FADE` in `digits.js`, which must match `--roll-fade`), and the old glyph sits as far away. The glyph that comes in starts, and the one that goes out ends, wholly out of sight. At 100% the incoming glyph's ink showed in the band at the start.
- **Colour on colour:** every foreground uses the `on-*` role of the surface under it.
  - Tonal buttons on the face (reset, skip, ±) get `.over-fill` once the fill's edge passes their centre (`controlsOverFill()`, called from `splitOverFill()`, with one timer waiting for the next crossing). Their container then takes `--c-on-fill`, because a tonal container is about the fill's own tone (1.0–1.6:1).
- **Breaks:**
  - Breaks switch the face to the break surface and accent.
  - Inside `#face-inner`, and in the bars (`body[data-phase]`), the primary roles are remapped to tertiary and secondary-container to break-tonal.
  - The page around the face (≥ 600px) and the bars use `--app-break-bar`.
  - `meta theme-color` follows the phase.
- **Calm controls:** while a mode runs (not Clock), the face's `.soft` controls fade after `CALM_MS` (5 s) without input (`#face.calm`, on `#face` so it works in PiP); the time, the fill and the navigation stay, and the stopwatch indicator unless Settings → Stopwatch → "Keep it when the controls fade" (`swIndicatorIdle`) is off. Mouse moves, presses, keys, the wheel and focus wake them; the first press on the faded face only wakes it (its click is swallowed), so a tap never hits a control it can't see. A keyboard user working in the controls keeps them. `syncCalm()` runs from `render()` (it never clears calm by itself, only when calm no longer applies). Setting `calmControls` (General → Screen and touch, default on). Full screen keeps its own fade on the same delay.
- **Export and import** (`backup.js`, Settings → Your data, a section of its own): Export downloads `material-timer-YYYY-MM-DD.json`, without device keys (`lastMode`, `stats`). Import validates the file (a bad one: "That file isn't a Material Timer export"), says what it holds, and the user picks **Merge** (sessions from both; an entry with the same kind and start second is skipped; a day only the file has comes over whole; goals, settings and timers from the file) or **Replace** (the device becomes a copy). Then the page reloads, and a snackbar offers Undo. Blocked while any timer runs or the alarm rings. Imported settings go through the same types and ranges; values that don't fit are dropped. Imported timers come back reset.
- **Power save:**
  - Power save paints `html`, `body`, `#app`, `#stage`, `#rail` and `#face` black, and hides the chrome with `visibility`.
  - It closes the settings sheet, the side sheet, the keypad, the dialogs and the snackbar, and sets `meta theme-color` to `#000` (`syncChromeColor()`).
  - Only the dim time remains.
- **Progress fill:**
  - `#progress-fill` is face-sized and moved with `transform: translateY()`. It has no `will-change`: a permanent layer clipped by the face's rounded corners renders jagged on Windows. At rest its position is snapped to device pixels, as is `--split`.
  - While running, one linear animation over the remaining time carries it to the end.
  - `syncFill()`, called from `render()`, sets its exact position on any state change.
  - Call `springFill()` before `render()` to ease a jump with a spring.
  - Don't animate `height`.
- **Wavy bar:** it is an `m3e-linear-progress-indicator variant="wavy"`. Its colours come from `--c-accent` / `--c-track` through the `--md-sys-color-*` roles on `.wave-bar`.
- Timers run on the PiP window's `setTimeout` while it is open, because the opener tab may be hidden and throttled. Countdown completion also has its own single `setTimeout`, outside the tick chain.
- **Dialogs:**
  - Build each one once with `makeDialog()` (`m3e-dialog`, header slot, fixed action buttons).
  - `show()` and `hide()` return promises.
  - Dialogs are centred modals on every screen size.
  - Except a dialog with a text field (`cls: 'field-dialog'`) on a phone: it opens 56px from the top, through a `<style data-mt>` in its shadow root, so the keyboard coming up doesn't move it.
  - `textField(label, max, hint)`: the field has `margin-top: 8px` (its floating label sits above it, and the dialog's content scrolls, which clipped the label). Without a hint, `hide-subscript="always"`: m3e's `auto` kept an empty 20px line under the field.
- **Back:** `closesOnBack(el, close)` gives each open sheet or dialog a history entry, so Back (Android's gesture, the browser button) closes it instead of leaving the app. Closing it any other way pops the entry. `makeDialog()` registers its dialogs; the keypad and Settings are registered too, and an open settings section is a level of its own (`pageLevel`), so Back goes to the section list first. Close Settings through `closeSide()` (or `leavePage()` before `.close()`), so the section's entry goes too.
- **Sheets:**
  - m3e's bottom sheet handles drag-to-dismiss.
  - The keypad uses `detents="fit"` (without detents it opens at about half height and scrolls).
  - While the Digit size slider is dragged by touch on a compact screen, Settings gets `.peek`: the page goes transparent and every branch that doesn't hold the slider fades to opacity 0 (`:has(.peek-keep)`), so only its card stays and the digits show behind it. (v3.2 hid the rest with `visibility`, which m3e parts inside could override.)
- **Settings structure:**
  - No tabs (six were more than M3's four, and tabs over sliders invite swiping the wrong thing). M3's list-detail pattern in a single pane: one native `<dialog>` (`settingsSide`), full screen on phones (`.full`) and a side sheet from 600px, holds the list of sections (`SETTINGS_PAGES`: General, Clock, Focus, Timer, Stopwatch, Insights, Your data; each a list item with an icon, what it holds and a chevron) and one page per section (`panels[id]`). `showSettingsPage(id)` changes page on M3's shared axis X (30px on the default spatial spring, the fade on default effects) and sets the title; the header's back arrow steps back (on phones, from the list it closes). `openSettings()` opens on the current mode's page (Insights' while Insights is open), with the list under it for Back. The version line sits under the list.
  - General is for what applies everywhere: appearance, night light, screen and touch, the app. Export and import have their own section, Your data (the user's request).
  - A mode's page holds only that mode's options.
  - The alarm and the progress style serve both countdowns. They appear on the Focus and the Timer page (`countdownGroups()`), bound to the same keys, marked "Also used by …".
  - Each page is made of `group(panel, title, note)` segmented lists. The item builders are:
    - `switchRow`: a boolean setting;
    - `choiceBlock`: 2–3 options, as a connected group on one line;
    - `optionList`: 4 or more options, as single-select list items;
    - `sliderBlock`: applies while dragging;
    - `row`: a trailing button.
  - All of them are re-synced by `syncSettingsUI()`.
- **Settings motion:**
  - Rows that depend on another setting appear and disappear with `reveal()`.
  - `reveal()` shows on default effects and hides on fast effects.
  - List heights are M3's: one line 56px (8px padding), two lines 72px and three 88px (12px padding; a row with a `.settings__note`). A `radiogroup` holds only radios: `optionList()` makes its own segmented list when the group already has items, and the controls after it go in the next list (`subList()`).
  - Settings that recolour the page (`PAGE_KEYS`: colour, theme, typeface, night light) apply inside `document.startViewTransition()` where supported.
  - Settings that change only the face (`FACE_KEYS`) **fade through** on `#face-inner` (`fadeThrough()` in `ui.js`: out 90 ms, change, in 210 ms from a 0.92 scale). Mode switches and Insights use the same helper. A page-wide view transition, taken while the settings sheet is open in the top layer, flashed a shape for a frame.
  - Hide a setting that does nothing in the current state (24-hour time with the analog face and no small clock; shortcuts on touch-only devices), in `syncSettingsUI()`.
  - An alarm preview stops the previous one (`sound.stopPreview()`) and stops when Settings closes.
- **Keypad:**
  - It has the same Name field as the editor on the face, the keys, and Cancel / **Done** (titled "New timer" or "Set timer"). Done never starts the timer.
  - On Done, `flyDigits()` flies clones of the typed digits from the keypad display to the face digits on the slow spatial spring. The colour and weight animate on the spring; the position is set each frame from the spring's progress toward the face glyph's **current** box (`.g`, not the cell, which reaches `--roll-fade` beyond the glyph), because the face's weight springs to bold as it starts and the digits widen under the clones.
  - The face's own digits wait under them (`#time.flying`), and the colon fades in.
  - Keys are neutral tonal buttons (surface-container-highest).
- **Time entry:** touch opens the keypad sheet; mouse, pen and keyboard edit in place (`openTimeEntry({ add })` decides by the last input type). **Changing the face's timer and making one are the same flow** (the user's request): a **Name** field (`#name-slot`, an outlined field in the chip's place), then the time fields, then **Cancel ✕** (the reset button) and **Done ✓** (the play button, which keeps its round shape). The side + fades but keeps its room (`.held`), so only one + is ever on screen. Enter is Done and Esc is Cancel, in the name and in the fields. **Done never starts the timer** (the user's choice, so both behave the same); presets still start at once.
  - The digits ↔ editor change is a fade through (`swapTime()`): `ghost()` snapshots of the old form (the fields together with their frame, and the chip or name field) fade out where they were, while the new form fades in after them. The size changes under the fade without its spring, and the face's groups glide (`flip()`). The edit frame's outline fades in with the fields, so it is never empty. The line under the time fades through with them, and the control icons cross-fade on the same clock. The fields are live at once. No fidget squeeze when the press opens the editor.
  - **Making a timer** (`+`, key `A`; `timeEdit.mode === 'add'`): the new timer **takes the face at once** (`engine.addTimer(…, { show: true })`, `timeEdit.draftId`). The timer that was there flies into its card (snapshots of its chip and digits shrink into the card's name and time on default spatial, while those fade in) and keeps running. The strip comes up if this made the list. The new timer's card is marked **New** in its dial, edged in primary, with no ×, and it mirrors the editor live. The fields start at the old timer's length, with the name `nextTimerName()` selected for typing over. Done keeps it on the face, paused, and a snackbar says the other is still on its card. Cancel (Esc, ✕, the New card, focus leaving) removes it (`discardDraft()`): the old timer grows back out of its card, and the strip fades if the list goes. A draft is never saved (`saveTimers()` leaves it out). A card timer that ends meanwhile cancels the draft quietly first.
  - On touch the keypad does the same on Done (`addTimerOf(secs, name, sources)`): the old timer flies into its card while the typed digits fly to the face.
  - Presets while editing fill the fields (and a named recent's name) instead of starting (`fillEditor()`).
  - The editor is the name, the fields, Cancel, Done and Presets (`inEditor()`). Focus leaving all of them cancels. When that happens because of a press, it closes only after the release (`pointerHeld`): closing shrinks the time and moves the chips, so closing on the press made a click on "Custom…" or a preset miss. A press on Cancel or Done calls `preventDefault()` on `pointerdown`, so the field keeps its highlight until the click acts.
  - Clicking the time or "Custom…" while editing keeps the editor open.
  - Edit mode is framed (`#time.editing` outline, 2px primary). The focused field's highlight is its `.t-field` wrapper's `::before`: the digits (trimmed by `--trim-*`) plus `--edit-pad` on every side, radius `--edit-r`. The frame is `--edit-gap` outside it, and its radius is `--edit-r + --edit-gap` (concentric).
  - The mouse wheel over a field turns it **one step per event**, whatever the delta (a notch is 100, 150 or 200px with display scale and system settings), ignoring a same-direction event within 35ms (some wheels send two per notch). Trackpad deltas add up to a step per 40px.
- **Notifications:**
  - Sent when a timer ends **only while you aren't looking** (`looking()`: the page in front and focused, or a visible PiP window). Settings → General → Notifications (`notify`) turns them off; permission is asked at the first Start, or when the switch is turned on. The note says when the browser blocks them.
  - Through the service worker they carry buttons: Stop and +1 min (Timer) on the alarm, Pause on an auto-started phase. `sw.js` posts `{ type: 'mt-notification', action }` to the page, which acts without coming to the front; a click on the notification focuses the app. Stopping the alarm in the app closes the notification (`clearNotification()`).
  - Limit: a suspended background tab (iOS, Android after a while) runs no code, so a notification can come late or not at all. The alarm still shows on return.
- **Insights:**
  - A fifth destination (rail and nav bar, key `5`) that covers the face in the same box (`#insights`, absolute in `#stage`). The face keeps running underneath, `visibility: hidden` and `inert`. Back, Esc or a mode closes it; the alarm and power save close it too. Over it only `1`–`5`, `?` and Esc work.
  - Data: `trackHistory()` reports what runs (Focus phases, not breaks; the timer; the stopwatch) on every render and every 20 s; `history.js` adds the time when that changes, checkpoints every minute, splits at midnight, and caps a countdown at its `endAt`. `flush()` on `pagehide` and when the tab is hidden. A Focus phase that completes counts a session; today's line on the face reads the same store (v3.1's `stats` setting is imported once).
  - Daily goals per filter (defaults all 60, Focus 45, Timer 15, Stopwatch 15 min; 0 = none), set in a dialog from the week card. The weekly goal is seven days of it.
  - Bars that hit the goal are primary; the others are secondary-container with a 2px secondary edge (the edge carries 3:1). The goal line and its label sit in a right-hand gutter. Bars grow on the default spatial spring.
  - Deleting an entry: with a mouse, a delete button takes the duration's place on hover or focus; on touch the row swipes sideways off the list over an error-container underlay (`swipeToDelete`, through `dragDismiss()`; 35% of the width or a fling), and the button stays for screen readers only. `hist.remove(ids)` takes the entry's time off its days (`parts`, each day's share, kept per entry since v3.3; older entries are split by their span in `partsOf()`), its intention and the Focus sessions it completed (`n`), and returns the entries for `hist.restore()` (Undo in the snackbar). A run still open that adds to the deleted entry starts over from now.
  - Renaming an entry: the row is one button (a transparent `.ins-log__hit` over it, with M3's state layer) that opens "Rename session" (`textField`, Save / Cancel; empty means no name); with a mouse, rename and delete buttons take the duration's place on hover or focus. `hist.rename(id, label)` moves a Focus entry's time to the new intention in each day (its name is its intention) and returns the old name for Undo. If the open run still adds to it, an alias keeps it adding there under the new name.
  - Settings → Insights: "Ignore sessions shorter than" (`minEntrySecs`, Off/5/10/30/60 s, default 10; `hist.setMinSecs()`): a run that would start a new entry and is shorter is dropped, time and all (a short run that merges into the entry before it still counts). "Remove short entries" applies it to what is recorded (Undo). Clear history (goals stay) lives there too.
  - Five nav items fit a 360px bar only with `--m3e-nav-bar-vertical-item-width: 0px` (m3e's minimum is 112px).
- **Several timers:**
  - Add timer (the `+` in the right-hand control slot, key `A`) makes a timer that takes the face, while the old one goes to its card (see Time entry). Up to `engine.MAX_TIMERS` (6).
  - The cards sit in `#timer-strip`, hanging under the controls (`position: absolute`), so adding one moves nothing. On wider screens the group reserves the strip's room (`#face.cards-on`, `--cards-room`) while it shows, since the controls sit low in the bottom half. **On phones the strip sits at the bottom of the face, in thumb reach:** cards 16px from the side edges and 16px above the nav bar (`bottom: --bottom-room + 12px`, plus the strip's 4px padding; `#face-bottom` is static in Timer there, so it is placed in `#face-inner`), and `#face-inner` pads its bottom by the strip plus 16px, so the block sits midway between the top bar and the cards (measured equal at 360 and 412px). The strip scrolls like an M3 carousel: 152px cards, growing with a long name up to 216px, where it wraps between words (never truncated; all cards take the tallest one's height). Two fit on a 360px phone and the third peeks. The face's room for the strip comes from its measured height (`--strip-h`). on phones it runs edge to edge from the leading edge, so a new card never re-centres the others; a fade on each side with more (`.more-start`/`.more-end`, animated `@property` lengths in the mask) and, with a mouse, a chevron there. `revealCard()` scrolls the face timer's card (and a new one) into view inside the strip only. The card's × is a compact 24px control with a 48px target, so the name has room.
  - Timer mode is one timer until then. With two or more, `#timer-cards`, a row of cards under the controls, shows every timer: name, time left, a progress ring with play/pause, and ×. Tapping a card puts that timer on the face; × or a swipe up (`dragDismiss`, axis `up`: past 60% of its height or a fling it flies off) removes it (with Undo). An ended card's play button reads Restart.
  - Engine: the timer on the face stays in the old fields (`customName`, `customDur`, `remaining`, `endAt`, `running`), so the rest of the app is unchanged; `state.timers` holds every timer, and the face's entry (`activeId`) is refreshed only when another takes the face (`activateTimer()`). `state.timers` is empty while there is one timer.
  - Each card timer that runs has one `setTimeout` to its end (`scheduleBackground()`, from `render()`). When it fires, that timer takes the face and `complete()` rings for it, so the alarm and the notification name it. While an alarm is open the others wait, and ring in turn once it is stopped.
  - Leaving or entering Timer mode stops and resets every timer (the switch dialog asks first, as before); the list stays.
  - `mtTimers` in localStorage keeps the list (also a single timer). On load in Timer mode, running timers carry on; one that ended while the app was closed comes back reset, with a snackbar. A `?t=` link sets the timer on the face and starts nothing.
  - A preset without a name keeps the current timer's name when there are several.
  - History counts timers running side by side once (time with a timer running).
  - Hidden in PiP, with the `+` (which keeps its room).
- **Stopwatch laps:**
  - `engine.lap()` stores the elapsed ms at each lap in `state.laps`, cleared by reset and mode switches. Lap (flag) takes the skip button's place in Stopwatch, enabled while running; `L` is its shortcut.
  - `#laps` is a segmented list, newest first (lap, split, total, hundredths). The fastest and slowest are marked once there are three laps.
  - It hangs under the controls with `position: absolute`, so nothing moves when a lap is added. In Stopwatch the bottom group reserves `--laps-room` (three rows; two under 820px tall; none under 560px), and `layoutLaps()` sets the list's height to the room down to the face's edge, where it scrolls. Hidden in PiP.
- **Quick timers:** one tonal **Presets** button (`.presets-btn`, in `#presets`) opens an `m3e-menu` (`#presets-menu`): the six presets, a divider, the last three timers (history icon), a divider, Custom…. Each item starts its timer (`quickStart`). A row of chips wrapped to two or more lines and crowded the face. Call `presetsMenu.hide()` from an item: m3e leaves the menu open after a plain item.
- **Mode chip:** centred on its own. The link button hangs beside it (`position: absolute`), and with a mouse it shows only on hover or keyboard focus; touch screens always show it.
- **Controls:**
  - Timer has no "Tap the time" line: a faint pencil after the digits (`.t-layer::after`, a mask of the `edit` symbol in `--pencil-icon`, round or sharp) shows while the time can be changed (`#time.clickable`). Each colour layer draws it, so it takes the on-fill colour over the fill; its negative end margin cancels its size, so the digits stay centred. While editing, the subline still spells out Enter / ▶ / Esc.
  - The play button never moves when pressed. In Timer the presets **fade but keep their room** while running (`.held`: `visibility: hidden`, `inert`), because the group under the time is centred and hiding them shifted the controls up.
  - It is an M3 toggle: round while idle or paused, square while running.
  - A press never changes its target mid-press. m3e keeps `:state(--pressed)` for at least 225ms (`minPressedDuration`), so a quick click's own render ran while the button was still pressed, and moving the press target then turned the shape back (square → round → square). `morphTarget()` waits for the press to end (`afterPress()`). Its icon fades through (`setIcon()`).
  - Its square ↔ round morph: the round radius is set to exactly half its height (`--m3e-icon-button-*shape-round`, from a `ResizeObserver`), and a `<style data-mt>` added to its shadow root springs `border-radius` on every change. m3e animates the radius only while pressed, and toward 9999px, which looked like a snap. Re-check after an m3e upgrade.
- **Touch gestures:**
  - A horizontal swipe on `#face` changes mode (`swipeModes()`, through `trySwitchMode`, so it confirms when dirty).
  - It ignores swipes that start on `SWIPE_SKIP` (hands, presets, inputs, m3e buttons and chips), and swallows the click a swipe ends with.
  - `#face` is `touch-action: pan-y`.
  - The face follows the finger at half its travel, measured from where the swipe was recognised (not from the touch, which jumped by the 10px slop), with a short rubber band at the first and last mode. A swipe that switches carries on in its direction (`slideToMode()`): the old mode keeps the speed it had under the finger, **linearly** (easing out of it stalled before the switch), as it slides out and fades, `executeModeSwitch(mode, { instant: true })` swaps it, and the new one slides in from the other side on the default spatial spring (M3 shared axis X). If the timer is set or running, the face springs back and the switch asks first, then fades as a tap does.
- **Snackbars:** always through `snack()`. While the timer cards show, a snackbar sits 16px above them (`--snack-lift`, measured by `measureStrip()`), not on them. Where there is a mouse they carry m3e's close × (`dismissible`, labelled Dismiss). On touch, a sideways swipe follows the finger and fades (a document `pointerdown` listener for any `m3e-snackbar`, through `dragDismiss()`, with its transition off while held); past a third of its width or a fling it slides off and closes, otherwise it springs back. m3e removes a closed snackbar on `transitionend`, so the transition is restored before closing, with a fallback removal.
- **Hover:** under `@media (hover: none)` the m3e hover state layer is 0%, so a tapped key doesn't keep its hover tint. The app's own `:hover` rules go inside `@media (hover: hover)`: on touch a tap left the hover state on (it hid an Insights entry's duration).
- **Focus:** keyboard focus draws `--focus-ring` (3px secondary). Secondary is in `PAIRS` against every surface the ring sits on.
- **Haptics:**
  - Call `haptic('tick' | 'tap' | 'confirm' | 'heavy')` from `haptics.js`, never `navigator.vibrate` (except `alarmBuzz()` for the alarm).
  - It throttles to one per 35 ms and respects Settings → Vibration.
  - PiP is hidden on touch-only devices (`pipAllowed()`).
- **Analog face:**
  - The dial is `materialShapePath('cookie12Sided')`, with optional numerals; the hands turn by the shortest way.
  - Three layers in `.analog-wrap` (`analog.element`): the SVG dial (dial, marks, numerals), a **canvas with the hands and the hub**, and an SVG of invisible wide `.a-grab` lines on top to drag the hands (pointer capture); on release a hand springs back to the time.
  - **The hands are drawn on the canvas, at device pixels (cap 3).** As SVG (stroked lines, then filled paths, turned by the `transform` attribute) they went through Chrome's tiled raster, which on Windows showed stepped edges while a hand moved (a drag, the spring back) and sharpened only a moment after it stopped. Never move them back into the SVG or turn them with CSS transforms.
  - Their colours stay in CSS: hidden `.a-hour` / `.a-min` / `.a-sec` / `.a-hub` shapes in the SVG carry the fills (night, break and power-save rules included), and `draw()` reads them with `getComputedStyle`. `set()` redraws every call, so a colour change shows within a second.
  - The minute hand steps once a minute (the hour hand with it); only the second hand moves every second. Springing the long hands a fraction of a degree each second made their edges crawl.
- **Settings keys:**
  - v3.1 renamed the last v1.x keys: `showPendulum` → `swIndicatorOn`, `showPendulumIdle` → `swIndicatorIdle`, `psEnabled` → `powerSave`, `psMinutes` → `powerSaveMinutes`.
  - `RENAMED` in `settings.js` moves a stored value once and deletes the old key.
  - Pre-redesign seeds and `'breath'` are no longer mapped: an unknown seed falls back to the first preset, and an unknown indicator to the pendulum.
- **Adding an icon:** add its name to the list in `src/icons.js`, in both the rounded and the sharp imports, and to the two maps.
- **Fonts:** `public/fonts/allo-{round,sharp}-{latin,cyrillic}.woff2` are generated by `scripts/subset-font.py` and committed. `ROND` is pinned to 100 or 0; `wght` and `opsz` stay variable.

## Checking changes

There is no test runner in the repo.
- **Local sessions:** `npm run dev`, then drive `http://localhost:8080` with Claude in Chrome.
  - The tool can't capture the real Document PiP window. To see PiP, stub `documentPictureInPicture.requestWindow` to return a 480×270 same-origin `<iframe>`'s `contentWindow`, and screenshot it. Removing the iframe fires `pagehide` and brings the face home.
  - For a 360px phone, load the app in a 360×780 iframe: Chrome windows don't go below about 500px.
  - The zoom action doesn't magnify. Save a screenshot to disk and upscale crops with Pillow (nearest neighbour) to judge anti-aliasing.
- **Cloud sessions:** serve `dist/` and drive it with Playwright (Chromium is preinstalled).

- Use `page.clock` for timer accuracy, and real time for CSS and m3e animations, which `page.clock` doesn't drive.
- To test PiP in headless Chromium, stub `documentPictureInPicture.requestWindow` with `window.open` (and set `documentPictureInPicture.window`).
- `window.__mt` exposes state, settings, the PiP controller, `indicator()` and `digits()`, read-only, for checks.

Checks worth repeating after layout work, on a 412×839 phone:
- the time's glyph centre is within 1px of the middle between the top bar and the nav bar;
- each group is about as far from the glyphs as from the bar or face edge beyond it (measure from the glyphs: `.t-move`'s box reaches past them by the trim).
