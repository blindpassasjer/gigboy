<p align="center">
  <img src="icon.png" width="96" height="96" alt="Gigboy logo" />
</p>

<h1 align="center">Gigboy</h1>

<p align="center">
  <strong>The songbook and gig-prep app for bands who'd rather own their data than rent it.</strong>
</p>

<p align="center">
  <a href="https://blindpassasjer.github.io/gigboy/">Website</a> ·
  <a href="https://blindpassasjer.github.io/gigboy/demo/"><strong>Live demo</strong></a> ·
  <a href="#quick-start-self-hosting">Quick start</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#user-guide">User guide</a> ·
  <a href="SELFHOSTING.md">Self-hosting guide</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" />
  <img alt="Self-hosted" src="https://img.shields.io/badge/deployment-self--hosted-informational" />
  <img alt="Docker Compose" src="https://img.shields.io/badge/docker-compose-2496ED?logo=docker&logoColor=white" />
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-5A0FC8" />
</p>

---

Gigboy is a web app for musicians and bands to write, organize, and rehearse songs from — built
on the open **ChordPro** format, so nothing you write is ever locked into a proprietary format or
someone else's server. It's **self-hosted only**: you run it on your own machine, NAS, or VPS with
one Docker Compose command, and your band's setlists, recordings, and press kit live in your own
database, not a startup's.

No subscriptions, no per-seat pricing, no feature paywalls — every account gets full access.

## Live demo

