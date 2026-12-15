# Material 3 Expressive: working notes for this project

These notes are for whoever works on Material Timer next, whether a person or an agent. They record what M3 Expressive asks for, the token values behind it, and how the app maps them onto `@m3e/web`. Every value below comes from one of the sources at the end, and anything that comes from no source is marked **unverified**. m3.material.io was not reachable from the build sandbox, so the sources are Google's own implementations: the androidx Compose token files and the Material Components for Android docs. **When a source and this file disagree, the source wins: fix this file.**

## What "Expressive" adds to M3

M3 Expressive is not a new design system. It is M3 with these additions:

- **Spring motion.** Physics springs replace duration-and-easing pairs. There are three speeds and two kinds of spring (below).
- **A wider shape vocabulary.** There are more corner sizes, shapes that morph on press or selection, and a set of 35 named shapes (`MaterialShapes.kt`) used for loading indicators, avatars and the like. This app uses one of them for the analog dial (`cookie12Sided`).
- **New components and variants:**
  - button groups (standard and connected), buttons in five sizes (XS–XL) with round and square shapes, and toggle buttons;
  - the loading indicator (a morphing shape), the wavy progress indicators, the short navigation bar, and the FAB menu.
- **Emphasised type.** Each typescale role has a heavier "emphasized" variant. **Unverified:** I have the token names, not the guidance on when to use them.

The **grain/sparkle ripple** (the turbulence-noise ripple) is **not** an M3 Expressive feature. Android 12 introduced it as part of Material You: AOSP `RippleShader`, and Flutter's `InkSparkle` (`ink_sparkle.frag`). The Stopwatch's Ripple indicator borrows the look on purpose (`src/ripple.js`).

There is also **no "dial counter" component** in M3 Expressive that I could find. The rolling digits (`src/digits.js`) are this app's own design, built on the expressive spatial spring.

## Motion

Choose the **speed by size or distance**:
- fast for small things such as switches, chips and digits;
- slow for full-screen changes and transitions;
- default for everything in between.

Choose the **type by property**:
- *spatial* springs (which may overshoot) for position, size, scale and rotation;
- *effects* springs (no overshoot) for colour and opacity.

Source: MDC-Android `docs/theming/Motion.md`.

| Token | Expressive (damping / stiffness) | Standard scheme |
|---|---|---|
| FastSpatial | 0.6 / 800 | 0.9 / 1400 |
| DefaultSpatial | 0.8 / 380 | 0.9 / 700 |
| SlowSpatial | 0.8 / 200 | 0.9 / 300 |
| FastEffects | 1.0 / 3800 | 1.0 / 3800 |
| DefaultEffects | 1.0 / 1600 | 1.0 / 1600 |
| SlowEffects | 1.0 / 800 | 1.0 / 800 |

Source: Compose `tokens/ExpressiveMotionTokens.kt` and `tokens/StandardMotionTokens.kt`.

**In this app:**
- `src/styles/app.css` holds the six springs as CSS `linear()` curves sampled from those values:
  - `--spring-fast-spatial` is 425 ms with an overshoot of ≈1.094;
  - `--spring-default-spatial` is 450 ms with an overshoot of ≈1.015;
  - the remaining four are `--spring-slow-spatial`, `--spring-fast-effects`, `--spring-default-effects` and `--spring-slow-effects`.
- `src/ui.js` (`SPRING`) holds the same curves for the Web Animations API.
- The CSS curves are also written to `--md-sys-motion-spring-*`, which `@m3e/web` reads, so the components move with the same physics. Without those tokens m3e falls back to cubic-béziers.

Rules used here:
- digits roll on fast-spatial;
- the progress fill jumps on default-spatial;
- the keypad → face flight uses slow-spatial;
- colour changes (break ↔ focus, theme) use slow-effects;
- reveals (settings rows) run height on default-spatial and opacity on default-effects.

`prefers-reduced-motion` cuts every animation to 1 ms. `reducedMotion()` in `ui.js` skips scripted motion.

## Shape

The corner scale is:

| Size | Corner |
|---|---|
| none | 0 |
| extra-small | 4 |
| small | 8 |
| medium | 12 |
| large | 16 |
| large-increased | 20 |
| extra-large | 28 |
| extra-large-increased | 32 |
| extra-extra-large | 48 |
| full | full |

Source: Compose `tokens/ShapeTokens.kt`.

Where the app uses them:
- the face is 32 (XL-increased);
- dialogs and sheets are 28 (XL), as their tokens ask;
- the snackbar is m3e's default (4, XS).

## Colour

- These are standard M3 roles, emitted as `--md-sys-color-*` by `scripts/schemes.mjs`. They use the 2025 colour spec with the tonal-spot variant, from `material/theme/2025` at build time.
- **Every foreground sits on the `on-*` role of its surface.** The build fails on low contrast (`PAIRS`, `NIGHT_PAIRS`).
- The app adds break roles from each scheme's tertiary palette:
  - `--app-break-surface`, `--app-break-accent`, `--app-break-container` / `--app-on-break-container`;
  - `--app-break-tonal` / `--app-on-break-tonal`, for tonal buttons and the nav pill on a break;
  - `--app-break-bar`, for the nav bar, the top bar and the page around the face on a break.

## Components used, with their spec values

The values come from the Compose token files unless another source is named.

- **Dialog** (`DialogTokens.kt`; MDC `components/Dialog.md`):
  - container surface-container-high, shape XL (28);
  - headline headline-small on-surface; supporting text body-medium on-surface-variant;
  - actions are text buttons in primary, at the end.
  - It is a **centred modal**: it does not sit at the top of the screen on phones. In the app, `makeDialog()` in `main.js` builds an `m3e-dialog`.
