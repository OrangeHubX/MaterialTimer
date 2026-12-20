# Material 3 Expressive: working notes for this project

These notes are for whoever works on Material Timer next, whether a person or an agent. They record what M3 Expressive asks for, the values behind it, and how the app maps them onto `@m3e/web`.

The guidance below was read from **m3.material.io** on 2026-12-16 (a desktop Chrome session; the site renders client-side, so a plain HTTP fetch returns an empty shell — read it in a real browser). Token values come from the androidx Compose token files and the MDC-Android docs. Each section names its source. **When a source and this file disagree, the source wins: fix this file.**

## What "Expressive" adds to M3

M3 Expressive is not a new version ("not M4"). It is M3 plus (m3.material.io/blog/building-with-m3-expressive):

- **Motion physics:** springs replace easing-and-duration.
- **Emphasized type:** 15 emphasized styles beside the 15 baseline ones.
- **Expanded shape library:** 35 shapes, and shape morphing.
- **Vibrant colour schemes.**
- **14 new or updated components:**
  - new: button groups, FAB menu, loading indicator, split button and toolbars;
  - updated: app bars, common buttons, extended FAB, FABs, icon buttons, navigation bar, navigation rail, progress indicators and sliders.

Google's seven **expressive tactics**, in brief:
1. Vary shapes, mixing round and square for tension.
2. Use rich colour contrast between primary, secondary and tertiary to rank actions.
3. Guide attention with emphasized type.
4. Contain content in groups, and give the key content the most space and the brightest surface.
5. Add fluid motion: springs and shape morphs.
6. Adapt components to the context.
7. Combine these for **one or two hero moments** at most.

In this app the hero moments are the digits (rolling, weight spring, fill split) and the keypad → face flight.

Two things are this app's own, not M3:
- The **grain/sparkle ripple** (Stopwatch → Ripple) borrows Android 12's `RippleShader` look (AOSP; Flutter `ink_sparkle.frag`). It is not an M3 Expressive feature.
- **No dial-counter component** exists in M3E. The rolling digits (`src/digits.js`) are our design on the fast spatial spring.

## Motion (m3.material.io/styles/motion/overview)

- There are two schemes: **expressive** (it overshoots; use it for most products and hero moments) and **standard** (minimal bounce, for utilitarian products). The app uses expressive.
- Springs come in two **types**:
  - *spatial*: position, size, rotation and corner radius. They overshoot.
  - *effects*: colour and opacity. They never overshoot.
- Springs come in three **speeds**:
  - *fast*: small components such as switches and buttons, and a switch handle's colour;
  - *default*: things that cover part of the screen, such as a bottom sheet or an expanding rail; **most motion should use default**;
  - *slow*: full-screen transitions and a full-screen content refresh.
- All component motion in M3 is driven by two tokens: expressive fast spatial and expressive fast effects.

Spring values (Compose `ExpressiveMotionTokens.kt`, `StandardMotionTokens.kt`):

| Token | Expressive (damping / stiffness) | Standard |
|---|---|---|
| FastSpatial | 0.6 / 800 | 0.9 / 1400 |
| DefaultSpatial | 0.8 / 380 | 0.9 / 700 |
| SlowSpatial | 0.8 / 200 | 0.9 / 300 |
| FastEffects | 1.0 / 3800 | 1.0 / 3800 |
| DefaultEffects | 1.0 / 1600 | 1.0 / 1600 |
| SlowEffects | 1.0 / 800 | 1.0 / 800 |

**Google's own web conversion** (m3.material.io/styles/motion/overview/specs). Use these curves "for animations without interruptions or gestures":

| Spring | cubic-bezier | Duration |
|---|---|---|
| Expressive fast spatial | 0.42, 1.67, 0.21, 0.90 | 350ms |
| Expressive default spatial | 0.38, 1.21, 0.22, 1.00 | 500ms |
| Expressive slow spatial | 0.39, 1.29, 0.35, 0.98 | 650ms |
| Expressive fast effects | 0.31, 0.94, 0.34, 1.00 | 150ms |
| Expressive default effects | 0.34, 0.80, 0.34, 1.00 | 200ms |
| Expressive slow effects | 0.34, 0.88, 0.34, 1.00 | 300ms |