**[blindpassasjer.github.io/gigboy/demo](https://blindpassasjer.github.io/gigboy/demo/)** — a static build
that runs entirely in your browser with seeded sample data, no backend involved. It's how the app
behaves once you're logged in, minus real accounts: click around, add/edit songs, try transpose,
the metronome and tuner, typed notes, and audio recording. Nothing you do there leaves your
browser or touches a real database — logging out (or deleting the demo account) just resets the
sample data. The demo and the [website](https://blindpassasjer.github.io/gigboy/) in
[site](site) are deployed automatically from this repo by
[.github/workflows/deploy-demo.yml](.github/workflows/deploy-demo.yml); the real product is
self-hosted only (see below).

To serve this demo from your own test host, put its address in a gitignored `.env.local`
(`VITE_DEV_ORIGIN=https://test.example.com`) and run `npm run dev:demo`. It starts Vite with the
mock backend, serves from the domain root, trusts that host, and points HMR through its TLS.
With a host set, Vite binds its port with `strictPort`, so only one `dev:demo` can hold the port
at a time — stop the other one first. Change the port with `PORT=… npm run dev:demo`, and trust
one more host (such as an editor's proxy) with `VITE_DEV_HOST`.

## Screenshots

<p align="center">
  <img src="docs/screenshots/song-view.png" width="49%" alt="Song view with inline ChordPro chords" />
  <img src="docs/screenshots/song-view-dark.png" width="49%" alt="Song view in dark mode" />
</p>
<p align="center">
  <img src="docs/screenshots/press-kit.png" width="49%" alt="Press kit editor" />
  <img src="docs/screenshots/library.png" width="49%" alt="Band song library" />
</p>

## Features

### Write and read songs the way musicians actually think about them
- **ChordPro rendering** — chords shown inline above lyrics, written as `[G]Amazing [C]grace`
- **Transpose** — move a song up or down by semitone and the whole band sees it in the new key
- **Personal capo** — set your own capo and see the shapes you play, while everyone else's chords stay put
- **Live preview** while writing — see the rendered sheet as you type
- **Import** from ChordPro, OnSong, SongbookPro and pasted Ultimate Guitar / Chordify / CifraClub charts —
  drop in loose files or a whole `.zip` backup and Gigboy converts them to ChordPro
- **Print / PDF export** — a setlist as a single large-type sheet, or the full charts one song per page
- **Music by / Lyrics by** — separate composer and lyricist fields, written to ChordPro's
  standard `{composer}` and `{lyricist}` directives
- **Search & filter** by title, artist, tag, or language — across English, Norwegian, Spanish,
  Portuguese, French, Italian, German, and more
- **In your language** — the app and its built-in user guide are in English, Norwegian, Danish,
  Spanish, Italian and Brazilian Portuguese; each member picks their own

### Built for bands, not solo users bolted onto a band feature later
- **Shared song libraries** — every song, songlist, and setlist belongs to the band, with
  per-member editor/viewer roles and invite links to bring people in
- **Setlists & songlists** — ordered setlists for the actual gig, freeform songlists for
  everything else
- **Setlist breaks** — split a setlist into sets with timed breaks; the printed sheet and Concert
  Mode show each set and a break countdown
- **Gigs, rehearsals & tours** — keep every show in one place: date, get-in and sound-check times,
  venue, a contact person, and the setlist, songs, technical rider and press kit for that gig.
  Rehearsals sit on the same calendar. See them as a calendar, cards or a list, group them into
  tours, and let old gigs fall into an archive
- **Who can make it** — every member answers Yes, Maybe or No for each gig and rehearsal, with
  a count everyone can see
- **Calendar subscription** — each member gets a private link that keeps Google, Apple or Outlook
  calendar up to date with the band's gigs, including the schedule and contact
- **Now-playing sync** — one device leads Concert Mode and the whole band's screens follow
  to the same song, page, and transpose, with a count-in on every screen and autoscroll in sync
- **Trash & restore** — soft-deleted songs, songlists, setlists, and press kits recover for
  30 days before they're gone for good
- **Edit history** — every save is snapshotted; see who changed which line, diff any two
  versions, and restore an older one

### Everything you need before you walk on stage
- **Press kits, technical riders, stage plots** — build them once, share via a public link, with
  OG-tag previews that look right when pasted into a booking email or Discord; pick the upcoming
  gigs a press kit lists and they appear as dates on its shared page
- **Concert Mode** — a stripped-down, phone-first performance view: one-line song header, text
  size controls, paged or continuous scrolling with hands-free autoscroll, a silent BPM pulse,
  page-turner pedal support, a tuner in the menu, and a settings cog for the rest (all remembered
  per device). On a wide screen, pages flow into columns like a printed chord sheet, so most
  songs fit on one page
- **Band logo upload** — used across the press kit and public pages
- **Files** — PDFs up to 20MB per song (scanned sheet music, lyric sheets, whatever the gig needs)

### Rehearsal tools that live where the songs do
- **Browser-based audio recorder** — capture a take straight from the song page, no separate app;
  leave timestamped comments on a take ("fix the turnaround at 1:12") that jump the player to that
  spot, and loop a tricky bit at 50–90% speed
- **Tempo (metronome) & tuner** — no more digging for a physical tuner mid-rehearsal
- **Typed notes** — drop text notes right on the song sheet, anchored where you put them; each band member keeps their own, and you can show or hide whose you see
- **Custom chord voicings** — pin the fingering your band actually plays for a chord; it replaces
  the built-in diagram everywhere, including Concert Mode

### Your data stays yours
- **Full export, no lock-in** — download every band's entire songbook (songs as plain ChordPro
  files, plus every recording, press kit image, technical rider, and gig) as a single ZIP, any time,
  from account settings — and **Import data** brings that ZIP back into a new or existing band
- **Works offline** — installable as an app; press **Offline** on a setlist, songlist, gig, tech
  rider or press kit and it opens without a connection, with charts, notes, PDFs, recordings and
  pictures, and stays up to date when there is one
- **Admin-controlled storage quotas** — self-hosters can cap how much each user's bands are
  allowed to store, right from the admin dashboard

## User guide

Gigboy has a user guide built in: press the **?** in the top bar (or open `/help`). It walks
through everything from joining a band to running Concert Mode, with screenshots. The articles
are plain Markdown in [src/help/content](src/help/content) — edit them like any other file.

The screenshots in [src/help/images](src/help/images) are generated against the demo build by
[scripts/help-screenshots.mjs](scripts/help-screenshots.mjs), so they are easy to refresh when
the UI changes; the header of that script explains how to run it.

## Tech stack

| Tool | Purpose |
|---|---|
| React 18 + TypeScript | UI |
| Vite 7 | Build tooling |
| React Router 7 | Client-side routing |
| Express + Postgres (Drizzle ORM) | API server & data storage |
| Docker Compose | Deployment |
| lucide-react | Icons |
| Web MediaRecorder API | In-browser audio recording |

## Browser support

Gigboy targets current evergreen browsers. The minimum is **Safari 16.2 / iOS 16.2**,
**Chrome 111**, or **Firefox 113** — the UI is built on CSS `color-mix()` and older engines
render it unstyled (they get a "please update" notice instead). Audio recording, the
metronome and the tuner use the Web Audio and MediaRecorder APIs; on iOS those require the
page to be served over HTTPS.

## Quick start (self-hosting)

Gigboy ships as a prebuilt Docker image — no build toolchain required on the machine running it,
which matters if that machine is a NAS or another low-power box. See
**[SELFHOSTING.md](SELFHOSTING.md)** for the full guide, including the admin account bootstrap
and invite-link flow used to add users (there's no open self-registration).

```bash
cp .env.example .env
# fill in POSTGRES_PASSWORD, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
mkdir -p data/postgres data/attachments
chown -R 999:999 data/postgres   # match PUID/PGID in .env if you changed them
docker compose pull
docker compose up -d
```

`.env.example`:

```bash
PUID=999
PGID=999

POSTGRES_PASSWORD=change-me
DATABASE_URL=postgres://gigboy:change-me@postgres:5432/gigboy
SESSION_SECRET=          # openssl rand -hex 32
PORT=6168
COOKIE_SECURE=false      # set true once a reverse proxy terminates HTTPS

# Optional: set both to bootstrap an initial admin account on first run
ADMIN_EMAIL=
ADMIN_PASSWORD=
```

Open [http://localhost:6168](http://localhost:6168) (or whatever `PORT` you set in `.env`) and log in
with the admin account you configured. From there, generate invite links to bring your bandmates in
— every new account is a regular member by default; grant admin access to specific people
afterward from the Users tab if you need to.

## Local development (without Docker)

```bash
npm install
npm run dev
```

Tests: `npm test` runs the unit and server tests; `npm run test:e2e` runs browser smoke tests
(library, song tools, concert mode, user guide) against the demo build, on a desktop and a phone
screen. The first time, install the browser with `npx playwright install chromium`. CI runs both.
`npm run test:e2e:server` runs browser tests on the real server, for a band on several devices and for
going offline. It needs a Postgres database of its own, given in `E2E_DATABASE_URL`.

Open [http://localhost:5173](http://localhost:5173) for the frontend. The API server runs
separately — see the "Development (without Docker)" section of [SELFHOSTING.md](SELFHOSTING.md)
for running `server:dev` against a local Postgres instance.

## ChordPro format

Chords are wrapped in square brackets inline with lyrics:

```
[G]Amazing [C]grace, how [G]sweet the [D]sound
```

Directives use curly braces:

```
{title: Amazing Grace}
{artist: John Newton}
{start_of_verse}
...
{end_of_verse}
{start_of_chorus}
...
{end_of_chorus}
```

Supported directives: `title` (or `t`), `subtitle` (or `st`), `artist`, `intro`, `pre_chorus`, `interlude`, `solo`, `outro`, and generic `start_of_<section>` / `end_of_<section>` pairs (e.g. `start_of_verse`/`end_of_verse`, `start_of_chorus`/`end_of_chorus`, `start_of_bridge`/`end_of_bridge`, or any other section name). Tab blocks use `start_of_tab`/`sot` … `end_of_tab`/`eot`.

## Adding songs

1. Press **New song** at the top of the Library.
2. Fill in title, artist, music and lyrics credits, language, key, and BPM.
3. Write or paste ChordPro lyrics — toggle **Preview** to see the rendered result.
4. Click **Save song** — the song is stored and you land directly on the song view.

## Deploying

Deployment is Docker Compose only — see [SELFHOSTING.md](SELFHOSTING.md) for the full guide,
including backups, updating, and the admin bootstrap/invite flow. There is no separate static
build/hosting path: the `app` container serves the built frontend and the API from the same origin.
A GitHub Actions workflow ([.github/workflows/docker-publish.yml](.github/workflows/docker-publish.yml))
builds and publishes that image, so self-hosters pull instead of building on their own hardware.

## Project structure

```
src/
  components/     UI components (Layout, Sidebar, SongList, SongView, ChordDisplay, PressKitView, …)
  context/        AuthContext, BandsContext, DarkModeContext
  hooks/          useStorageUsage, useSongRecordings, …
  pages/          SongPage, AddSongPage, BandDetailPage, ProfilePage, AdminInvitesPage, AdminUsersPage, …
  lib/            dataClient (REST API client), songbookExport (ChordPro export), chunkRecovery, …
  types/          Song, Setlist, SongList, Band, User types
  utils/          chordParser, languages
server/
  routes/         Express route handlers (auth, songs, bands, invites, admin users, press kits, …)
  db/             Drizzle schema, migrations, admin bootstrap
  lib/            Server-side helpers (band logos, hand notes, recordings, storage quotas, press-kit OG tags)
  middleware/     Session auth, admin gating
```

## Codebase knowledge graph

`graphify-out/graph.json` is a generated knowledge graph of this codebase (symbols/functions/components as nodes, relationships as edges), used by AI coding assistants to navigate the project faster than blind file search. It isn't committed (it was 49 MB and went stale between refreshes); build it locally when you want one:

```bash
graphify update .
```

## License

Apache License 2.0 — see [LICENSE](LICENSE).
