# Design previews

Working, stand-alone pages used to try out a redesign before it goes into the app. Each one
imports the real components from `src/`, so it always shows the code as it is now.

| Preview | What it shows |
|---|---|
| `tuner/` | The headstock tuner next to the tuner it replaced, both listening to a built-in test string (pitch slider, vibrato, room noise) or the microphone. Handy for testing the tuner without an instrument. |
| `metronome/` | The three metronome directions that were tried (pendulum, beat ring, pads) next to the one in the app. |
| `chords/` | The redesigned chord finder next to the metronome, in all three themes, plus the song editor's dialog. Its guitar sound needs `public/guitar-acoustic/` next to the built file. |
| `concert-menu/` | Three clearer versions of the concert mode quick menu next to a copy of the current one, on phone-sized screens. |

```bash
npx vite --config previews/tuner/vite.config.ts   # live dev server while designing
npm run preview:build -- tuner                     # one self-contained file: dist-previews/tuner.html
```

The built file has everything inlined, so it can be opened from disk or shared as a single page.
To start a new preview, copy one of these folders and import the components you're changing.
