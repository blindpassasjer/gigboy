// The pieces of Gigboy that visitors can try on the page. Nothing is saved.

const el = (id) => document.getElementById(id)
const wrap = (n, size) => ((n % size) + size) % size
const time = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

// ─── Chord sheets ────────────────────────────────────────────────────────────

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

function transpose(chord, by, names) {
  const [, root, rest] = chord.match(/^([A-G]#?)(.*)$/)
  return names[wrap(SHARPS.indexOf(root) + by, 12)] + rest
}

/** Chords on one row and words on the next, padded so that a chord never runs into its neighbour. */
function chordLine(line, chordName = (chord) => chord) {
  let chords = ''
  let words = ''
  for (const [, chord, text] of line.matchAll(/(?:\[([^\]]+)\])?([^[]*)/g)) {
    if (chord) {
      const at = Math.max(words.length, chords ? chords.length + 1 : 0)
      words = words.padEnd(at)
      chords = chords.padEnd(at) + chordName(chord)
    }
    words += text
  }
  return `<b>${chords}</b>\n${words.trimEnd()}`
}

const SONGS = [
  {
    title: 'Amazing Grace', artist: 'Traditional', key: 'G', seconds: 258,
    parts: [
      ['Verse', '[G]Amazing [G7]grace, how [C]sweet the [G]sound', 'That [Em]saved a [D]wretch like [G]me [D]', 'I [G]once was [G7]lost, but [C]now am [G]found', 'Was [Em]blind, but [D]now I [G]see'],
      ['Verse', "'Twas [G]grace that [G7]taught my [C]heart to [G]fear", 'And [Em]grace my [D]fears re[G]lieved [D]', 'How [G]precious [G7]did that [C]grace ap[G]pear', 'The [Em]hour I [D]first be[G]lieved'],
    ],
  },
  {
    title: 'Scarborough Fair', artist: 'Traditional', key: 'Dm', seconds: 195,
    parts: [
      ['Verse', 'Are you [Dm]going to [C]Scarborough [Dm]Fair?', '[C]Parsley, [Dm]sage, rose[F]mary and [Dm]thyme', '[Dm]Remember [C]me to [Dm]one who lives [Am]there', '[C]She once [Dm]was a [Am]true love of [Dm]mine'],
      ['Verse', 'Tell her to [Dm]make me a [C]cambric [Dm]shirt', '[C]Parsley, [Dm]sage, rose[F]mary and [Dm]thyme', '[Dm]Without no [C]seam nor [Dm]needlework [Am]', "[C]Then she'll [Dm]be a [Am]true love of [Dm]mine"],
    ],
  },
  {
    title: 'House of the Rising Sun', artist: 'Traditional', key: 'Am', seconds: 271,
    parts: [
      ['Verse', 'There [Am]is a [C]house in [D]New Or[F]leans', 'They [Am]call the [C]Rising [E7]Sun', "And it's [Am]been the [C]ruin of [D]many a poor [F]boy", "And [Am]God I [E7]know I'm [Am]one"],
      ['Chorus', 'My [Am]mother was a [C]tailor', 'She [D]sewed my new blue [F]jeans', "My [Am]father was a [C]gamblin' man", 'Down [Am]in New Or[E7]leans [Am]'],
    ],
  },
  {
    title: 'Auld Lang Syne', artist: 'Robert Burns', key: 'D', seconds: 143,
    parts: [
      ['Verse', 'Should [D]auld ac[G]quaintance [D]be for[A]got', 'And [D]never [G]brought to [A]mind [D]', 'Should [D]auld ac[G]quaintance [D]be for[A]got', 'And [D]days of [A]auld lang [D]syne'],
      ['Chorus', 'For [D]auld lang [G]syne, my [D]dear', 'For [A]auld lang [D]syne', "We'll [D]take a cup of [G]kindness [D]yet", 'For [A]auld lang [D]syne'],
    ],
  },
]

// The key changer
{
  const lines = SONGS[0].parts[0].slice(1)
  const home = SHARPS.indexOf('G')
  let shift = 0
  const draw = () => {
    const names = ['F', 'Bb', 'Eb', 'Ab', 'Db'].includes(FLATS[wrap(home + shift, 12)]) ? FLATS : SHARPS
    const name = (chord) => transpose(chord, shift, names)
    el('src').innerHTML = lines.map((line) => line.replace(/\[([^\]]+)\]/g, (_, chord) => `<b>[${name(chord)}]</b>`)).join('\n')
    el('key').textContent = name('G')
    el('out').innerHTML = lines.map((line) => chordLine(line, name)).join('\n')
  }
  el('up').addEventListener('click', () => { shift += 1; draw() })
  el('down').addEventListener('click', () => { shift -= 1; draw() })
  draw()
}

// ─── Concert mode and the setlist behind it ──────────────────────────────────

const BREAK_MINUTES = 15
let playing = SONGS[0]
let running = [...SONGS] // the songs in setlist order

const screens = [...document.querySelectorAll('.screen')]
for (const screen of screens) {
  screen.innerHTML = '<header></header><div class="song"></div>'
    + '<footer><button type="button">Previous</button><p></p><button type="button">Next</button></footer>'
  const [previous, next] = screen.querySelectorAll('button')
  previous.addEventListener('click', () => play(-1))
  next.addEventListener('click', () => play(1))
}

function play(step) {
  playing = running[running.indexOf(playing) + step] ?? running[0]
  drawScreens()
}

function drawScreens() {
  const at = running.indexOf(playing)
  const next = running[at + 1]
  for (const screen of screens) {
    screen.querySelector('header').innerHTML = `<span>${at + 1}/${running.length}</span><strong>${playing.title}</strong>`
      + (screen.classList.contains('wide') ? `<small>${playing.artist}</small>` : '')
    screen.querySelector('.song').innerHTML = playing.parts
      .map(([name, ...lines]) => `<section><em>${name}</em><pre>${lines.map((line) => chordLine(line)).join('\n')}</pre></section>`).join('')
    screen.querySelector('footer p').innerHTML = next ? `next <strong>${next.title}</strong>, key ${next.key}` : 'last song'
    const [back, forward] = screen.querySelectorAll('button')
    back.disabled = at === 0
    // Not disabled, so that keyboard focus stays on the button.
    forward.textContent = next ? 'Next' : 'Start again'
  }
}

{
  const list = el('set')
  const rows = new Map()
  const addRow = (song) => {
    const row = document.createElement('li')
    row.innerHTML = song
      ? `<button type="button" aria-label="Move ${song.title}"></button><span class="no"></span><div><strong>${song.title}</strong><small>${song.artist}, ${time(song.seconds)}</small></div><span class="tag">${song.key}</span>`
      : `<button type="button" aria-label="Move the break"></button><span class="no"></span><div><strong>Break, ${BREAK_MINUTES} min</strong><small></small></div>`
    if (!song) row.className = 'break'
    rows.set(row, song)
    list.append(row)
    const handle = row.querySelector('button')
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      row.classList.add('held')
      const move = ({ clientY }) => {
        const middle = (other) => { const box = other.getBoundingClientRect(); return box.top + box.height / 2 }
        while (row.nextElementSibling && clientY > middle(row.nextElementSibling)) shiftRow(row, 1)
        while (row.previousElementSibling && clientY < middle(row.previousElementSibling)) shiftRow(row, -1)
      }
      const drop = () => {
        row.classList.remove('held')
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', drop)
        window.removeEventListener('pointercancel', drop)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', drop)
      window.addEventListener('pointercancel', drop)
    })
    handle.addEventListener('keydown', (event) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
      if (!by) return
      event.preventDefault()
      shiftRow(row, by)
    })
  }
  // Moves the neighbour, not the row itself, so that the row keeps its focus and its pointer.
  const shiftRow = (row, by) => {
    if (by > 0) { if (row.nextElementSibling) row.before(row.nextElementSibling) }
    else if (row.previousElementSibling) row.after(row.previousElementSibling)
    update()
  }
  const update = () => {
    const order = [...list.children]
    running = order.map((row) => rows.get(row)).filter(Boolean)
    const breakAt = order.findIndex((row) => !rows.get(row))
    const length = (part) => part.reduce((sum, row) => sum + (rows.get(row)?.seconds ?? 0), 0)
    const before = order.slice(0, breakAt)
    const after = order.slice(breakAt + 1)
    order.filter((row) => rows.get(row)).forEach((row, i) => { row.querySelector('.no').textContent = i + 1 })
    order[breakAt].querySelector('small').textContent = `${time(length(before))} before, ${time(length(after))} after`
    const sets = before.length && after.length ? '2 sets' : '1 set'
    el('total').textContent = `${running.length} songs, ${sets}, ${time(length(order))} and a ${BREAK_MINUTES} minute break`
    drawScreens()
  }
  addRow(SONGS[0]); addRow(SONGS[1]); addRow(null); addRow(SONGS[2]); addRow(SONGS[3])
  update()
}

