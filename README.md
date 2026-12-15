# Material Timer

A minimalist desk clock, Pomodoro timer, countdown and stopwatch for the web, in Material 3 Expressive.

- **Four modes:** Clock (12/24-hour, optional seconds and date), Focus (Pomodoro, 4 sessions with short and long breaks), Timer (any duration, renameable) and Stopwatch (with the pendulum).
- **Desk and monitor use:** full screen hides the controls after a few seconds, Power save blacks out an OLED screen, and Keep screen awake holds a Wake Lock.
- **Picture-in-picture:** in Chrome and Edge on desktop, the live timer and its buttons move into an always-on-top window. In browsers that only support video picture-in-picture, a drawn copy of the face is shown, with play, pause and skip from the media controls.
- **Progress:** phones always use the rising full-screen fill. Wider windows can switch to a slowly moving wavy progress bar in Settings.
- **Type:** [Allo](https://allo.joshpuckett.me) by Josh Puckett, with a Rounded or Sharp style in Settings. Icons switch style with it.
- Installable PWA that works offline. Keyboard shortcuts: Space starts and pauses, R resets, F toggles full screen, P toggles picture-in-picture.

## Development

```sh
npm ci
npm run dev     # builds, watches and serves dist/ on http://localhost:8080
npm run build   # production build into dist/
```

GitHub Pages deploys `dist/` from `main` (`.github/workflows/static.yml`).

The fonts in `public/fonts/` are generated from the `allo-font` package and committed. To regenerate them, run `npm run subset-font`, with Python, `fonttools` and `brotli` installed.

## Credits

- Components: [material](https://md3.io) (MIT)
- Typeface: Allo (SIL Open Font License 1.1, see `public/fonts/Allo-OFL.txt`)
- Icons: Material Symbols (Apache 2.0)

Disclaimer: this project was made for my individual needs. It is vibe coded with Claude and Gemini.
