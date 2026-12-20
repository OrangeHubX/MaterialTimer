<p align="center"><img src="public/icon-192.png" width="88" alt=""></p>

<h1 align="center">Material Timer</h1>

<p align="center">A desk clock, Pomodoro timer, countdown and stopwatch, in Material 3 Expressive.</p>

<p align="center">
  <a href="https://orangehubx.github.io/MaterialTimer/"><b>Open Material Timer →</b></a><br>
  <sub>Free · No account · Works offline · Installable</sub>
</p>

<p align="center"><img src=".github/screenshot.png" width="820" alt="Material Timer: a running timer named Deep work, with two more timers on cards below"></p>

## Features

- **Four modes:** Clock (digital or analog), Focus (Pomodoro), Timer, and Stopwatch with laps.
- **Several timers** side by side, each on its own card. Name them; they keep running after a reload.
- **Insights:** your week at a glance, daily goals, streaks and a session log.
- **Made for a desk:** full screen, an OLED power-save mode, keep-awake and picture-in-picture.
- **Expressive:** rolling digits, spring motion, six warm colour schemes, a night light, and Rounded or Sharp type.
- **Gentle:** an alarm that fades in, and notifications when you're in another tab.
- **Yours:** bookmarkable links, keyboard shortcuts, and export or import of your data. Nothing leaves your device.

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Action |
|---|---|
| Space | Start or pause |
| R | Reset |
| N | Skip |
| ↑ / ↓ | Focus length |
| T | Set a timer |
| A | Add a timer |
| L | Lap |
| 1–4 | Modes |
| 5 | Insights |
| F | Full screen |
| P | Picture-in-picture |
| C | Copy link |
| ? | All shortcuts |

</details>

## Development

```sh
npm ci
npm run dev     # http://localhost:8080, rebuilds on change
npm run build   # production build in dist/
```

Pushes to `main` deploy to GitHub Pages.

## Credits

- Components: [@m3e/web](https://github.com/matraic/m3e) (MIT); colour schemes and shapes from [material](https://md3.io) (MIT), at build time
- Typeface: Allo (SIL Open Font License 1.1, see `public/fonts/Allo-OFL.txt`)
- Icons: Material Symbols (Apache 2.0)

Disclaimer: this project was made for my individual needs.
