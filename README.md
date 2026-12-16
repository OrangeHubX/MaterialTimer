# Material Timer

A minimalist desk clock, Pomodoro timer, countdown and stopwatch for the web, in Material 3 Expressive.

- **Four modes:** Clock (digital or analog, with or without numerals; 12/24-hour, optional seconds, date and a ticking sound), Focus (Pomodoro with your own focus, break and cycle lengths, optional auto-start, an intention on the chip and a count of today's sessions), Timer (a Presets menu with quick times and your last three timers, any duration, renameable; add up to six that run side by side) and Stopwatch (laps with the fastest and slowest marked, and an indicator: the pendulum, a travelling wave, sixty second dots, or a grainy ripple each second).
- **Several timers:** press + beside Start to add a timer (it's added paused). Each one gets a card (on phones at the bottom, above the navigation bar, in thumb reach) with its time left and a progress ring; tap a card to put it on the face, start or pause it from its ring, swipe it up or press × to remove it. Each runs on its own, and the alarm names the one that ended. Running timers carry on after a reload.
- **Insights:** a fifth destination with the past seven days (and earlier weeks): your total against a weekly goal, a daily bar chart with the goal line, daily average, personal best, streak and goal rate, time per Focus intention, a session log and a lifetime total. Filter by Focus, Timer or Stopwatch, each with its own daily goal. Delete an entry from the log (hover it, or swipe it away on a phone), with Undo. Sessions shorter than 10 seconds aren't recorded, so a slip of the play button leaves nothing (Settings → Insights changes the length and can remove short entries already recorded). History stays on your device for a year; Settings → Insights can clear it.
- **Notifications:** when a timer ends while you're in another tab or app, a notification says so, with Stop and +1 min buttons where the browser supports them. None while you're looking at the app. On phones a tab in the background may be paused by the browser, so a notification can come late.
- **A clock everywhere:** Settings → Display can keep the time, or the time and date, at the top of the other modes, also in full screen.
- **Quick to set:** click the time (or press T) and type it in place: hours first, two digits per field, Enter to start. On touch screens a keypad opens instead.
- **Expressive digits:** light while idle, bold while running, with a spring between the two. Changed digits roll into place like a counter. On touch screens, the digits you type on the keypad fly to the face when you press Start. Settings → Appearance → Digit size scales them from 70% to 130%.
- **Fidgets:** pressing the digits or the dial squeezes them, and they spring back. On the analog clock, any hand can be grabbed and turned; let go and it springs back to the time.
- **Bookmarkable:** the address bar always describes what is on screen, so a bookmark opens the same mode and timer. Links never start a timer by themselves, because browsers block sound until you interact. Examples:
  - `?mode=clock`, `?mode=stopwatch`
  - `?mode=focus&focus=50&short=10&long=20&sessions=4`
  - `?t=10m&name=Tea` (also `90s`, `1h30m`, `1:30`)

  The installed app has shortcuts for Focus, a 5-minute timer, Clock and Stopwatch.
- **Live tab icon:** a ring with the minutes left, so a pinned or background tab still shows the timer. Safari may keep the static icon.
- **Gentle alarm:** Chime, Marimba and Soft beep are synthesised in the page. Classic is the original mp3. You can set the volume and fade in, and the alarm stops by itself after a minute.
- **Warm colours:** six presets (Clay, Sage, Honey, Rose, Lavender, Sea) generated with the M3 2025 colour spec (tonal spot). The digits take the accent colour. Breaks turn the whole screen (face, buttons, navigation and the browser's toolbar colour) to a tertiary-tinted palette, so a break is obvious at a glance. Text over the progress fill switches to the fill's on-colour at the fill's edge. The build checks every colour pair the app draws for WCAG contrast and fails if one falls short.
- **Night light:** between two hours you choose, a dim, warm dark theme.
- **Desk and monitor use:** the time always sits at the centre of the screen; full screen hides the controls after a few seconds, Power save blacks out an OLED screen, and Keep screen awake holds a Wake Lock.
- **Picture-in-picture:** in Chrome and Edge on desktop, the live timer and its buttons move into an always-on-top window. In browsers that only support video picture-in-picture, a drawn copy of the face is shown, with play, pause and skip from the media controls.
- **On phones:** the modes sit in a navigation bar at the bottom, in thumb reach; swipe the face left or right to change mode (a running timer asks first); swipe a sheet down, or a message sideways, to close it. Settings opens full screen, as a list of sections, each with its own page. Taps, drags and swipes give light haptics (Settings → Display → Vibration): two soft clicks when you tap the clock, a click for each mark as you turn a hand. Android vibrates through the browser; on iPhone (iOS 18+) a system-switch workaround gives a light tap, best-effort. Picture-in-picture is desktop only.
- **Progress:** phones always use the rising full-screen fill, which moves smoothly and stops exactly when you pause. Wider windows can switch to a slowly moving wavy progress bar in Settings.
- **Type:** [Allo](https://allo.joshpuckett.me) by Josh Puckett, with a Rounded or Sharp style in Settings. Icons switch style with it.
- **Keyboard:**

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
- Closing the tab while a timer runs asks first.
- Installable PWA that works offline.

## Development

```sh
npm ci
npm run dev     # builds, watches and serves dist/ on http://localhost:8080
npm run build   # production build into dist/
```

GitHub Pages deploys `dist/` from `main` (`.github/workflows/static.yml`).

The fonts in `public/fonts/` are generated from the `allo-font` package and committed. To regenerate them, run `npm run subset-font`, with Python, `fonttools` and `brotli` installed.

## Credits

- Components: [@m3e/web](https://github.com/matraic/m3e) (MIT); colour schemes and shapes from [material](https://md3.io) (MIT), at build time
- Typeface: Allo (SIL Open Font License 1.1, see `public/fonts/Allo-OFL.txt`)
- Icons: Material Symbols (Apache 2.0)

Disclaimer: this project was made for my individual needs. It is vibe coded with Claude and Gemini.