- **Bottom sheet** (`SheetBottomTokens.kt`):
  - container surface-container-low, top corners XL;
  - drag handle 32×4, on-surface-variant.
  - In the app, `m3e-bottom-sheet`:
    - the keypad uses `detents="fit"`, or it opens at about half height and scrolls;
    - Settings uses `detents="half full"`.
- **Side sheet:** M3 has a modal side sheet. m3e has no side sheet component, so `.side-sheet` in `app.css` is a native `<dialog>` that slides in from the leading edge. **Unverified against the spec:** the 400 px width and the slide timing.
- **Buttons** (`ButtonSmallTokens.kt`, `ButtonMediumTokens.kt`):
  - small: 40 high, 16 leading/trailing space, 20 icon;
  - shape is round (full) or square (medium, 12); pressed shape small (8).
  - The five sizes are extra-small, small, medium, large and extra-large.
  - m3e `size` + `shape`. The play button is square at rest and morphs round while running.
- **Button groups** (`ConnectedButtonGroupSmallTokens.kt`; MDC `components/ButtonGroup.md`):
  - *standard* groups space buttons 12 dp apart;
  - *connected* groups (segmented choices) use 2 dp between buttons, 8 dp inner corners, full outer corners, and a 50% inner corner when selected.
  - Don't remove the small button's 16 dp side padding to cram labels in: the group wraps instead (`.choice-group`).
- **Slider** (`SliderTokens.kt`):
  - active track primary, inactive track secondary-container;
  - the value indicator is inverse-surface / inverse-on-surface.
  - The value label is about 48 px wide and centred on the thumb, so keep 24 px beside each end of the track, or it leaves the screen at min and max (`.settings-slider`).
- **Navigation bar** (`NavigationBarHorizontalItemTokens.kt`; MDC `components/BottomNavigation.md`):
  - active indicator 40 high, 16 leading/trailing;
  - **snackbars sit above it**, not over it (`--m3e-snackbar-margin`).
- **Loading indicator** (`LoadingIndicatorTokens.kt`):
  - container 48, active indicator 38;
  - the contained variant uses primary-container behind on-primary-container.
  - Scale both together (the alarm uses 120 / 95).
- **Wavy linear progress** (MDC `components/ProgressIndicator.md`): for *determinate progress* only. **Don't use a progress indicator as decoration with no value to reach**: the Stopwatch's Wave indicator is a plain canvas wave for that reason.
- **State layers:** hover 8%, focus and press 10% (m3e defaults; `--md-sys-state-*`). Touch screens have no hover, so under `@media (hover: none)` the hover layer is 0. Without that, a tapped key keeps its hover tint.

## @m3e/web in this app

- Version: `@m3e/web` 2.14.1, pinned. It is a set of Lit web components by matraic (MIT). Import only the modules in use (`src/m3e.js`).
- **The ShadyCSS shim.** `src/shady.js` sets `window.ShadyCSS = { nativeShadow: false }` before Lit loads, and it must stay the first import in `main.js`.
  - It makes Lit put each component's styles in a `<style>` element inside its shadow root, instead of in constructed `adoptedStyleSheets`.
  - Adopted sheets belong to one document and are lost when `#face` moves into the Document Picture-in-Picture window. That showed in a spike: 12 sheets went to 0, and the controls came out unstyled.
  - This relies on a Lit internal (`supportsAdoptingStyleSheets` in `@lit/reactive-element/css-tag.js`). **Re-check it after every Lit or m3e upgrade:** open PiP and confirm the controls are styled.
- Tokens: m3e reads `--md-sys-color-*`, `--md-sys-shape-corner-*`, `--md-sys-motion-spring-*`, `--md-sys-typescale-*` and `--md-sys-state-*`. Per-component variables are `--m3e-<component>-*`; read the component's `dist/<name>.js` for the exact names.
- Slotted SVG icons get `width/height: 1em` from m3e's `::slotted(svg)`. Don't size `.app-icon` from the page, because page styles beat `::slotted`.
- The library is about 528 KB of the bundle minified, and the whole JS is about 154 KB gzipped. The button and icon-button modules alone are about 133 KB, so import a new component only when it is actually used.

## Sources

- Compose tokens (androidx, `androidx-main`):
  `https://raw.githubusercontent.com/androidx/androidx/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens/`
  - `ExpressiveMotionTokens.kt`, `StandardMotionTokens.kt`, `ShapeTokens.kt`;
  - `DialogTokens.kt`, `SheetBottomTokens.kt`, `SliderTokens.kt`;
  - `ButtonSmallTokens.kt`, `ButtonMediumTokens.kt`, `ConnectedButtonGroupSmallTokens.kt`;
  - `NavigationBarHorizontalItemTokens.kt`, `LoadingIndicatorTokens.kt`;
  - and `../MaterialShapes.kt`.
- Material Components for Android docs:
  `https://raw.githubusercontent.com/material-components/material-components-android/master/docs/`
  - `theming/Motion.md`, `theming/Shape.md`;
  - `components/Dialog.md`, `components/BottomSheet.md`, `components/ButtonGroup.md`, `components/Slider.md`;
  - `components/BottomNavigation.md`, `components/LoadingIndicator.md`, `components/ProgressIndicator.md`, `components/Button.md`.
- @m3e/web component READMEs: `https://raw.githubusercontent.com/matraic/m3e/HEAD/packages/web/src/<component>/README.md`.
- Android 12 ripple: AOSP `frameworks/base/graphics/java/android/graphics/drawable/RippleShader.java`, and Flutter `packages/flutter/lib/src/material/shaders/ink_sparkle.frag`. These are cited from memory of the code bases; **unverified in this session**.