// ─── A gig ───────────────────────────────────────────────────────────────────

{
  const saturday = new Date()
  saturday.setDate(saturday.getDate() + 7 + wrap(6 - saturday.getDay(), 7))
  el('when').textContent = saturday.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

  const people = [['Ida', 'Yes'], ['Jonas', 'Maybe'], ['Sam', 'Yes'], ['You', '']]
  const you = people[3]
  const buttons = [...el('answers').children]
  const draw = () => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.textContent === you[1]))
    const count = (answer) => people.filter((person) => person[1] === answer).length
    el('count').textContent = `${count('Yes')} yes, ${count('Maybe')} maybe, ${count('No')} no${you[1] ? '' : ', 1 not answered'}`
    el('people').innerHTML = people.map(([name, answer]) => `<li class="${answer}">${name}: ${answer ? answer.toLowerCase() : 'no answer'}</li>`).join('')
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      you[1] = you[1] === button.textContent ? '' : button.textContent
      draw()
    })
  }
  draw()
}

// ─── A stage plot ────────────────────────────────────────────────────────────

{
  const NAMES = { drums: 'Drums', 'guitar-amp': 'Guitar amp', 'bass-amp': 'Bass amp', guitar: 'Guitar', bass: 'Bass', vocals: 'Vocals', monitor: 'Monitor', keys: 'Keys', violin: 'Violin', trumpet: 'Trumpet' }
  const START = [['drums', 50, 20], ['guitar-amp', 17, 27], ['bass-amp', 83, 27], ['guitar', 25, 48], ['bass', 75, 48], ['vocals', 50, 50], ['vocals', 63, 48], ['monitor', 50, 72], ['monitor', 66, 70]]
  const MOST = 16
  const AUDIENCE_BAR = 26
  const stage = el('stage')
  const adders = []

  const place = (item, x, y) => {
    const { width, height } = stage.getBoundingClientRect()
    const half = item.offsetWidth / 2 + 4 // the badge sticks out a little
    const clamp = (value, low, high) => Math.min(Math.max(value, low), high)
    item.style.left = `${clamp(x, half, width - half) / width * 100}%`
    item.style.top = `${clamp(y, half, height - AUDIENCE_BAR - half) / height * 100}%`
  }
  const number = () => {
    let input = 0
    let output = 0
    const items = stage.querySelectorAll('button')
    for (const item of items) {
      const isOutput = item.dataset.kind === 'monitor'
      const channel = isOutput ? ++output : ++input
      const badge = item.querySelector('i')
      badge.textContent = channel
      badge.className = isOutput ? 'out' : ''
      item.setAttribute('aria-label', `${NAMES[item.dataset.kind]}, ${isOutput ? 'monitor mix' : 'channel'} ${channel}`)
    }
    for (const button of adders) button.disabled = items.length >= MOST
  }
  const add = (kind, left, top) => {
    const item = document.createElement('button')
    item.type = 'button'
    item.dataset.kind = kind
    item.innerHTML = `<img src="img/stage/${kind}.svg" alt="" draggable="false"><i></i>`
    stage.append(item)
    const { width, height } = stage.getBoundingClientRect()
    place(item, left / 100 * width, top / 100 * height)

    item.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      const box = item.getBoundingClientRect()
      const grabX = event.clientX - (box.left + box.width / 2)
      const grabY = event.clientY - (box.top + box.height / 2)
      item.classList.add('held')
      item.setPointerCapture(event.pointerId)
      const move = ({ clientX, clientY }) => {
        const area = stage.getBoundingClientRect()
        place(item, clientX - grabX - area.left, clientY - grabY - area.top)
      }
      item.addEventListener('pointermove', move)
      item.addEventListener('lostpointercapture', () => {
        item.classList.remove('held')
        item.removeEventListener('pointermove', move)
      }, { once: true })
    })
    item.addEventListener('keydown', (event) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!by) return
      event.preventDefault()
      const area = stage.getBoundingClientRect()
      const box = item.getBoundingClientRect()
      place(item, box.left + box.width / 2 - area.left + by[0] * 12, box.top + box.height / 2 - area.top + by[1] * 12)
    })
  }
  const reset = () => {
    stage.querySelectorAll('button').forEach((item) => item.remove())
    for (const item of START) add(...item)
    number()
  }

  for (const kind of ['keys', 'violin', 'trumpet']) {
    const button = document.createElement('button')
    button.type = 'button'
    button.innerHTML = `<img src="img/stage/${kind}.svg" alt="">${NAMES[kind]}`
    button.addEventListener('click', () => {
      // Along the back left, each one a little further on.
      add(kind, 32 + (stage.querySelectorAll('button').length % 5) * 4, 20)
      number()
    })
    adders.push(button)
    el('add-items').append(button)
  }
  const resetButton = document.createElement('button')
  resetButton.type = 'button'
  resetButton.className = 'reset'
  resetButton.textContent = 'Start over'
  resetButton.addEventListener('click', reset)
  el('add-items').append(resetButton)
  reset()
}

// ─── Setup commands ──────────────────────────────────────────────────────────

el('copy').addEventListener('click', async () => {
  let said = 'Copied'
  try { await navigator.clipboard.writeText(el('cmd').textContent) } catch { said = 'Select and copy' }
  el('copy').textContent = said
  setTimeout(() => { el('copy').textContent = 'Copy' }, 2000)
})
