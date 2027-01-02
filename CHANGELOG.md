# Changelog

All notable changes to Gigboy are documented here. The version shown in the
footer comes from `package.json`, injected at build time.

This project uses [semantic versioning](https://semver.org/) loosely while
pre-1.0: minor bumps for features, patch bumps for fixes.

## [Unreleased]

## [0.7.15] - 2027-01-02

### Fixed
- Guitar tabs in a song moved down showed 0 for every note that fell below the open string, which was the wrong note. The
  whole tab is now shown an octave higher instead, with the same fingering, and plays back that way too.
- Strings in a tab no longer slip out of line when moving the song takes a fret from one digit to two, or back.

## [0.7.14] - 2027-01-02

### Added
- **Capo moves the song**, a tick box by My capo on the song page. Ticked, your capo moves the song for the whole band and
  you keep the chords you play: with the song in C and your capo on 2, you still see C and everyone else sees D. Your tabs
  stay as written too, with the frets counted from the capo.

### Changed
- On its own, My capo no longer changes your chords. It used to turn them into the shapes played above the capo. If you
  already had a capo set on a song, its chords go back to how they're written, in the band's key.

### Fixed
- Once the band's key had been moved, the key badge on the song page, the song cards, the key filter and printed setlists
  still showed the key the song was written in. They now show the key you play it in.

## [0.7.13] - 2027-01-02

### Added
- **My instrument is in** under Preferences, for horn players. Pick B♭, E♭ or F once, and every song shows its chords and
  key the way you read them, on the song page and in concert mode. With the band in C, a trumpet player reads D. Nobody
  else's screen changes. Untick **You read** on the song page to see the band's chords for a while.

### Changed
- Song cards show the key in a large tile, with title, artist, length and tempo in the same place on every card. The
  lyrics are gone from the cards: most songs only said "No lyric preview available yet". Edit, remove and delete are in
  a ⋯ menu, and phones show two cards across.

### Fixed
- Song cards on phones show the artist again.

### Removed
- The **Capo note** on songs. Capo is now only **My capo** on the song page, your own setting that shows the shapes you
  play. The note no longer shows by the title, in concert mode or on printed setlists, and is gone from the song form.

## [0.7.12] - 2027-01-01

### Added
- Songs can have a **Feel** next to the time signature: straight, syncopated 8ths (1 & 2 &), syncopated 16ths (1 e & a)
  or swing / shuffle. The song page shows it with the time signature, and the metronome, the count-in and concert mode's
  click add the small beats between 1, 2, 3, 4. The flash in concert mode stays on the main beats.
- Metronome: the small beats are now buttons under the beat pads. Tap one to make it accented, normal, soft or silent,
  so you can silence the main beats and practise against the offbeats. There is a swing setting too.

### Changed
- Metronome: silencing a beat no longer silences the small beats after it.
- When autoscroll waits at a `{hold}`, the scroll button counts the last bar in like a drummer, 1-2-3-4 at the song's
  tempo, and then the chart moves on. It used to count the seconds down.
- Song page: the **Chords** button has a new icon, a small chord diagram.

### Fixed
- The installed app now turns with the device. On Android tablets it stayed upright in landscape, in a narrow strip in
  the middle of the screen. An app that is already installed picks this up by itself after a while, or at once if you
  remove it and install it again.

## [0.7.11] - 2027-01-01

### Security
- Technical riders: turning a public link off now ends it for good, as for press kits. **Share** makes a new link, and the
  old one stays closed. Links you have already sent out keep working until you turn them off.

## [0.7.10] - 2027-01-01

### Added
- Press kits: **Contact and links**, with one line about the band, who to contact for booking, and links to your
  website and profiles.

### Changed
- Shared press kits have a new page: your first picture fills the top with the band's name, and **Contact** and
  **Download** are right there. Photos open large when you press them, and the page loads much smaller copies. The
  originals are what people download.

### Security
- Photos on shared press kits no longer tell where they were taken. Phones write the place into every picture, and the
  originals people download still had it. It is taken out of new uploads, and out of older ones when they are shared.
- A press kit text made for it could freeze the server for everyone, when saved or when its shared link was opened.
  Texts can now be 200,000 characters at most.
- Search engines are asked not to list shared riders, shared press kits and invite links.

### Fixed
- Press kits from **Import data** arrived with only their name on a real server.
- Press kits: reloading a press kit, or opening it from a bookmark, could end in "Something went wrong".
- Press kits: two bandmates can write in the same text. Changes to different paragraphs are both kept, and if both
  changed the same paragraph, both versions stay.
- Press kits: **Download ZIP** leaves out the videos and release links you have unticked, and the bio is plain text
  instead of HTML code.
- Press kits: a kit restored from the trash works again at the link you already sent out.
- Press kits: **Select all** keeps the order you dragged the images into, and a release date is no longer lost when you
  pick it right after typing the release name.
- Press kits: members who can only read no longer see a **Share** button that doesn't work for them.
- Shared press kits: the logo is smaller and never cropped, videos fit on phones, the release date is written out,
  underlined text stays underlined, and your own name for the kit is no longer shown.
- Shared press kits: "&" looks right in link previews.
- Shared press kits: a failed download says so, and a kit whose text was deleted shows that it's empty.
- Press kits: if one picture fails to upload, the others are still added, and you see which one failed and why.
- Press kits: two bandmates can change pictures, links, videos and dates at the same time without undoing each other.
- Technical riders: when two bandmates work on the same rider, stage items, notes and contact details from one no
  longer disappear when the other saves, and what you are typing isn't lost.
- Technical riders: after **Import**, the old notes no longer come back and overwrite the imported ones.
- Technical riders: an item no longer jumps back while you drag it, and the name field of a new rider closes when you
  are done.
- Technical riders: members who can only read no longer see **Share**, and the print page no longer flashes "not found"
  while it loads.
- Shared riders and press kits: phone numbers written like "+47 (0)400 00 001" now call the right number.
- Shared riders: a very long name no longer makes the page wider than the phone.
- Trash: a restored setlist, tour, technical rider or press kit is put back on the gigs it was on.
- Copying a link works on servers without https, for riders, the calendar feed and invites.
- Admin: the delete button under **Users** stays inside the card on phones.

## [0.7.9] - 2027-01-01

### Added
- Technical riders: the input list is now a table with player, mic or DI, 48 V, stand and who brings it. A channel
  used twice turns red. What you wrote before is kept under **Notes**.
- Technical riders: **Print / Save as PDF** in the **⋯** menu makes one A4 page for the sound engineer, with names on
  the stage, input list, monitor mixes, contact and date. The shared link shows the same page.
- Technical riders: a contact (name, phone, email), shown to everyone who has the link.
- Stage plot: **Stage gear**, with power, DI box, riser, laptop and music stand.
- **Download ZIP** of a rider now has a picture of the stage.
- Gig cards: tap the setlist, technical rider or press kit to open it, the phone number to call, the email to write, and
  the address to see it on a map.

### Changed
- Stage plot on phones: **Stage**, **List** and **Notes** are separate tabs, tapping an item opens its details at the
  bottom, and you can zoom in on the stage.
- Stage plot: the stage shows **Stage left** and **Stage right**, and names and players under the items.

### Removed
- **Can you make it?** The Yes, Maybe and No answers on gigs and rehearsals are gone, along with the counts in the list
  view. You could only answer inside Gigboy. The calendar link only goes one way, so Google, Apple and Outlook calendar
  can't send an answer back, and making that work would mean every Gigboy server has to send and receive email. An
  answer list that only some of the band fills in doesn't tell you who is coming, so we took it out.
  Gigs, rehearsals and the calendar link work as before. Answers already given stay in the database for now, but
  aren't shown anywhere.
- The **Offline** button on gig and rehearsal cards. Save the setlist instead: the band's gigs come along with their
  times, address and contact. Gigs you have already saved stay saved, and you can remove them on your profile page.

### Fixed
- Technical riders brought in with **Import data** arrived empty. They now keep their stage plot, notes and drawings.
- Notes on items under **Also on stage** were missing on the shared link.
- New gig on phones: the form no longer runs off the right edge of the screen.
- A gig stays under **Upcoming** until it's over, instead of moving to the archive the minute it starts. Without an end
  time, it stays for three hours.
- The get-in and sound check can't be set after the show starts. If one is on another day than the show, the card says
  which day.
- Demo: a new gig no longer shows up twice.

## [0.7.8] - 2026-12-31

### Added
- Concert menu on phones: pull the handle up to see **Song**, **Display** and **Band** together, one above the other.
  Pull it down to go back to one tab, and down again to close.

### Changed
- Concert menu: the order is now **Pages**, **Scroll**, **Autoscroll**, and **Show**, **Text size**, **Chord size**.
  **Count in** is only there with autoscroll, as **Count in first**. A band leader still has the **Count in** button
  on the screen, and **C** on a keyboard counts in as before.

### Fixed
- Concert menu: a right-click, a two-finger tap or the cog now closes the menu when it's open, instead of closing it
  and opening it again.

### Security
- Updated two packages used to build and check the app (`glob` and `minimatch`) that had known problems. Neither is
  part of the running app or server.

## [0.7.7] - 2026-12-31

### Changed
- The Docker image is about half the size to download.
- Opening a band is faster, above all on a slow connection: songs, setlists and the rest are fetched once
  instead of several times, and sent compressed. The press kit editor loads only when you open a press kit.
- Searching a large library keeps up with your typing.
- An open song no longer checks for new notes, or storage use, while the app is in the background. It
  checks at once when you come back.

## [0.7.6] - 2026-12-31

### Added
- **Count in first**, a checkbox by **Start autoscroll** in the concert menu: one bar is counted before
  autoscroll starts from the top of a song. Your device remembers it.

### Changed
- The concert mode menu (two-finger tap) is a sheet at the foot of the screen, so the song stays in view:
  tabs for **Song**, **Display** and **Band** on a phone, all side by side on a wide screen. **Autoscroll**,
  **Scroll** and **Pages** come first, with their own settings right under them, and the flash and click are
  together under **Metronome**.
- With autoscroll, the menu shows the song's **Scroll time**: **−** is now shorter (faster), **+** longer.
- **Chords** has a new look that matches the tuner and metronome: the chord name in large type with its notes
  under it, a bigger fretboard (laid out like the chord diagrams) and piano with note names on the dots and
  keys, and a play button to hear the chord. Each instrument keeps what you put on it when you switch.
- The **Concert** button on setlists and on the song page is blue, like the main button on the other pages.

## [0.7.5] - 2026-12-27

### Changed
- The coffee button in the top bar links to GitHub Sponsors instead of Vipps, and its two buttons have icons.
- On phones, the top of the song page is a card again, and the song below it has the same background as the
  card, from edge to edge. The chart keeps its full width.
- A new version of Gigboy loads while the app is in the background, not while you are using it.

### Fixed
- The app reloaded twice for every new version, and could do so in the middle of a recording.
  Updating to this version from 0.7.4 or earlier still reloads twice, one last time.

## [0.7.4] - 2026-12-26

### Added
- **Chords** marks notes you play that aren't part of the chord it finds: they turn orange, with a
  "Not in C" note under the result.

### Changed
- The piano chord diagram shows the whole chord, not just the triad: G7 is G B D F. It draws only the
  octaves the chord uses.
- **Chords** opens on the instrument picked under **Songs → Chord diagrams** in your preferences, and
  has its own icon.
- The piano in **Chords** has two octaves, so wide chords fit.
- **Tuner** has a tuning fork icon, on the song page and in concert mode.
- On phones, the library and setlists show each song as a compact row: title, artist, key,
  length and tempo, with the actions at the right.
- On phones, the song page and the song form use the full width instead of a card frame, and the
  chart starts higher up.
- On phones, the ChordPro toolbar is one row you swipe sideways.
- On phones, the login page shows the sign-in card above the feature list.
- A line of only chords shows its bars and repeat count, such as `| (x4)`, in the chord row instead of
  on a lyric row below it.

### Fixed
- The piano in **Chords** names inversions from the lowest key pressed: E G C is C/E.
- On phones, a song opened from far down the library starts at the top, and going back returns to
  where you were in the list.
- On touch screens, the search field, sort, filter and view buttons in the library are the same height.
- On touch screens, **Flash** and **Click** in the concert menu no longer look lit right after you turn
  them off.
- Text with Ultimate Guitar's own markup puts its chords in the lyric lines instead of in tab blocks.
- Scandinavian and German chord sheets, where B is written H, import with their chords: Hm becomes Bm.
- Pasted chord-only lines keep their bars and repeat counts, and `[Bridge] (x2)` is read as a section.

## [0.7.3] - 2026-12-25

### Changed
- **One blue.** Band pages had their own darker blue. The whole app now uses the logo's blue, with a
  lighter version in dark mode, so links, chords and tags on band pages are easier to read there. In
  stage mode, band pages now use yellow like the rest of the app.
- **One font.** Text now uses the bundled Inter font on every device, instead of whatever font the
  phone or computer has. Chord sheets keep their own font.
- The count-in is always one full bar at the song's tempo, counting up: 1-2-3-4 in 4/4. Fast songs no
  longer get two bars, and songs without a BPM count up too, one beat a second, instead of 3-2-1.
- The count-in no longer covers the chart. The number sits at the foot of the screen, or beside
  the chart where there's room, so you can read the first lines while it counts.

### Fixed
- YouTube, Vimeo, Spotify and SoundCloud players show again on song pages and shared press kits. The
  app's own security policy blocked them.
- If a setlist's leader has no screen open, someone else can take the lead.
- **Deleting a song no longer throws away its recordings.** Recordings, comments, PDFs, notes, edit
  history and members' capos now wait in the trash with the song and come back when it's restored.
  They used to be gone for good the moment the song was deleted.
- A recording, PDF or picture deleted at the very moment someone opened it could stop the whole server.
- Deleting a band also removes its recordings, PDFs and pictures from the server's disk.
- Following or leading a setlist on a poor connection could end in "Too many open sessions for this
  setlist": connections given up on while opening were never forgotten by the server.
- Going back to Solo right after tapping Lead could put you in Follow, or leave the band with a
  leader who had left.
- Cancelling an offline save just as it finished left its files on the device, taking up space
  without being listed.
- Band Settings showed no logo as the current one, even right after choosing it.
- Chord diagrams that showed wrong notes: C#7, C#maj7, D#maj7, C#6, Esus2 and Gsus2 on guitar, and
  F#m, D#maj7, A6, Am6, Asus2, Bsus2 and Bsus4 on ukulele (also under their flat names).
- The piano diagram showed CM and CM7 as minor, left out the third in chords such as Cm7b5 and C7#5,
  and had nothing for chords written with ♭.
- Chords written with ♭ or ♯ signs transposed to names that don't exist.
- Chord suggestions while writing a song know flats: typing Bb finds Bb, Bbm and so on, and the
  chords for keys such as F and Gm are written with Bb instead of A#.
- Sections written the short way in ChordPro files from other apps, such as {soc} and {eoc}, are
  shown as sections instead of as text. Tabs with a name, {start_of_tab: Solo}, are shown as tabs.
- Editing a tab in a song with several could change the wrong one, or none.
- Songs of an hour or more no longer lose their duration when edited.
- Moving a song to another songlist on its edit page showed it in both until the page was reloaded.
- A song could show the notes of the song before it, in concert mode without a connection for one.
- Recordings and PDFs of one song could show up on the next one opened.
- Logging out, or renaming or deleting a PDF, says so when it doesn't work.
- "Next" in concert mode showed the key of a transposed song in H untransposed.
- **Disabling a rider's public link** now really turns it off. It said "Public link disabled" while the
  page stayed open to anyone with the link. If you turned one off earlier, do it once more.
- Bandmates no longer undo each other's changes. Adding a song to a setlist or songlist, editing a
  song, or deleting a setlist, songlist or rider used to put back your copy of everything else in it.
- Importing a setlist or songlist file into an existing one keeps every song and note, not just the last.
- Press kits: adding a video, picture or date no longer brings back the text from before your last
  edit.
- Text typed just before leaving a press kit or rider is saved, and so are rider notes you clear.
- Adding a song from another band works again, from the library and by dragging it.
- Restoring from the trash: press kits show up straight away, gigs keep their tour, setlist, rider and
  press kit, songs keep their date, length and scroll speed, and files come back even when whoever
  uploaded them has left.
- Restoring an old version of a song keeps the version you replaced in its history, and the first edit
  of an older song keeps the original.
- Concert mode always opens with the band's latest setlist, looks for changes at each song when playing
  together, and stays on the song you're playing if the list changes.
- Followers reconnect by themselves after the server has been restarted.
- Pages show what bandmates have changed when you come back to the app after a while.
- The check for storage space on recordings and files counts what the band already uses.
- When the server can't be reached, messages say so in your language instead of "Failed to fetch".
- The key and capo buttons stay inside the song card on small phones.
- Gigs: a date field no longer goes blank while you type the year, editing a gig keeps what a bandmate
  changed on it meanwhile, and opening another gig asks before throwing away what you typed.
- Recorder: iPhone voice memos and other .m4a files can be uploaded. Closing the recorder or going to
  another song while recording saves the take instead of losing it, and closing the tab asks first.
  Renames, deletes and comments that don't go through now say so.
- Notes on lyrics: writing one before the old ones have loaded no longer erases them, quick edits are
  saved in order, and hidden notes stay hidden.
- Stage plots: tapping an item selects it without moving it, dragging doesn't make it jump, and the
  names in the input list can be read on a phone.
- **Export as ZIP** keeps everything when setlists, songlists, riders, press kits or bands share a name:
  one used to replace the other. The export now stops with a message if something can't be loaded, rather
  than leaving it out, and importing brings back items that share a name. Make a new export if you rely
  on an old one.
- A band name or bio typed just before leaving the settings is saved, and printing a setlist uses the
  band's latest version.
- Leaving a band and removing a bandmate ask first, and a band you leave goes away at once.
- Pasting a word or a line into a chart leaves the cursor where it was, and can be undone.

### Security
- A malformed setlist address from a signed-in member, or a moment without the database, could stop the
  whole server. It now answers with an error and carries on.
- Downloads that are broken off (closing a picture, skipping in a recording) no longer leave the file open
  on the server, which could in time make it refuse new requests.
- A shared press kit no longer sends the video and pre-save links you left unticked, or the ids of the
  gigs picked for it. The page never showed them, but they were in the data behind it.
- Someone removed from a band stops receiving a setlist session they had open, within half a minute.
- An invite link from an admin stops working when that person is no longer an admin.
- Deleting a band or an account also deletes the files in its trash from the server's disk.
- Notes on a song always carry the name of the account that wrote them.
- Sign-in attempts from one IPv6 network are counted together, upload forms and calendar feeds are
  stricter about odd input, and malformed requests no longer end up in the server log.
- Building the Docker image yourself no longer copies `.env` and the `data` folder into the build.

## [0.7.2] - 2026-12-24

### Added
- **Count in the band.** Whoever leads a setlist in concert mode gets a **Count in** button (or press
  **C**). Every screen shows one huge number per beat at the song's tempo, and autoscroll starts for
  everyone on the downbeat. Songs without a BPM get a 3-2-1 countdown. Playing alone, it's in the
  quick menu. If the count-in can't reach the server in time, it's called off with a message, so
  the leader never counts alone.
- **Autoscroll in sync.** Followers' charts scroll with the leader's, at the same place in the song on
  any screen or text size, through pauses, rewinds and speed changes. Followers who use pages have
  them turned.

### Changed
- **Key** on the song page now changes the song for the whole band, instead of only for you. Personal
  transposes saved before no longer apply: everyone sees the band's key.
- The capo is now your own. **My capo** on the song page shows the chord shapes you play with a capo on
  that fret, there and in concert mode, and changes nothing for your bandmates. It used to be a label
  shared by the band that left the chords as they were.
- A capo already set on a song stays as a **Capo note** beside its title and still doesn't change any
  chords. You can edit it in the song form.
- In a setlist session, the beat flash and click count their bars from the last count-in.

### Fixed
- Followers see where the leader is as soon as someone picks **Lead**, not only once they move on.
- A leader whose connection drops for a moment gets the lead back by itself.
- The shared beat is closer together on slow or uneven mobile connections.

## [0.7.1] - 2026-12-23

### Changed
- Messages such as "Song moved to band trash" now appear at the top of the screen, with a green tick
  or a red warning sign and a close button. Errors stay for eight seconds instead of four, and
  touching the page no longer makes them vanish.

### Fixed
- Several messages at once no longer cover each other, so an error can't hide behind a success.
- The message after you delete something stays when the page changes. It used to disappear within a
  second.
- Rename and "Are you sure?" boxes no longer close by themselves after 20 or 30 seconds, which threw
  away what you had typed. **Escape** cancels them, and pressing delete twice no longer opens two.
- The server starts again after the first admin changes their email while `ADMIN_EMAIL` still has the
  old address. `ADMIN_EMAIL` and `ADMIN_PASSWORD` now only create an account when the server has no
  admin yet.
- On the profile page, the **Chord diagrams** and **Chord names** buttons line up: both sit under
  their text, as does **Beat one colour**.

## [0.7.0] - 2026-12-22

### Changed
- **Reorder songs** is now a button at the top of a setlist. **Print** took its place in the **⋯**
  menu.
- **New press kit** and **New rider** are now the blue main buttons on their pages, instead of
  **Share**.

### Fixed
- On phones, the **⋯** menu at the top of a page no longer runs off the right edge of the screen.

## [0.6.9] - 2026-12-22

### Added
- **Offline.** Press **Offline** on a setlist, a songlist or a gig to save it on your phone, tablet
  or computer: charts, your keys, notes, PDFs and recordings. The button shows the progress and
  turns green once everything is there. Tech riders and press kits have the button too, and a gig
  brings its own along. Saved gigs open without a connection and, when the signal
  is there but weak, without the wait. They update themselves whenever you're online. Your profile
  lists what is saved and how much space it takes, with a switch to leave out recordings. Before,
  only the last 100 things you had opened were kept, for a day, and never recordings.

### Changed
- **Download ZIP** on press kits and technical riders moved into the **⋯** menu, to make room for
  Offline.
- **"Add song" in the Library is now "New song"**, on the button and on the page it opens, in all
  languages. It creates a song, while "Add songs" in songlists and setlists puts existing songs in
  the list.
- **"Add gig" on the Gigs page is now "New gig"** for the same reason, matching the form it opens.

### Fixed
- **Press kits fit on phones and tablets.** A long gig name under Tour dates made the whole page wider
  than the screen. Names now wrap onto a second line instead.
- **Logging out clears what the browser had kept.** Recently opened songs and gigs stayed in the
  browser's cache for up to a day after logging out.

## [0.6.8] - 2026-12-21

### Added
- **New press kit and New rider buttons** in the press kit and technical rider page headers (they
  were only reachable from the + in the sidebar after the round add button went away).

### Removed
- **Choosing an icon** for songlists, setlists, technical riders and press kits. All of them now
  show the standard icon for their kind (folder, setlist, clipboard, newspaper), in the sidebar, the
  page header and on shared rider and press kit pages; emojis picked earlier are no longer shown.
  Tours keep their icons.

### Changed
- **User guide and README screenshots** retaken.

## [0.6.7] - 2026-12-21

### Fixed
- **Concert mode: the next-song cue sits at the foot of the screen.** Scrolling through a song
  shorter than the screen, "next 4/10" now stays at the bottom instead of right under the last line.
- **Concert mode columns fill one at a time.** On a wide screen, a song that fits on one page now
  fills the first column before starting the next, like a printed sheet, instead of being shared
  out evenly (which split verses at odd places). It uses only as many columns as it needs,
  centred, and a song that fits in one column is shown as one.

## [0.6.6] - 2026-12-21

### Changed
- **One page header everywhere.** Song lists, setlists, gigs, the song page, add/edit song, tech
  rider, press kit, band settings, members and profile now share the same header: an icon tile,
  the title in plain text colour, a short grey subtitle and the page's buttons on the right (under
  the title on a phone, where secondary buttons shrink to icons). Less-used actions such as Import,
  Download, Reorder and Delete moved into a **⋯** menu.