**In this app:**
- `src/styles/app.css` holds the six springs as CSS `linear()` curves, sampled from the damping and stiffness. They are closer to the real spring than the cubic-béziers, and they are what the app uses:
  - `--spring-fast-spatial` is 425 ms, overshoot ≈1.094;
  - `--spring-default-spatial` is 450 ms, overshoot ≈1.015;
  - the others are `--spring-slow-spatial`, `--spring-fast-effects`, `--spring-default-effects` and `--spring-slow-effects`.
- `SPRING` in `src/ui.js` reads those same custom properties at load (`{ duration, easing, pts }`, `pts` parsed from the `linear()`), so app.css is the only source. `analog.js` springs its hands from `SPRING.*.pts`; `springPeak()` gives a spring's overshoot time (the fidget's rebound haptic).
- The curves are also written to `--md-sys-motion-spring-*`, which `@m3e/web` reads. Without those tokens m3e falls back to cubic-béziers.
- Uses:
  - digits roll on fast spatial;
  - a fill jump uses slow spatial;
  - the keypad → face flight uses slow spatial;
  - break ↔ focus and theme colour changes use slow effects;
  - settings reveals (`reveal()`) show on default effects and hide on fast effects (a height: effects, no overshoot). They animate the height **and** the padding, min-height, margins and borders from 0, so a row makes room in place (rows have M3 padding and a 56/72px min-height: animating the height alone popped them in at that size). A hide holds its last frame until `hidden` lands;
  - shape morphs (the play button's square ↔ round, a connected group's corners) run `border-radius` on fast spatial and the colour on fast effects (`springRadius()`), and **head straight for the new shape** (`morphTarget()`, below);
  - calm controls fade out on slow effects; the time editor's frame fades in on default effects;
  - FLIP (`flip(els, change)` in `ui.js`): elements a layout change moves glide from their old place on default spatial (the face's groups when the time changes size in the editor);
  - the fidget squeeze and release use fast spatial;
  - settings page changes slide on default spatial and fade on default effects;
  - whole-page recolours (view transitions) use slow effects.
- **Fade through** (M3 top-level transition) is one helper, `fadeThrough(el, change)` in `ui.js`: out in 90 ms on fast effects, change, then in over 210 ms on default effects with the incoming content scaling from 0.92. Mode switches, Insights and the face settings use it. `fadeIn(el)` is the second half alone.
  - The time editor needs its fields live at once (typing straight after the click must land), so it can't wait out the 90 ms. `swapTime()` in `main.js` does the change at once and fades a copy of the old form out where it was, while the new form fades in after it with a 90 ms delay: the same fade through, with no input lag. The time's size changes under the fade without its spring (`.no-size-anim`): springing from `MM:SS` to `HH:MM:SS` width overshot and made the click feel violent.
- Exits (the side sheet closing) use the M3 emphasized-accelerate curve, `--motion-exit` (`200ms cubic-bezier(0.3, 0, 0.8, 0.15)`): a spring's overshoot reads wrong on something leaving.
- Swipe-to-dismiss (`dragDismiss()` in `ui.js`: snackbars, Insights entries, timer cards) flies out **linearly** at the finger's speed (90–200 ms), so it keeps the speed it had; a cancelled swipe springs back on fast spatial.
- Loops are not transitions and keep their own timing: the running dot's `pulse-dot`, the pendulum, the timer card's ring (linear, one step a second).
- **No hard-coded durations** (`0.3s`, `ease-out`) in new code. Use a token. The loops above are the only exceptions.
- `prefers-reduced-motion` cuts every animation to 1 ms, and `reducedMotion()` skips scripted motion.

## Shape (m3.material.io/styles/shape)

The corner scale: none 0, extra-small 4, small 8, medium 12, large 16, large-increased 20, extra-large 28, extra-large-increased 32, extra-extra-large 48, full.

- **Optical roundness:** a nested shape's radius is the outer radius minus the padding (48 − 14 = 34). Don't reuse the outer radius inside.
- **Asymmetric "inner corners"** are for closely grouped items (menus, split buttons, connected groups, segmented lists).
- Shape morphing has **no web API** ("Web is not currently available"). m3e animates `border-radius` instead, for button press and selection.
- Use the 35-shape library for visual elements, sparingly. Don't put unconventional shapes on text-heavy containers.

In this app:
- app.css maps the scale to `--shape-xs/sm/md/lg/lg-inc/xl/xl-inc/xxl/full` (from m3e's `--md-sys-shape-corner-value-*`). **No literal radius:** use a token, or `calc()` one from its parts when it is concentric (the timer card is the ring's half plus its padding; the Insights log's rows are the card's radius minus its padding);
- the face is 32 (XL-increased);
- dialogs and the bottom sheet are 28; the side sheet is large (16), as MDC's `shapeAppearanceCornerLarge`;
- the selected colour swatch morphs from round to a 32% squircle;
- the dial is `cookie12Sided`.

## Typography (m3.material.io/styles/typography)

- Five roles (display, headline, title, body, label), each in three sizes.
- There are 15 **baseline** and 15 **emphasized** styles. Emphasized styles are heavier, for **selection, actions, headlines and editorial moments**:
  - selected list or menu items, primary buttons, badges, the extended FAB;
  - text that already uses weight.
  - Components don't use emphasized styles by default: swap the token (`md.sys.typescale.emphasized.*`).
- **Tabular figures wherever values change often, such as clocks.** The digits use `font-variant-numeric: tabular-nums`.
- Line height is about 1.2× for title, headline and display, and about 1.5× for body and label.
- Text contrast: 4.5:1 for small text, 3:1 for large (≥ 18pt, or ≥ 14pt bold). Default text colour is on-surface; on-surface-variant is the alternative.
- Sizes on the web are in rem (sp ÷ 16). The baseline scale is:

| Role | Size / line height |
|---|---|
| display-large / medium / small | 57/64 · 45/52 · 36/44 |
| headline-large / medium / small | 32/40 · 28/36 · 24/32 |
| title-large / medium / small | 22/28 · 16/24 (500) · 14/20 (500) |
| body-large / medium / small | 16/24 · 14/20 · 12/16 |
| label-large / medium / small | 14/20 · 12/16 · 11/16 (all 500) |

In this app:
- every fixed text size maps to a role, through `--type-<role>` (a `font` shorthand in **rem**, m3e's default values) and `--track-<role>`, so app text scales with the browser's font size as m3e's does. Emphasized weights are `--weight-emphasized-body` (500) and `--weight-emphasized-label` (700). `font` resets `font-variant-numeric`: put `tabular-nums` after it;
- sheet titles are title-large;
- settings group titles are title-small in primary;
- list headlines are body-large, and notes body-medium;
- the keypad display is display-medium;
- selected list items get weight 500 (emphasized).
- The digits are outside the scale on purpose, sized to the window.

## Colour (m3.material.io/styles/color, foundations/designing/color-contrast)

- Roles are standard M3, emitted as `--md-sys-color-*` by `scripts/schemes.mjs` (2025 spec, tonal-spot variant).
- **Every foreground sits on the `on-*` role of its surface.**
- Contrast:
  - text needs 4.5:1, or 3:1 when large;
  - non-text needs 3:1;
  - **clustered elements**, such as a group of buttons, need 3:1 between each container and the background;
  - disabled states are exempt.
- A navigation bar or rail without its container fill must keep all items at 3:1.
- The build fails on low contrast (`PAIRS`, `NIGHT_PAIRS`). Add the pair when you draw a colour on a new background.
- Tonal buttons have **no 3:1 container contrast against the progress fill**: 1.0–1.6:1, and 1.00 in Sage and Sea light, where the button vanishes. So over the fill they take the fill's on-colour (`.over-fill`, `controlsOverFill()`), the way the digits do.
- The break roles come from each scheme's tertiary palette (see `CLAUDE.md`).

## Components, with their spec values

Tokens come from the Compose files (`tokens/*.kt`) unless noted. Guidance comes from m3.material.io `components/<name>/guidelines`.

- **Buttons:**
  - five styles in emphasis order: elevated, filled, tonal, outlined, text;
  - **filled** is for the one most important, final action on a page;
  - **tonal** is for lower-priority actions that need more emphasis than an outline;
  - **elevated** separates a button from a visually prominent background;
  - labels are sentence case, 1–3 words, **never truncated or wrapped**;
  - the icon is leading, and never two icons;
  - toggle buttons go from round to square when selected, with an outlined icon unselected and a filled one selected;
  - small buttons: height 40, side padding 16, icon 20;
  - square shape: medium (12); pressed: small (8).
- **Button groups:**
  - *Standard* groups: pressing a button changes its width and shape and nudges its neighbours.
  - *Connected* groups replace segmented buttons. They are only for **selectable (toggle) options**, should **span the width of their container** (with a maximum width on large windows), and **don't wrap to a second line**. Only the pressed button's shape changes. Don't mix colour styles inside one group.
  - Tokens: 2 dp between buttons, 8 dp inner corners, full outer corners, 50% inner corner when selected.
  - In the app, `choiceGroup()` is used for **2–3 options**. Buttons are `flex: 1 1 auto` with 12px side padding, so "System / Light / Dark" fits a 360px phone untruncated. Four or more options use a single-select **list** instead (`optionList()`).
- **Lists:**
  - Use switches to toggle settings, radio-style single select for one of many, and checkboxes for many.
  - The Expressive **segmented list**: contained items with **gaps** instead of dividers.
  - m3e `m3e-list variant="segmented"` uses a 2px gap, large (16) outer corners, extra-small (4) inner corners, items on surface, and 12px item spacing.
  - In the app, `.settings__group` copies that in CSS, with items on surface-bright over the surface-container-low sheet.
  - Keep supporting text to 1–3 lines.
  - **Heights:** one line 56 (8px vertical padding), two lines 72 and three lines 88 (12px padding). Settings rows and options with a note, and the Insights log rows, take 72 and grow to 88 when the text wraps.
  - A `radiogroup` holds only radios: `optionList()` makes its own segmented list, and the controls that follow (volume, fade, the indicator style) go in the next list, 8px below.
- **Tabs:**
  - for related content within one page;
  - **don't pair a navigation bar with another bar that also navigates**.
  - The app has no tabs: Settings is list-detail (see Settings, below).
- **Dialogs:**
  - for critical decisions only; low-priority messages go in a snackbar;
  - headline: a short statement or question, never "Are you sure?";
  - **at most two actions**: one confirming, one dismissing. The confirming action is at the trailing edge, and the dismissive one is never disabled. A single action must be an acknowledgement;
  - actions are **text buttons**;
  - full-screen dialogs are for compact windows only;
  - tokens: container surface-container-high, shape 28, headline headline-small.
  - In the app, `makeDialog()` builds centred modals with text actions. `confirm: true` gives the committing action the firm haptic.
- **Side sheets:**
  - **placed on the right edge** (the trailing edge; the left in right-to-left), away from the navigation rail;
  - **in this app, Settings opens on the leading (left) edge instead**, next to its button on the rail. That was the user's decision (December 2026): the sheet comes from where it was asked for. Its trailing corners are large (16); it slides in from the left and leaves that way on `--motion-exit`;
  - may be inset 16 dp;
  - max width 400;
  - modal: surface-container-low with a scrim;
  - padding: 24 start and end, 16 start with an icon;
  - a close button is highly recommended;
  - they scroll vertically only.
  - In the app, `.side-sheet` (a native `<dialog>`) slides in from the right, with corners large (16) on its leading side and the scrim at 32%.
- **Bottom sheet:**
  - container surface-container-low, top corners 28;
  - drag handle 32×4.
  - The keypad uses `detents="fit"`. Settings is no longer a sheet (see Settings, below).
- **Navigation rail:**
  - on the leading edge, with 3–7 items, never hidden while collapsed;
  - one-word labels, never truncated or shrunk;
  - the selected icon is filled, with an active indicator;
  - menu or FAB at the top, items at the top or centre;
  - medium windows and wider only;
  - **never shown together with a navigation bar**.
- **Navigation bar:**
  - 3–5 destinations, labels always shown (1–2 words);
  - compact and medium windows only, never desktop;
  - active and inactive icons need 3:1 against the container;
  - snackbars sit above it;
  - tokens: active indicator 40 high, 16 leading and trailing.
  - In the app every item shows its label (until v3.3 only the selected one did); five fit a 360px bar untruncated.
- **Sliders:**
  - **changes take effect immediately, while dragging**;
  - the value indicator shows while the handle is pressed;
  - five sizes (XS 16 … XL 96 track); the handle changes shape when pressed;
  - keyboard: arrows step;
  - tokens: active track primary, inactive secondary-container, value indicator inverse-surface.
  - Keep 24px beside each end of the track so the 48px value label stays inside its container.
- **Toolbars** (new):
  - docked (full width, square corners, global actions) or floating (contextual, fully rounded, elevated unless the background is distinct);
  - **no square icon buttons in a floating toolbar**;
  - emphasise one action only;
  - targets at least 48×48.
- **Loading indicator:**
  - container 48, active indicator 38;
  - the contained variant uses primary-container and on-primary-container.
  - The alarm scales it to 120 / 95.
- **Wavy linear progress:** for **determinate progress only**. Don't use a progress indicator as decoration. That's why the Stopwatch's Wave is a plain canvas wave.
- **State layers:**
  - hover 8%, focus and press 10% (m3e: `--md-sys-state-*`);
  - under `@media (hover: none)` the hover layer is 0, and the app's own hover rules sit inside `@media (hover: hover)`, so a tap leaves no hover state behind.
- **Focus indicator:** `--focus-ring`, 3px secondary, outside the element. The build checks secondary at 3:1 on every surface it is drawn over.
- **Play/pause (toggle):** round while idle or paused, square while running, as M3 toggle buttons go round → square when selected.

## Settings: list-detail, not tabs (read on m3.material.io, December 2026)

- **Tabs** (components/tabs/guidelines): tabs *may* sit in cards and sheets ("nested into components like cards and sheets"), so a sheet with tabs isn't wrong in itself. But: avoid more than four tabs ("at five or more tabs, the container becomes cramped"), and avoid swipeable items in a tabbed content area ("the user may mistakenly swipe the wrong component"). Settings had six tabs over pages of sliders, so both applied.
- **Full-screen dialogs** (components/dialogs/guidelines) are for "a series of tasks to complete" that are then saved (an app bar with close and a confirm action). Settings apply at once, so the app uses the page pattern, not a full-screen dialog with Save.
- **List-detail** (foundations/layout/canonical-layouts/list-detail): a list of items, each opening its detail; on compact windows "only one view is visible at a time, either list or detail". This is the app's Settings: a list of sections, each opening its page, with Back to the list. Phones show it full screen with a small top app bar (back, title-large title); from 600px it stays in the side sheet, single pane.
- Page changes use the shared axis X transition (the incoming page slides in about 30px from the side it comes from and fades in).

## Navigation and back

- Selecting a destination uses the top-level transition, **fade through** (`fadeThrough()`: out 90 ms, in 210 ms from a 0.92 scale). Insights, a destination that covers the face, fades in the same way, and the face fades back.
- A navigation bar holds three to five destinations; this app has five (four modes and Insights).
- **Back closes the top overlay.** M3 predictive back applies to sheets, dialogs and the modal rail.
  - In the app, `closesOnBack()` gives each open sheet or dialog a history entry. Back (Android's gesture, the browser button) closes it instead of leaving the app, and closing it any other way removes the entry again.

## Haptics (developer.android.com/develop/ui/views/haptics/haptics-principles)

M3 has no haptics page. Android's principles apply:
- **Less is more.**
- Prefer **clear** haptics (crisp clicks) over **buzzy** ones. Given a choice between buzzy and nothing for touch feedback, choose nothing.
- **Strength matches importance and frequency:** very frequent events (drag steps, scrolling) are very subtle; important ones (submitting, a reset) are stronger.
- **Be consistent:** the same kind of interaction always gets the same effect.
- Sync haptics with the visual motion and the sound.
- Avoid long one-shot vibrations for feedback.

In this app (`src/haptics.js`):
- **tick**: drag steps, slider steps, keypad digits, steppers, thresholds;
- **tap**: buttons, chips, switches, list choices, dismissive dialog actions, a swipe that dismisses;
- **confirm**: start and pause, a mode switched, a time set, a committing dialog action, Enter to save;
- **heavy**: reset and skip.
- The alarm's buzz is the only long pattern, and it is a notification, not feedback.

## Accessibility checklist for any change

- Text contrast 4.5:1 (3:1 when large), non-text and clustered containers 3:1. Add the pair to `PAIRS`.
- Targets at least 48×48 (the link button's target must not cover the chip).
- Labels are never truncated. Make the control flexible, or choose another control.
- Keyboard: every control is reachable, arrows move within radio groups, and Esc closes.
- Respect reduced motion.

## @m3e/web in this app

- Version: `@m3e/web` 2.14.1, pinned. It is Lit web components by matraic (MIT). Import only the modules in use (`src/m3e.js`). `tabs` is no longer imported (Settings has no tabs).
- **The ShadyCSS shim.** `src/shady.js` sets `window.ShadyCSS = { nativeShadow: false }` before Lit loads, and it must stay the first import in `main.js`.
  - Lit then writes each component's styles into a `<style>` in its shadow root, instead of document-bound `adoptedStyleSheets`, which are lost when `#face` moves into the Document PiP window.
  - It relies on a Lit internal (`supportsAdoptingStyleSheets`). Re-check after any Lit or m3e upgrade: open PiP and confirm the controls are styled.
- Tokens: m3e reads `--md-sys-color-*`, `--md-sys-shape-corner-*`, `--md-sys-motion-spring-*`, `--md-sys-typescale-*` and `--md-sys-state-*`. Per-component variables are `--m3e-<component>-*`.
  - `node_modules/@m3e/web/dist/src/<component>/*.d.ts` lists them with `@cssprop`.
  - `dist/custom-elements.json` has every tag's attributes and slots.
- Slotted SVG icons get `1em` from m3e's `::slotted(svg)`. Don't size `.app-icon` from page CSS.
- **Nav bar items have a 112px minimum** (`--m3e-nav-bar-vertical-item-width`). Five of them overflow a 360px screen, and the bar scrolls sideways; set it to `0px` so they share the width (each item is `flex: 1`).
- **Filter chips** (`m3e-filter-chip-set`, `m3e-filter-chip`) are multi-select at heart. For a required single choice (the Insights filter), cancel `beforeinput` on the selected chip and deselect the others on `change`, as `choiceGroup()` does for buttons.
- **Recolouring an icon button on a coloured container:** a standard icon button draws its icon in `on-surface-variant`. On a primary or secondary container, set `--md-sys-color-on-surface-variant` to that container's `on-*` role on the parent (the Insights week card, the face timer's card). The wavy progress indicator likewise takes `--md-sys-color-primary` and `--md-sys-color-secondary-container` (its track).
- **Shape morphs go through the pressed shape.** A button's `:state(--pressed)` applies `shape-pressed-morph` (a smaller radius) until the press ends, and the radius transitions only once a button has been pressed (`--resting`). So a click that changes the shape went old → pressed → new (the play button: 28 → 15 → 68px), and a shape set by script snapped.
  - `springRadius(el)` adds a `<style data-mt-radius>` to the shadow root that always transitions `border-radius` (and the background) on the springs.
  - `morphTarget(el, radius)` sets the button's `--m3e-[icon-]button-[size-]shape-pressed-morph` to the shape the click will give it, so the press starts the morph and the release completes it, with no detour. The play button calls it from `syncPlayShape()`.
  - **The pressed state outlasts a quick click.** m3e's `PressedController` keeps `--pressed` for at least `minPressedDuration` (225ms for buttons and icon buttons). A click lands at mouseup (about 80ms), so the click's render runs while the button is still pressed. Changing the press target then sends the shape back toward the old one until the 225ms are up. `morphTarget()` therefore waits until the button is no longer pressed (`afterPress()`, polled on animation frames).
  - Connected groups set `--_button-start/end-shape-pressed-morph` on slotted buttons. `choiceGroup()` sets them to the selected (round) shape, through `--choice-round`: half the group's height, from a `ResizeObserver` (toward 9999px a morph is a snap at the end). Its CSS default is 20px (the small button's 40px), not 9999px: a group on a page not opened yet is hidden and measures 0, so with 9999px it morphed into place the first time the page opened.
  - Re-check after an m3e upgrade.
- **Moving a thing between containers (container transform, M3 motion).** A new timer takes the face, and the old one goes into its card. A snapshot of the old chip and digits (`ghost()`: a copy with each element's computed look written inline, in a fixed layer, so it keeps its size after the rules that styled it stop applying) shrinks into the card's name and time on default spatial. It fades over the middle of the flight while the card's text fades in, so the eye follows one object. Cancel runs it backwards on the real elements (FLIP). Measure the targets inside the layout change, before `flip()` starts the groups gliding, or the flight aims at a moving point.
- **A dialog's field can be focused a frame after `show()` resolves**, not at once: the native `<dialog>` inside opens on Lit's next update, and until then the field is inert. Use `dlg.show().then(() => requestAnimationFrame(() => input.focus()))`.
- **Menus** (`m3e-menu`, `m3e-menu-item`, `m3e-divider`): put an `m3e-menu-trigger for="<menu id>"` inside the button that opens it. The menu is a popover, so it can live at the end of `<body>`. A plain item does not close the menu: call `menu.hide()` in its click handler. Icons go in the item's `icon` slot; leave them off where every item would repeat the same one.
- Useful components not yet used: `m3e-list` (`segmented`), `m3e-toolbar`, `m3e-tooltip`, `m3e-expansion-panel`, `m3e-split-button` and `m3e-fab-menu`.

## Rendering on Windows

- **Dark-mode extensions.** Dark Reader (installed in the user's browser) recolours pages it thinks are light. It turned the dark dial light grey and the hands nearly invisible, and drew state circles behind the rail buttons. `<meta name="darkreader-lock">` in `index.html`, and in the PiP document (`pip.js`), opts the app out. Keep both.
- **Compositor layers.** Where the Windows GPU compositor skips layer-edge anti-aliasing, any element on its own layer can show jagged edges, especially when a rounded parent clips it through a mask.
  - Don't add `will-change`. Let animations promote elements only while they run.
  - Animate SVG through attributes (the analog hands).
  - Keep straight colour splits on device pixels (`--split` and the resting fill are snapped to `devicePixelRatio`).
- Canvases (the indicators and the ripple) render at the full `devicePixelRatio`, capped at 3.

## Sources

- m3.material.io, read in Chrome on 2026-12-16:
  - `styles/motion/overview/how-it-works` and `/specs`;
  - `styles/shape/corner-radius-scale` and `shape-morph`;
  - `styles/typography/applying-type` and `type-scale-tokens`;
  - `foundations/designing/color-contrast`;
  - `components/{buttons, button-groups, dialogs, side-sheets, navigation-rail, navigation-bar, sliders, lists, toolbars}/guidelines`;
  - `components/side-sheets/specs`;
  - `blog/building-with-m3-expressive`.
- Compose tokens (androidx, `androidx-main`): `https://raw.githubusercontent.com/androidx/androidx/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens/`.
- MDC-Android docs: `https://raw.githubusercontent.com/material-components/material-components-android/master/docs/`.
- Android haptics: `https://developer.android.com/develop/ui/views/haptics/haptics-principles`.
- @m3e/web: the package's own `dist/src/**/*.d.ts` and `dist/custom-elements.json`.
- Android 12 ripple: AOSP `RippleShader.java` and Flutter `ink_sparkle.frag`. These are cited from memory and **unverified**.