- **Four kinds of buttons.** Main actions are a flat blue button (no gradient), the rest are
  outlined grey buttons, quiet text buttons or red Delete; band pages no longer tint titles and
  secondary buttons blue. The instrument switch on the song page uses the same rounded switch as
  the other toggles, and the song tools row has the same corners and borders as the other buttons.
- **The round add button is gone.** Add song, Add gig and the other main actions are now the blue
  button in each page's header; new lists are still made from the + in the sidebar.
- **Concert is the same teal button everywhere.** The song page's Concert button now looks like
  the one on setlists (white with a teal border and a filled play icon), and the setlist header
  keeps it as its main button.
- The song page's coloured Edit / Update from file / Download / Delete row is replaced by Edit and
  a ⋯ menu in the header. The gigs page is titled "Gigs" (or the tour's name), and the members
  page "Members".
- **User guide and README screenshots** retaken for the new headers and buttons.

### Fixed
- **Readable filled buttons in dark and stage mode.** Save, Create invite link, Export and other
  filled blue buttons had dark text on dark blue in dark mode; they now have white text.
- **Song page actions in dark mode.** "Update from file" and "Edit" were close to invisible on the
  dark background; they now use brighter colours there.
- **Gig calendar on phones** no longer breaks the weekday names in half ("MO / N").

## [0.6.5] - 2026-12-21

### Changed
- **Settings and tools in one row on the song page.** The key and capo controls, the tools and
  Concert now share one row of square buttons with their names written underneath, instead of
  separate Settings and Tools rows of round pills. Key and capo are − / + steppers that show
  just the value (a moved key shows its offset, e.g. "A +2"), and once you've moved the key its
  caption turns into "Original (G)" to take you back. The tools are evenly spaced, a dot marks
  ones that already have notes, takes or files, and Concert is the filled button at the end (a
  wide button under the tools on a phone). Playback has a headphones icon instead of the same
  play icon as Concert.
- **New tool names: Files (was Attachments), Chords (was Chord finder) and Tempo (was Metronome).**
  Files and Chords are renamed everywhere: the song page, library filters, song badges, the trash,
  the storage breakdown and the user guide.
- **User guide and README** updated for the new row, with new song page screenshots.

## [0.6.4] - 2026-12-20

### Changed
- **New README screenshots.** The library, song page (light and dark) and press kit shots are
  retaken from the demo band, so they show the current interface with a full sample library.
- **Dev test host comes from `.env.local`.** `npm run dev:demo` and the Vite config no longer
  name a specific host. Set `VITE_DEV_ORIGIN` (and `VITE_DEV_HOST` for an editor proxy) in a
  gitignored `.env.local` instead; a value set in the shell still wins.

### Fixed
- **Dark-mode shot in the user guide.** The screenshot script used the wrong theme setting, so
  the guide's dark song page came out light. It is now dark.

## [0.6.3] - 2026-12-20

### Changed
- **Faster first load.** A first visit now downloads about 213 kB instead of 1,338 kB. Only your
  own language is loaded (the others come when you switch), the user guide loads only its current
  language, demo data is left out of normal builds, and an unused Radix stylesheet is gone. Pages
  look exactly the same.
- **Self-hosted servers compress and cache files.** The built app is sent gzipped, files under
  `/assets` and `/fonts` are cached for a year, and `index.html` and the service worker are always
  checked for updates.
- **Set breaks use an hourglass icon.** The add-break button, break rows in setlists and the
  break cues in concert mode showed a coffee cup, which looked like a tip button. They now show an
  hourglass. The user guide says so in all six languages.

## [0.6.2] - 2026-12-20

### Changed
- **More room between lines in concert mode.** Each chord + lyric pair now has a gap above it
  that grows with the text size, so a row of chords clearly belongs to the lyric under it.

## [0.6.1] - 2026-12-20

### Removed
- **Old hand-drawn notes no longer show.** Drawings made before typed notes replaced them are hidden
  on the song page and in concert mode, and the "Clear drawings" button is gone. They stay in the
  database, so nothing is lost. Song badges and the "Has notes" filter now count typed notes only.
  Stage plot drawings on riders are not affected.
- Unused design prompt packs in `.github/prompts`.

## [0.6.0] - 2026-12-20

### Added
- **Import data on the profile page.** Next to Export as ZIP, Import data reads a Gigboy export
  back in. Each band in the file goes into a new band or one you already have, with its songs,
  song lists, setlists (breaks and notes too), technical riders, press kits and their images,
  tours, gigs, rehearsals and recordings, linked to each other again. Items the band already has
  (same name, or same title and artist for songs) are skipped, so importing twice is safe.
  Exports now also hold a `band.json` per band with every song field (composer, tags, language,
  length…), and `gigs.json` records each gig's kind, songs and song lists.

### Changed
- **Help pages brought up to date.** The user guide covers columns, the Scroll speed and
  Text size steppers in the concert menu, autoscroll starting at once, Music by / Lyrics by and
  the pulsing tempo badge, in all six languages, with fresh screenshots.
- **Tempo badges pulse like the Concert Mode beat.** The dot and ring on a BPM badge now light
  right on the beat and fade quickly, beat one of the bar stronger and in its own colour (amber, red
  on stage), and above 180 BPM only beat one pulses. Badges with the same tempo beat together.
- **Concert mode uses the whole screen on desktop.** In page mode on a wide screen, the chart
  now flows into columns, like a printed chord sheet, so most songs fit on one page with no page
  turns. Each column is as wide as the song's longest line, and the columns sit evenly spread
  across the screen; a bigger text size gives fewer columns. With one column (phones, scrolling,
  a narrow window) the chart is centred instead of hugging the left edge. Lines stay
  left-aligned throughout, so chords keep sitting over their syllables. Columns can be turned off
  under Columns in the concert menu, which shows that switch only where columns fit.
- **Music by and Lyrics by instead of Author** ([#61](https://github.com/blindpassasjer/gigboy/issues/61)).
  A song now has separate composer and lyricist fields. Existing songs keep their Author in both.
  ChordPro export writes the standard `{composer}` and `{lyricist}` directives, and import reads
  them, `{meta: composer …}`, "Music by:" / "Lyrics by:" lines and old `{author}` files.

### Fixed
- **The installed app no longer caches the server clock.** Builds were made from a stale, compiled
  copy of the Vite config that Vite loads before the real one, so newer settings such as keeping
  `/api/time` out of the offline cache never took effect. The stale copy is gone.

### Removed
- **Dead code clean-up.** About 1,800 lines of CSS no page uses, four unused translation strings,
  an unused server type, and the Capacitor packages and config (there is no Android project).

### Security
- **Dev and build tools updated:** Vitest 4.1.12, and the Capacitor CLI is gone (see Removed),
  which clears the open Dependabot alerts for `tar`, `tinypool`, `glob`, `minimatch` and Vitest.
  None of these shipped in the app itself.
- **Tighter checks from a code scan.** Media and presave links only count as YouTube, Spotify and
  so on when the host really is that site (not `evilyoutube.com`), and video ids must look like ids.
  A `?bandId=` in a song link must look like a band id, so it can't steer the page's requests to
  other API paths. Stored file paths are checked against the resolved storage folder, and a bad
  key no longer ends up in the server log. The Docker workflow pins its third-party actions to commits.

## [0.5.9] - 2026-12-19

### Changed
- **Tidier profile page on desktop.** Name and username sit side by side, Preferences uses two
  columns (Songs, Concert mode), the short cards share a row, Log out moves beside your name and
  the Save buttons match the fields' height.

## [0.5.8] - 2026-12-18

### Security
- **Password needed to change your email or delete your account.** Profile asks for your current
  password, so someone using a computer you left signed in can't lock you out or delete your
  data.
- **The Docker container no longer runs as root.** It hands the attachments folder to the `node`
  user on start (files from older versions included) and runs as that user.
- **Sessions are stored as hashes.** The database keeps only a hash of each sign-in token, so a
  copy of it can't be used to sign in. Everyone stays signed in through the upgrade.
- **Writes from other sites are refused.** API changes from another site, including a sibling
  subdomain, get a 403.
- The server warns at start-up when `PUBLIC_ORIGIN` is HTTPS but `COOKIE_SECURE` isn't on.

### Fixed
- **No more "Too many requests" from just using the app.** Only sign-in and other password checks
  are rate-limited, not every page load, so a whole band on one Wi-Fi is fine.
- **Deleting your own account** also removes the files of bands you own, and the only admin can't
  delete their account.
- **Attachment and image names with letters like å, é or 歌** are saved and downloaded correctly.
- Only the author can edit a recording comment (editors can still delete it), and edits are held
  to the same 2,000-character limit.

## [0.5.7] - 2026-12-18

### Security
- **Removed members can't rejoin with an old invite link.** Removing someone from a band now
  closes all of the band's open invite links (make a new one for the next person), and leaving a
  band closes the leaver's own links. A link also stops working once the person who made it is no
  longer in the band.
- **Only web links in songs and press kits.** A song's playback link and a press kit's video and
  pre-save links must be `http(s)` links; a `javascript:` link disguised with a YouTube or Spotify
  address is refused by the server and never shown as a link.
- **Stricter Content Security Policy.** Inline scripts are now allowed only by hash, so injected
  markup or a `javascript:` link can't run script on the app's origin.
- Band names with `$` sequences no longer garble a shared press kit's link preview.

### Fixed
- **Nothing hides behind the Previous / Next buttons.** In concert mode's page view, each page now
  ends above the floating buttons, so the last lines aren't covered. Buttons that can't be used
  are greyed out but solid, instead of see-through over the lyrics.
- **No white glare on dark and stage themes.** The concert Stop button and the tab Play button
  follow the theme; Stop stays round on phones.

### Changed
- **Tidier Preferences.** Each option is a row with its description on the left and the control
  on the right, on/off options are switches, and "Same as other beats" looks different from blue.
- **Text size in the concert menu** is a stepper that shows the size, like chord size.
- **The concert menu no longer covers the song header.** When the menu opens, the song slides
  down with the top bar, so the title, page count and Stop stay visible.
- **Flash and Click say On or Off** in the concert menu, not just by colour.
- **Wide tabs show they scroll.** A soft shadow appears on a side with more tab to see.

## [0.5.6] - 2026-12-18

### Changed
- **Autoscroll starts right away.** In concert mode the chart now moves the moment you press play,
  with no countdown first. It starts a little slower than the music, so the line being played
  begins at the top of the screen and drifts down to a third of the way, and the song still
  finishes scrolling at the same time as before.

### Added
- **Scroll speed in the concert menu.** With autoscroll on, the menu (cog, two-finger tap, M or
  right-click) has a **Scroll speed** control: minus and plus make the song 10% slower or faster,
  shown as the time it takes to scroll through. Editors can save it for the band from the bar at
  the bottom.

## [0.5.5] - 2026-12-18

### Added
- **Practise with recordings.** Drag across a take's waveform to loop that section, or press
  **Loop** to repeat 8 seconds from the playhead. Play at 50%, 75% or 90% speed without the
  pitch changing. Each timed comment has a loop button to repeat that bit.
- **Who can make it.** Every band member, viewers too, can answer **Yes**, **Maybe** or **No** for
  each upcoming gig and rehearsal, right on its card. Everyone's answers show underneath with a
  count of who's in and who hasn't answered, and the list view shows the counts on each row.
  Answers lock once the gig has started; cancelled gigs don't ask.
- **Breaks in setlists.** Add a break between sets with the cup button at the top of a setlist, or
  after any song in reorder mode. A break has a length (15 minutes to start with) and an optional
  name such as "Encore". Each set shows its own running time, and the printed sheet lists the sets
  under their own headings. In concert mode the end of a set leads to a break screen with a
  countdown and the song the next set opens with.
- **Rehearsals on the calendar.** Pick **Rehearsal** at the top of the gig form to add one. A
  rehearsal has a time, a place, a setlist, the songs to work on and any song lists, and notes.
  It shows in green on the calendar and as a badge in the cards and list views, and it's in your
  calendar feed (with its songs). Rehearsals are never listed on a press kit.
- **Songs and song lists on gigs.** Gigs and rehearsals can now carry any number of songs and
  song lists on top of their one setlist, and the card links to each. **Add the setlist's songs**
  copies a setlist's songs into the list in one tap.
- **Page-turner pedals in concert mode.** **Page Down** and **Page Up** now turn the page like the
  right and left arrows, so Bluetooth page-turner pedals that send those keys work.

### Changed
- **A new recorder.** One big record button, a live level strip and timer while you record, and
  takes listed newest first as **Take 1**, **Take 2**… with who recorded them. Tap a take to open
  its player, with the waveform, comment pins, 5-second skips, loop and speed.
- **Recordings save themselves.** Pressing **Stop** saves the take right away, named after the
  song and the time, with no Save/Discard step. Uploading an audio file saves it the same way.
  Rename or delete a take from the list. If saving fails (no network, storage full), the take
  is kept with **Try saving again** and **Discard**, so it isn't lost.

### Development
- **Browser smoke tests.** `npm run test:e2e` (Playwright) opens the demo build on a desktop and a
  phone screen and checks the library, the song tools, concert mode and the user guide. CI runs it.
- **Dependabot** opens one grouped PR for npm security fixes, and a monthly one for GitHub Actions.
- **Design previews live in the repo** under `previews/` (tuner, metronome);
  `npm run preview:build -- tuner` makes a single shareable HTML file.
- The user guide's screenshots are regenerated, and `scripts/help-screenshots.mjs` runs again.
- `graphify-out/` (49 MB, out of date) is no longer committed.

### Security
- **Dependency updates for published advisories.** Tiptap 3.35 (song notes editor), sharp 0.35
  (band logo thumbnails), Express 4.22.3, DOMPurify, multer, React Router and Capacitor patch
  releases. Node 20.9 or newer is now required to run the server outside Docker (the Docker image
  already uses Node 24).
- **drizzle-orm 0.45** (was 0.36) and drizzle-kit 0.31. No schema or migration changes. Taken
  emails and usernames are still reported as such: unique-constraint errors are now read through
  drizzle's new query error wrapper.

## [0.5.4] - 2026-12-18

### Added
- **The tuner in concert mode.** A **Tuner** button in the concert-mode menu opens the tuner over
  the chart, without leaving the song. Tap outside it, press ✕ or **Esc** to close it.

### Changed
- **A new metronome.** The song metronome now has a big pad for each beat of the bar that
  lights as it plays, a large tempo you can tap to type, and a ruler you slide to change it.
  New: **Tap** tempo, clicks per beat (quarters, eighths, triplets or sixteenths), and per-beat
  accents: tap a pad to make that beat accented, normal, soft or silent. The click is now timed
  on the audio clock, so it stays steady when the device is busy.
- **A clearer beat flash in concert mode.** The flash is now a thin band round the screen edge,
  sized to the screen, so a phone's chart stays readable. Each flash fades before the next beat
  at any tempo, and above 180 BPM only beat one flashes. In the stage theme the default beat-one
  colour is red, so it no longer looks like the other (yellow) beats.
- **The concert-mode beat flash is off by default.** Turn it on with **Flash** in the quick menu;
  the choice is remembered on that device.

## [0.5.3] - 2026-12-17

### Changed
- **The tuner starts listening as soon as you open it.** No extra **Start tuner** press after
  opening the tuner from a song; **Stop tuner** still turns the microphone off.

## [0.5.2] - 2026-12-17

### Added
- **A headstock tuner.** The tuner shows your instrument's headstock with
  a peg for each string. With **Auto** on it finds the string you play; tap a peg to tune that
  string yourself and hear its note. The note slides along a dial and turns green when it's in
  tune, a short chime plays (the bell turns it off), and in manual mode it moves on to the next
  string. New tunings: drop D, half and full step down, drop C, DADGAD, open G, D and E;
  drop D, half step down and 5-string for bass; low G, baritone and D tuning for ukulele.

## [0.5.1] - 2026-12-16

### Added
- **One concert mode menu, also on desktop.** The view settings (pages/scroll, chords/lyrics,
  chord size, setlist sync) moved from the cog's popover into the quick menu, below the stage
  actions. The cog, a two-finger tap, the M key and a right-click on the chart all open it.
  The text size buttons left the bottom bar; they're in the menu.
- **Skip the autoscroll countdown.** While autoscroll counts down at the top of a song, tapping
  the autoscroll button or the chart starts scrolling right away instead of pausing.

## [0.5.0] - 2026-12-15

### Added
- **`scripts/backup.sh` for self-hosters.** One command backs up the database and the attachment
  files into a timestamped folder (`KEEP=N` prunes old ones), and `restore` puts them back. A
  failed run never leaves a half-written backup. See SELFHOSTING.md.
- **Interface translations, starting with Brazilian Portuguese.** Pick a language under
  Profile → Language; otherwise the browser's language is used, falling back to English. See
  docs/TRANSLATING.md to add a language.
- **Norwegian (bokmål), Danish, Spanish and Italian interface translations.** Browsers set to
  `no` or `nn` get the bokmål translation.
- **The whole interface is now translated.** Songs, setlists, concert mode, chord and tab tools,
  band pages, gigs, riders and stage plots, press kits, the public pages, admin, invites, error
  messages and confirm dialogs all follow your language, and so does the user guide. Dates and
  times use the app language instead of the browser's.
- **Your interface language is saved to your account.** Pick it once under Profile → Language and
  it is applied wherever you sign in. Adds a nullable `language` column to `users` (migration 0018).
- **Import Songbook Pro backups.** The Library's upload button takes a `.sbpbackup` file. Songs come
  in with their key, transpose and length; sets become setlists, with any per-set transpose
  added as a song note; and PDF songs are created with the PDF attached.
- **The tuner tells you when each string is tuned.** Pick guitar, bass, ukulele or chromatic; the
  string you're playing lights up, and once you hold it in tune for a moment the tuner turns green
  with a "Tuned!" cue and ticks that string off. The tuner's text is translated.
- **New bandmates can sign up straight from a band invite link** (#10, ported from AThomsen's fork).
  An admin decides per band, on the new Admin → Bands tab, who may create links that allow new
  accounts: nobody (the default), the owner, or the owner and editors. Such a link creates the
  account, joins the band and signs the person in, in one step. Band invite links can now last
  1 to 365 days, and new accounts and band members record who invited them. Adds migration 0019.
- **QR code for invite links** (ported from AThomsen's fork). The band and admin invite links get a
  QR button, so a bandmate can scan the link from your screen.
- **Set a song's band transpose on the song form** (ported from AThomsen's fork). −/+ buttons next to
  the Key field set the transpose everyone in the band sees unless they've set their own.

- **Concert mode, much expanded** (ported from AThomsen's fork). Pages turn sideways with a page
  number, and you can swipe between pages and songs. A two-finger tap (or **M**) opens a quick-actions
  menu with song skipping, autoscroll, edit song, beat flash and metronome click, and text size. The
  cog offers Pages, Scroll or Autoscroll, Lyrics-only or Chords-only views, and a separate chord size.
  The end of each song shows a cue for the next one. The metronome and beat flash are timed on the
  audio clock and stay on the same beat across a lead/follow session, and followers stay on the
  leader's page across screen and text sizes.
- **New autoscroll** (ported from AThomsen's fork). A round button that you hold to slide the speed,
  hand-scrolling while it plays, a speed saved per song for the whole band, reading ahead so the
  current line sits a third down the screen, and `{hold: 16 bars}` markers that hold the scrolling
  still.
- **Preferences on the Profile page** (ported from AThomsen's fork), saved to your account: chord
  diagram instrument (or none), letter or solfège chord names, beat-one colour, tap to turn pages,
  and the Previous / Next buttons. The chord diagram and chord name toggles move here from the song
  page. Adds migrations 0020 (`users.preferences`), 0021 (`songs.scroll_seconds`) and 0022
  (`setlist_sessions.line_id`).

### Fixed
- **Editing a song no longer drops its capo, band transpose or secondary languages**
  (ported from AThomsen's fork).
- **The metronome and tab playback stay audible on an iPhone in silent mode** (ported from
  AThomsen's fork).
- **German "H" is accepted as a song key**, and the song form flags a key it can't read
  (ported from AThomsen's fork).
- **Ctrl+Z undoes text inserted by the song editor's toolbar buttons** (ported from AThomsen's fork).
- **Brazilian Portuguese wording.** "Kit de imprensa" and "lista de canais" are now used
  consistently, and the footer tagline reads naturally again.
- **The tuner no longer jumps around.** Readings are smoothed and stray spikes and noise are
  ignored, the in-tune state no longer flickers at the edge, and low bass notes read accurately.

### Changed
- **bcrypt 6 and ESLint 10** (ported from AThomsen's fork). bcrypt 6 drops a dependency on a
  vulnerable `tar`; ESLint moves to the flat config in `eslint.config.js`.

## [0.4.0] - 2026-10-20

### Added
- **New logo: a setlist sheet headed GIG.** It is the favicon, app icon and PWA icons, and appears
  on the login page, the invite and username-setup cards, the 404 and offline pages, the help
  header, the public press-kit and rider pages, and next to the footer tagline. A 1280×640
  `docs/social-preview.png` is included for GitHub's social preview setting.
- **"Has" and "Length" filters on song lists.** Filter by songs that have tabs, recordings,
  notes or attachments, and by length (short, medium, long).

- **Typed notes can be moved and resized.** Drag a note, or its grip while typing, to move it, and
  use the corner handle to set its width and height. Both work while typing and afterwards, and
  the size is saved with the note.

### Fixed
- **Double-clicking the sidebar edge now fits the band name too.** It previously only measured the
  song, setlist and press-kit names, so a cut-off band name in the band picker was ignored.
- The offline page said "Folio" instead of GIGBOY.
- **Pasted songs recognize many more chords.** Extended and altered chords (`G7sus4`, `Gm7b5`, `C7#9`,
  `A7(b9)`, `C6/9`), Unicode symbols (`F♯m`, `B♭`, `C°`) and `N.C.` are now picked up, and a chord row
  no longer swallows a following chord row or section label as its lyrics.

### Changed
- **Topbar:** the logo icon sits next to a smaller GIGBOY wordmark, and on phones up to 420px wide
  only the icon shows. The sidebar toggle is now a hamburger, and when the sidebar is open it uses
  the text colour instead of a tinted box, so it stays bright in the dark themes.
- The second G in the GIGBOY wordmark now faces the normal direction instead of being mirrored.
- PWA icons are rendered from the logo SVGs (no font needed), so link previews use the real logo
  instead of a fallback-font render. `scripts/generate-pwa-icons.mjs` does this.
- Inactive filter chips have a white background.
- The "Add to" button on the song page no longer has a filled background.

### Removed
- **Hand-drawn notes can no longer be created.** Typed notes replace them. Existing drawings
  still show on the song and can be removed with "Clear drawings" in the Notes panel.

## [0.3.2] - 2026-10-11

### Added
- **Quick filters on song lists.** A row under the search box shows your active filters as
  removable chips, plus one-tap chips for artists. The chips start with the artists you
  filter or search for most, then the artists of your most recently added songs, then the
  artists with the most songs. Usage is remembered per list on this device.

### Changed
- On phones and portrait tablets, the title card on song lists, setlists, press kits, tech
  riders and stage plots scrolls away with the page. Only the search row (on song lists) and
  the top bar stay pinned, leaving more room for songs.
- The Filters and Sort buttons on song lists are icon-only (Filters shows a count while
  active), and search fields in the library, gigs and "add songs" pickers have a clear (×)
  button.
- The top bar's "Buy me a coffee" button and the gigs page's RSS feed button are now
  icon-only, like the other top bar buttons (they keep their tooltips and screen-reader
  labels).
- The admin shield icon is gone from the top bar. Admins now find **Invites** and **Users**
  in an Administration card on their profile page; other accounts never see it.

### Fixed
- In the live demo on narrow screens, the top bar no longer scrolls away after about one
  screen of scrolling.

## [0.3.1] - 2026-10-07

### Added
- **User guide.** A help page at `/help` (the `?` in the top bar) with eight task-based
  articles and screenshots: getting started, songs, practice tools, setlists, concert
  mode, bands and gigs, press kits and riders, and your account and data. The articles are
  Markdown in `src/help/content`; `scripts/help-screenshots.mjs` regenerates the images
  from the demo build.
- Pasting LaCuerda-style sheets with Spanish solfège chords (DO RE MI FA SOL LA SI,
  e.g. `MIm`, `RE4`, `LA(LA7)`, `RE4·DO9·RE4`) now imports them as chords.

### Fixed
- The song page's "Add to" menu no longer opens leftwards underneath the sidebar, and the
  band-switcher dropdown stays inside the sidebar (long band names are truncated).

### Changed
- Play and stop buttons now share one look: a white button with a green (play) or red
  (stop) border and icon that fills in on hover. This covers setlist play, tab and strum
  playback, the recorder, and concert mode's stop button.
- Concert mode's autoscroll button is now a down-pointing play icon instead of play/pause.
- Pasting a song no longer guesses the title and artist from plain lines at the top;
  only labeled metadata (`Artist:`, `Key:`, `Capo:`, ...) is picked up.

## [0.3.0] - 2026-10-06

### Added
- **Gigs and tours.** Each band has a Tours section in the sidebar: an "All gigs" page
  and one page per tour. A gig has a title, date, on-stage / end time, get-in and
  sound-check times, venue and address, a contact person (name, phone, email), notes,
  a status (confirmed, tentative or cancelled), and optionally an attached setlist,
  technical rider and press kit. The gigs page shows a calendar by default (with a
  "+N more" for busy days), or cards, or a list; the choice is remembered. Past gigs
  move into a collapsible Archive. A search box matches title, venue, contact, notes
  and attachment names. Deleting a gig or tour goes to the trash like everything else.
- **Calendar subscription.** Every band member (viewers too) can create a personal,
  private link to the band's gigs and add it to Google, Apple or Outlook calendar. Each
  event carries the schedule, contact and attachment names. The link is tied to the
  member and stops working if they leave the band; "New link" revokes the old one. The
  link uses whatever address the app is opened at. It covers the last 12 months plus
  everything upcoming. Not available in the demo, which has no server.
- **Tour dates on press kits.** In a press kit, tick the gigs to list, a whole tour at
  a time or one by one from the tour's expandable list. The shared page shows an
  "Upcoming dates" list grouped by tour, with only the title, date, venue and address
  of confirmed, upcoming gigs; contacts, schedules and notes are never published.
  The same dates go into the kit's ZIP download as `upcoming-dates.txt`.
- **"Add to" menu on a song** replaces the Songlists button: one dropdown with both
  songlists and setlists, ticking the ones the song is already in. It opens upward
  when there's more room above.
- A **Tabs** badge on songs that contain tablature, in the library, setlists and the
  song page.
- **Sidebar counts**: tours show their number of gigs, technical riders their number of
  inputs (position-only markers aren't counted) and press kits their number of photos.
- **Resizable sidebar** (desktop): drag its edge, double-click to fit the longest name,
  or use the arrow keys on the handle. The width is remembered, and names that are cut
  off show their full text on hover.

### Changed
- "Export everything" now includes each band's gigs and tours (a readable `gigs.txt` and
  a full `gigs.json`), and each press kit's JSON records which gigs it lists. Gigs can't
  be re-imported yet.
- The demo account is much fuller: more songs, songlists, setlists, technical riders with
  proper stage plots, three press kits with pictures, a band logo, and gigs through 2030
  across five yearly tours. Press kit and rider share links now work in the demo too
  (in the same browser).
- The demo account's Scarborough Fair and House of the Rising Sun now include tab
  blocks.
- Press kit text, presave and video inputs use the same background as other
  inputs in the app.
- The song form's tab hint no longer claims beats are numbered.

### Fixed
- A long sidebar can scroll again.
- Playing a tab now follows the song's tempo; it previously ignored tempo changes.
- Opening the app no longer lands on the profile page first; it goes to the
  library (profile only when there are no bands yet).

### Database
- Migration `0017` adds the `tours`, `gigs` and `calendar_feeds` tables and a `gig_ids`
  column on `press_kits`. It runs automatically on startup; nothing existing is changed.

## [0.2.0] - 2026-10-03

### Added
- Strumming patterns: a `{start_of_strum}…{end_of_strum}` block (one bar per
  line, e.g. `D . D U . U D U`) renders as arrows over a beat count, can be
  played back over any chord in the song (with loop and a moving highlight),
  and is authored with the new "Insert Strum" editor (presets, accents, muted
  strokes, multi-bar). Existing blocks are editable from the song form.
- Song lists can be filtered by language, key and BPM. A "Filters" button next to
  the sort dropdown opens chip groups built from what's actually in the list
  (secondary languages count, keys are normalized so `Bb` = `A#` and sorted
  musically, BPM is grouped into Slow/Mid/Upbeat/Fast). Filters combine with the
  search, are remembered per list, and songs missing a key or BPM are hidden
  while those filters are active. The "Add songs" picker has the same filters.

- Songs can have a duration (`3:45`); a setlist's header and its print sheet now show
  the total duration as the sum of its songs' lengths.
- A song's Settings panel has a toggle to show chords as letter names (C D E) or
  solfège (Do Re Mi); the chord diagram popup respects it too, and the choice is
  remembered per song.
- The chord diagram popup now shows the correct alternate-bass fingering for common
  slash chords (e.g. `D/F#`, `G/B`, `C/G`) instead of falling back to the plain chord's
  shape.

- Songs can have a custom language: choosing "Other" in the song form reveals a text
  field (e.g. "Swahili"), shown as typed instead of an uppercased code.

- Concert mode has a settings cog in the song header with toggles for pagination,
  autoscroll, and the BPM pulse, plus the setlist sync mode (Solo / Follow / Lead).
  Autoscroll switches to continuous scrolling with an adjustable speed, a play/pause
  button, tap-to-pause, and manual scrolling takes over. Settings are remembered per device.
- Concert mode has text size controls (70–160%) in the bottom bar.

### Changed
- Concert mode gives the song far more room on phones: the top bar (back link, page
  counter, keyboard hint) is gone, and the song header is a single line
  (`3/8 Title · Artist`, plus capo) with Stop, song list and settings buttons on its right.
  Language, time signature, badges and tags are no longer shown during performance.
- Concert mode's Stop button is now a red stop icon (still tap-twice to confirm).

### Fixed
- Uploading a band logo in Band Settings now shows the new logo (and adds it to
  the logo library) immediately instead of needing a page refresh.
- Band invite links no longer 404. They pointed at `/profile/invites`, a page that
  didn't exist, and nothing in the app accepted band invites. Links now open
  `/band-invite/<id>` with a "Join band" button that adds you to the band and opens it
  (old `/profile/invites?bandInvite=` links keep working).
- A band invite opened by someone without an account (or signed out) is remembered through
  login or account creation, so new users land on the "Join band" page instead of an empty
  app with no library.
- The account-invite page now has an "Already have an account? Sign in" link, and the sign-in
  page explains what to do when opened from a band invite link.
- Pasting a song with no title/artist header no longer mistakes the first line or two
  of lyrics for the title and artist.
- The stage plot editor no longer grows uncomfortably tall on very wide screens
  (e.g. 4K monitors) — its 16:9 stage now caps at a sensible max width instead
  of scaling to fill the whole column.
- The sort dropdown on the song list no longer overlaps its own text in Safari.
- The Download button (song ChordPro export, press kit/rider ZIPs, etc.) no longer
  routes through the OS share sheet on desktop Windows/Edge/Chrome, which supports
  file sharing but made the button look broken — nothing visibly saved unless you
  picked a share target. It's now reserved for actual phones/tablets; desktop always
  saves the file directly.
- The transpose control no longer shows a redundant "(saved)" tag, and its reset
  button now only appears when the song is actually transposed away from its
  original key.
- The tab player now produces sound in production: the Content Security Policy had no
  `worker-src`, so it fell back to `script-src` (no `blob:`), and browsers were silently
  blocking the Worker Tone.js uses to schedule audio. Also stopped building the Web Audio
  sampler outside the Play button's click gesture, which Safari/iOS leave permanently
  suspended.

## [0.1.3] - 2026-09-09

Tooling only. No changes to features or data.

### Internal
- `npm run dev:demo` now binds Vite's port with `strictPort` when a
  `VITE_DEV_ORIGIN` is set, so it always lands on the port a reverse proxy
  forwards to and a second project's `dev:demo` fails loudly instead of
  drifting to a free port. Plain `npm run dev` is unaffected; override with
  `PORT` / `VITE_DEV_ORIGIN`.

## [0.1.2] - 2026-09-08

More design-system work. No changes to features or data.

### Changed
- Text sizes, spacing (gaps, padding, margins), and font weights now run
  through consistent scales instead of ~45 ad-hoc font sizes and ~35
  spacing values. Most elements shift by a pixel or two; the smallest
  labels come up to a 12px floor.
- Small field/section labels are lighter (medium weight) so they read as
  captions rather than competing with their content.
- Destructive actions (delete, remove) now use one consistent red across
  the app.

## [0.1.1] - 2026-09-08

Design system and cleanup pass. No changes to features or data.

### Changed
- Moved the version number under the footer tagline.
- Login page: dropped the animated backdrop decoration (glows, rings,
  sparks, grid); the drifting music notes remain, calmer, and now respect
  `prefers-reduced-motion`.
- Page-header borders unified — list/setlist headers now match the plain
  border used elsewhere instead of an accent-tinted one.
- Small UI labels are no longer set in all caps.
- Buttons are consolidated onto one style vocabulary; non-primary buttons
  no longer carry a faint accent drop-shadow.

### Fixed
- Pill-shaped controls rendered with square corners after a token change
  collided with a Radix Themes variable.

### Internal
- Removed ~1,700 lines of dead CSS and two unused self-hosted webfonts.
- `border-radius` and elevation now run through a small token scale.
- Added a shared `Button` component and folded the ad-hoc button classes
  into it.
- `npm run dev:demo` runs the app against the in-browser demo backend with
  a login screen — no database needed for local UI work.

## [0.1.0] - 2026-09-07

- First tracked version. Introduces a visible version number (footer) and
  this changelog. No functional change to existing features.
