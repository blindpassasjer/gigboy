// The tools section: a tuner, a chord finder, a metronome and a recorder that work on the page.
// They are small versions of the ones in the app. No sound leaves the browser.
// el(), time(), wrap(), SHARPS come from site.js.

// ─── Sound ───────────────────────────────────────────────────────────────────

let audio = null

/** Call from a press: browsers only let a page make sound after one. */
function sound() {
  audio ??= new AudioContext()
  if (audio.state !== 'running') void audio.resume()
  return audio
}

/** On iPhones, 'playback' is heard with the silent switch on, and recording needs its own mode. */
function audioMode(type) {
  if ('audioSession' in navigator) navigator.audioSession.type = type
}

const frequencyOf = (midi) => 440 * 2 ** ((midi - 69) / 12)
const noteName = (midi) => SHARPS[wrap(midi, 12)]

/** A plucked string (Karplus-Strong): a burst of noise going round a loop as long as one wave. */
function pluck(frequency, seconds, rate) {
  const out = new Float32Array(Math.floor(seconds * rate))
  const period = rate / frequency - 0.5 // averaging two samples adds half a sample of delay
  const whole = Math.floor(period)
  const part = period - whole
  const decay = 0.5 ** (1 / (frequency * 0.7)) // fades by half every 0.7 seconds
  const at = (i) => (i < 0 ? 0 : out[i])
  for (let i = 0; i < out.length; i += 1) {
    if (i <= whole + 1) {
      out[i] = Math.random() * 2 - 1
    } else {
      const now = at(i - whole) * (1 - part) + at(i - whole - 1) * part
      const before = at(i - whole - 1) * (1 - part) + at(i - whole - 2) * part
      out[i] = decay * (now + before) / 2
    }
  }
  const fade = Math.min(out.length, Math.floor(rate * 0.05))
  for (let i = 0; i < fade; i += 1) out[out.length - 1 - i] *= i / fade
  return out
}

function playString(midi, delay = 0) {
  const context = sound()
  const samples = pluck(frequencyOf(midi), 2, context.sampleRate)
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.copyToChannel(samples, 0)
  const source = context.createBufferSource()
  const volume = context.createGain()
  volume.gain.value = 0.35
  source.buffer = buffer
  source.connect(volume).connect(context.destination)
  source.start(context.currentTime + delay)
}

/** Only one tool uses the microphone or plays at a time. Each one that runs says how to stop it. */
const busy = new Map()
function takeOver(name, stop) {
  for (const [other, stopOther] of [...busy]) if (other !== name) stopOther()
  busy.set(name, stop)
}
const letGo = (name) => busy.delete(name)
const NO_MICROPHONE = "Your browser didn't allow the microphone"

// ─── Tuner ───────────────────────────────────────────────────────────────────

{
  const STRINGS = [40, 45, 50, 55, 59, 64]
  const IN_TUNE = 5 // cents
  const [left, right] = el('tuner').querySelectorAll('.pegs')
  const lines = el('tuner').querySelector('.head g')
  const pegs = STRINGS.map((midi, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = noteName(midi)
    button.setAttribute('aria-label', `Play string ${6 - i}, ${noteName(midi)}`)
    button.addEventListener('click', () => {
      if (!stream) audioMode('playback')
      playString(midi)
      quietUntil = performance.now() + 2100 // don't tune to our own note
      show(i, 0, false)
      el('pitch').textContent = noteName(midi) + (Math.floor(midi / 12) - 1)
      el('advice').textContent = `${frequencyOf(midi).toFixed(1)} Hz`
    })
    return button
  })
  // As on a real headstock, the lowest string's peg is the one nearest the neck.
  left.append(pegs[2], pegs[1], pegs[0])
  right.append(pegs[3], pegs[4], pegs[5])
  lines.innerHTML = STRINGS.map((_, i) => {
    const y = 28 + (i < 3 ? 2 - i : i - 3) * 38
    return `<line x1="${i < 3 ? 13 : 63}" y1="${y}" x2="${25 + i * 5.2}" y2="146"/>`
  }).join('')

  let stream = null
  let quietUntil = 0
  let frame = 0
  let readings = []
  let lastHeard = 0
  let asking = false

  function show(string, cents, tuned) {
    pegs.forEach((peg, i) => { peg.className = i !== string ? '' : tuned ? 'tuned' : 'on' })
    ;[...lines.children].forEach((line, i) => line.setAttribute('class', i === string ? 'on' : ''))
    el('needle').className = string === null ? 'off' : ''
    el('needle').style.left = `${50 + Math.max(-50, Math.min(50, cents)) * 0.96}%`
  }

  /** The pitch of the sound as a frequency, or null when there is no clear one. */
  function detect(samples, rate) {
    const size = samples.length
    let power = 0
    for (const sample of samples) power += sample * sample
    if (Math.sqrt(power / size) < 0.008) return null
    const most = Math.min(size >> 1, Math.ceil(rate / 60))
    const match = new Float32Array(most + 1)
    for (let lag = 0; lag <= most; lag += 1) {
      let sum = 0
      let energy = 0
      for (let i = 0; i + lag < size; i += 1) {
        sum += samples[i] * samples[i + lag]
        energy += samples[i] ** 2 + samples[i + lag] ** 2
      }
      match[lag] = 2 * sum / (energy || 1) // 1 when the sound repeats itself after this lag
    }
    let lag = 1
    while (lag < most && match[lag] > 0) lag += 1
    let best = 0
    for (let i = lag; i < most; i += 1) best = Math.max(best, match[i])
    if (best < 0.85) return null
    // The first peak that is nearly as good as the best: later ones are octaves below.
    while (lag < most && !(match[lag] > best * 0.93 && match[lag] >= match[lag + 1])) lag += 1
    const [a, b, c] = [match[lag - 1], match[lag], match[lag + 1] ?? 0]
    const bend = a - 2 * b + c
    return rate / (lag + (bend ? (a - c) / (2 * bend) : 0))
  }

  const stop = () => {
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    letGo('tuner')
    el('listen').textContent = 'Tune with your microphone'
    el('listen').classList.remove('on')
    el('pitch').textContent = 'Tap a string'
    el('advice').textContent = 'to hear how it should sound'
    show(null, 0, false)
  }

  const start = async () => {
    takeOver('tuner', stop)
    const context = sound()
    asking = true
    try {
      audioMode('play-and-record')
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch {
      stop()
      el('pitch').textContent = NO_MICROPHONE
      el('advice').textContent = 'You can still tap a string to hear it'
      return
    } finally {
      asking = false
    }
    if (!busy.has('tuner')) { stop(); return } // another tool started meanwhile
    await context.resume()
    const analyser = context.createAnalyser()
    analyser.fftSize = 4096
    context.createMediaStreamSource(stream).connect(analyser)
    const raw = new Float32Array(analyser.fftSize)
    const halved = new Float32Array(raw.length / 2)
    readings = []
    el('listen').textContent = 'Stop the tuner'
    el('listen').classList.add('on')
    el('pitch').textContent = 'Listening'
    el('advice').textContent = 'Play one string'
    show(null, 0, false)

    let lastLook = 0
    const look = (now) => {
      frame = requestAnimationFrame(look)
      if (now - lastLook < 60 || now < quietUntil) return
      lastLook = now
      analyser.getFloatTimeDomainData(raw)
      for (let i = 0; i < halved.length; i += 1) halved[i] = (raw[2 * i] + raw[2 * i + 1]) / 2
      const frequency = detect(halved, context.sampleRate / 2)
      if (!frequency) {
        if (now - lastHeard > 1500) readings = []
        return
      }
      const heard = 69 + 12 * Math.log2(frequency / 440)
      if (readings.length && Math.abs(heard - readings[readings.length - 1]) > 1) readings = []
      lastHeard = now
      readings = [...readings, heard].slice(-5)
      if (readings.length < 3) return
      const pitch = [...readings].sort((a, b) => a - b)[readings.length >> 1]
      const string = STRINGS.reduce((near, midi, i) => (Math.abs(midi - pitch) < Math.abs(STRINGS[near] - pitch) ? i : near), 0)
      const cents = Math.round((pitch - STRINGS[string]) * 100)
      const tuned = Math.abs(cents) <= IN_TUNE
      show(string, cents, tuned)
      el('pitch').textContent = tuned ? `${noteName(STRINGS[string])} is in tune` : cents < 0 ? 'Tune up' : 'Tune down'
      el('advice').textContent = `${cents > 0 ? '+' : ''}${cents} cents, ${frequency.toFixed(1)} Hz`
    }
    frame = requestAnimationFrame(look)
  }

  el('listen').addEventListener('click', () => { if (stream) stop(); else if (!asking) void start() })
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) stop() })
  show(null, 0, false)
}

// ─── Chord finder ────────────────────────────────────────────────────────────

{
  const OPEN = [40, 45, 50, 55, 59, 64]
  const KINDS = [
    ['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]],
    ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['7sus4', [0, 5, 7, 10]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]],
    ['add9', [0, 2, 4, 7]], ['m(add9)', [0, 2, 3, 7]], ['9', [0, 2, 4, 7, 10]], ['dim', [0, 3, 6]], ['m7b5', [0, 3, 6, 10]],
    ['dim7', [0, 3, 6, 9]], ['aug', [0, 4, 8]], ['5', [0, 7]],
    // The fifth is often left out on a guitar.
    ['7', [0, 4, 10]], ['maj7', [0, 4, 11]], ['m7', [0, 3, 10]],
  ]
  const frets = [null, 3, 2, 0, 1, 0] // C, from the low E string. null is a muted string.
  const cells = []

  const nameOf = (notes) => {
    if (!notes.length) return ''
    const bass = wrap(notes[0], 12)
    const heard = [...new Set(notes.map((midi) => wrap(midi, 12)))]
    if (heard.length === 1) return SHARPS[bass]
    // The bass note is the most likely root.
    for (const root of [bass, ...heard.filter((note) => note !== bass)]) {
      const steps = heard.map((note) => wrap(note - root, 12))
      const kind = KINDS.find(([, wanted]) => wanted.length === steps.length && wanted.every((step) => steps.includes(step)))
      if (kind) return SHARPS[root] + kind[0] + (root === bass ? '' : `/${SHARPS[bass]}`)
    }
    return '?'
  }
  const played = () => frets.flatMap((fret, string) => (fret === null ? [] : [OPEN[string] + fret]))

  const draw = () => {
    const notes = played()
    el('chord').textContent = nameOf(notes) || 'Silence'
    el('notes').textContent = [...new Set(notes.map(noteName))].join(' ')
    for (const { button, string, fret } of cells) {
      const on = frets[string] === fret
      button.classList.toggle('on', on)
      if (fret === 0) {
        button.textContent = frets[string] === null ? '×' : on ? '○' : ''
        button.setAttribute('aria-label', `String ${6 - string}: ${frets[string] === null ? 'muted' : on ? 'open' : `fret ${frets[string]}`}`)
      } else {
        button.dataset.note = on ? noteName(OPEN[string] + fret) : ''
        button.setAttribute('aria-pressed', String(on))
      }
    }
    el('strum').disabled = notes.length === 0
  }

  for (let fret = 0; fret <= 5; fret += 1) {
    const label = document.createElement('span')
    label.textContent = fret || ''
    el('neck').append(label)
    OPEN.forEach((_, string) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = fret === 0 ? 'top-row' : string === 0 ? 'first' : string === 5 ? 'last' : ''
      if (fret) button.setAttribute('aria-label', `String ${6 - string}, fret ${fret}`)
      button.addEventListener('click', () => {
        // Above the neck: open or muted. On it: press the string there, or let go again.
        if (fret === 0) frets[string] = frets[string] === 0 ? null : 0
        else frets[string] = frets[string] === fret ? 0 : fret
        draw()
      })
      cells.push({ button, string, fret })
      el('neck').append(button)
    })
  }
  el('neck').append(document.createElement('span'), ...OPEN.map((midi) => {
    const label = document.createElement('span')
    label.textContent = noteName(midi)
    return label
  }))
  el('strum').addEventListener('click', () => {
    audioMode('playback')
    played().forEach((midi, i) => playString(midi, 0.02 + i * 0.045))
  })
  draw()
}

// ─── Metronome ───────────────────────────────────────────────────────────────

{
  const MARKINGS = [[60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [Infinity, 'Prestissimo']]
  const LEVELS = ['silent', 'soft', 'normal', 'accent']
  const accents = [3, 2, 2, 2]
  let bpm = 72
  let taps = []
  let timer = 0
  let frame = 0
  let next = null // the next click to queue: its beat, and its time on the audio clock
  let queued = []

  const pads = accents.map((_, beat) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.innerHTML = '<i></i><i></i><i></i>'
    button.addEventListener('click', () => {
      accents[beat] = accents[beat] === 0 ? 3 : accents[beat] - 1
      drawPad(beat)
    })
    el('pads').append(button)
    return button
  })
  const drawPad = (beat) => {
    ;[...pads[beat].children].forEach((bar, i) => { bar.className = i < accents[beat] ? 'full' : '' })
    pads[beat].setAttribute('aria-label', `Beat ${beat + 1}: ${LEVELS[accents[beat]]}`)
  }
  const setTempo = (value) => {
    bpm = Math.max(40, Math.min(220, Math.round(value)))
    el('bpm').textContent = bpm
    el('marking').textContent = MARKINGS.find(([below]) => bpm < below)[1]
    el('tempo').value = bpm
  }

  const click = (at, level) => {
    if (!level) return
    const osc = audio.createOscillator()
    const volume = audio.createGain()
    const pitch = level === 3 ? 1560 : 1050
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(pitch * 1.5, at)
    osc.frequency.exponentialRampToValueAtTime(pitch, at + 0.012)
    volume.gain.setValueAtTime(0.0001, at)
    volume.gain.exponentialRampToValueAtTime([0, 0.2, 0.42, 0.6][level], at + 0.002)
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.08)
    osc.connect(volume).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.1)
  }
  // Clicks are queued a little ahead on the audio clock, so they stay steady when the page is busy.
  const queue = () => {
    if (next.at < audio.currentTime - 0.2) next.at = audio.currentTime + 0.05 // the page was asleep
    while (next.at < audio.currentTime + 0.15) {
      click(next.at, accents[next.beat])
      queued.push({ ...next })
      next = { beat: (next.beat + 1) % accents.length, at: next.at + 60 / bpm }
    }
  }
  const follow = () => {
    frame = requestAnimationFrame(follow)
    const heard = audio.currentTime - (audio.outputLatency || 0)
    while (queued.length > 1 && queued[1].at <= heard) queued.shift()
    const now = queued[0]
    const lit = now && now.at <= heard && heard - now.at < Math.min(0.35, 45 / bpm)
    pads.forEach((pad, beat) => pad.classList.toggle('lit', Boolean(lit) && beat === now.beat))
  }
  const stop = () => {
    clearInterval(timer)
    cancelAnimationFrame(frame)
    timer = 0
    letGo('metronome')
    pads.forEach((pad) => pad.classList.remove('lit'))
    el('beat').classList.remove('on')
    el('beat').setAttribute('aria-label', 'Start the metronome')
  }
  el('beat').addEventListener('click', () => {
    if (timer) { stop(); return }
    takeOver('metronome', stop)
    audioMode('playback')
    sound()
    next = { beat: 0, at: audio.currentTime + 0.08 }
    queued = []
    timer = setInterval(queue, 25)
    frame = requestAnimationFrame(follow)
    el('beat').classList.add('on')
    el('beat').setAttribute('aria-label', 'Stop the metronome')
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) stop() })
  el('tempo').addEventListener('input', () => setTempo(Number(el('tempo').value)))
  el('tap').addEventListener('click', () => {
    const now = performance.now()
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = []
    taps = [...taps, now].slice(-5)
    if (taps.length > 1) setTempo(60000 * (taps.length - 1) / (now - taps[0]))
  })
  accents.forEach((_, beat) => drawPad(beat))
  setTempo(bpm)
}

// ─── Recorder ────────────────────────────────────────────────────────────────

{
  const LONGEST = 30 // seconds
  const BARS = 56
  const player = new Audio()
  player.preservesPitch = true
  const bars = Array.from({ length: BARS }, () => document.createElement('i'))
  el('wave').append(...bars)
  let seconds = 0
  let loop = null // [from, to] in seconds
  let recorder = null
  let asking = false
  let takes = 0
  let frame = 0

  /** Players can't jump around in what a browser has just recorded, so takes are kept as WAV. */
  const toWav = (samples, rate) => {
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
    const text = (at, value) => [...value].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)))
    text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ')
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
    text(36, 'data'); view.setUint32(40, samples.length * 2, true)
    samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true))
    return new Blob([view], { type: 'audio/wav' })
  }

  const draw = () => {
    const at = player.currentTime
    bars.forEach((bar, i) => {
      const moment = (i + 0.5) / BARS * seconds
      bar.className = `${moment < at ? 'played' : ''} ${loop && moment >= loop[0] && moment <= loop[1] ? 'loop' : ''}`
    })
    el('wave').classList.toggle('looping', Boolean(loop))
    el('wave').setAttribute('aria-valuemax', seconds.toFixed(1))
    el('wave').setAttribute('aria-valuenow', at.toFixed(1))
    el('wave').setAttribute('aria-valuetext', `${time(Math.floor(at))} of ${time(Math.round(seconds))}`)
    el('clock').textContent = `${time(Math.floor(at))} / ${time(Math.round(seconds))}`
    el('loop-says').textContent = loop
      ? `Looping ${(loop[1] - loop[0]).toFixed(1)} seconds. Tap the sound to stop looping.`
      : 'Drag across the sound to loop a part.'
  }

  const load = (samples, rate, name) => {
    let loudest = 0.01
    const step = samples.length / BARS
    const peaks = bars.map((_, i) => {
      let peak = 0
      for (let j = Math.floor(i * step); j < (i + 1) * step && j < samples.length; j += 1) peak = Math.max(peak, Math.abs(samples[j]))
      loudest = Math.max(loudest, peak)
      return peak
    })
    bars.forEach((bar, i) => { bar.style.height = `${peaks[i] / loudest * 88}%` })
    if (player.src) URL.revokeObjectURL(player.src)
    const speed = player.playbackRate
    player.src = URL.createObjectURL(toWav(samples, rate))
    player.defaultPlaybackRate = speed
    player.playbackRate = speed
    seconds = samples.length / rate
    loop = null
    el('take').textContent = name
    draw()
  }

  const pause = () => {
    player.pause()
    cancelAnimationFrame(frame)
    letGo('take')
    el('listen-back').classList.remove('on')
    el('listen-back').setAttribute('aria-label', 'Play the take')
    draw()
  }
  const follow = () => {
    frame = requestAnimationFrame(follow)
    if (loop && (player.currentTime >= loop[1] || player.currentTime < loop[0] - 0.1)) player.currentTime = loop[0]
    draw()
  }
  const play = () => {
    takeOver('take', pause)
    audioMode('playback')
    if (loop) player.currentTime = loop[0]
    player.play().catch(pause)
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(follow)
    el('listen-back').classList.add('on')
    el('listen-back').setAttribute('aria-label', 'Pause the take')
  }
  player.addEventListener('ended', () => {
    // A loop can reach the very end of the take.
    if (loop) play()
    else { pause(); player.currentTime = 0; draw() }
  })
  player.addEventListener('seeked', draw)
  el('listen-back').addEventListener('click', () => { if (player.paused) play(); else pause() })

  for (const speed of [50, 75, 90, 100]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = `${speed}%`
    button.setAttribute('aria-pressed', String(speed === 100))
    button.addEventListener('click', () => {
      player.defaultPlaybackRate = speed / 100
      player.playbackRate = speed / 100
      for (const other of el('speeds').children) other.setAttribute('aria-pressed', String(other === button))
    })
    el('speeds').append(button)
  }

  el('wave').addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const wave = el('wave')
    const moment = ({ clientX }) => {
      const box = wave.getBoundingClientRect()
      return Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * seconds
    }
    const from = moment(event)
    const startX = event.clientX
    let dragged = false
    wave.setPointerCapture(event.pointerId)
    const move = (now) => {
      if (Math.abs(now.clientX - startX) > 8) dragged = true
      if (!dragged) return
      const to = moment(now)
      // Shorter loops than this only stutter.
      loop = Math.abs(to - from) < 0.3 ? null : [Math.min(from, to), Math.max(from, to)]
      draw()
    }
    const drop = (now) => {
      wave.removeEventListener('pointermove', move)
      wave.removeEventListener('pointerup', drop)
      wave.removeEventListener('pointercancel', drop)
      if (now.type === 'pointercancel') return // the page is scrolling
      if (!dragged) { loop = null; player.currentTime = from }
      else if (loop) player.currentTime = loop[0]
      draw()
    }
    wave.addEventListener('pointermove', move)
    wave.addEventListener('pointerup', drop)
    wave.addEventListener('pointercancel', drop)
  })
  el('wave').addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    loop = null
    player.currentTime = Math.max(0, Math.min(seconds, player.currentTime + by))
    draw()
  })

  const finish = () => { if (recorder?.state === 'recording') recorder.stop() }
  const record = async () => {
    takeOver('recorder', finish)
    const context = sound()
    let stream
    asking = true
    try {
      audioMode('play-and-record')
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      recorder = new MediaRecorder(stream)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      letGo('recorder')
      el('rec-says').textContent = `${NO_MICROPHONE}. You can still try the sample take.`
      return
    } finally {
      asking = false
    }
    const parts = []
    const started = performance.now()
    const tick = setInterval(() => {
      const gone = (performance.now() - started) / 1000
      el('rec-says').textContent = `Recording, ${time(Math.floor(gone))} of ${time(LONGEST)}`
      if (gone >= LONGEST) finish()
    }, 200)
    recorder.addEventListener('dataavailable', (event) => parts.push(event.data))
    recorder.addEventListener('stop', async () => {
      clearInterval(tick)
      stream.getTracks().forEach((track) => track.stop())
      letGo('recorder')
      audioMode('playback')
      el('record').classList.remove('on')
      el('record').setAttribute('aria-label', 'Record')
      try {
        const buffer = await context.decodeAudioData(await new Blob(parts, { type: recorder.mimeType }).arrayBuffer())
        takes += 1
        load(buffer.getChannelData(0), buffer.sampleRate, `Take ${takes}`)
        el('rec-says').textContent = 'Saved. Tap to record another'
      } catch {
        el('rec-says').textContent = "That take didn't work. Tap to try again"
      }
    })
    recorder.start()
    el('rec-says').textContent = 'Recording'
    el('record').classList.add('on')
    el('record').setAttribute('aria-label', 'Stop recording')
    if (!busy.has('recorder')) finish() // another tool started meanwhile
  }
  el('record').addEventListener('click', () => {
    if (recorder?.state === 'recording') finish()
    else if (!asking) void record()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish() })

  // Something to play before anyone records: Amazing Grace's opening chords, picked one string at a time.
  {
    const RATE = 22050
    const STEP = 0.28
    const chords = [[43, 59, 62, 67, 62, 59], [43, 59, 65, 67, 65, 59], [48, 60, 64, 67, 64, 60], [43, 59, 62, 67, 62, 59]]
    const notes = chords.flat()
    const samples = new Float32Array(Math.floor((notes.length * STEP + 1.2) * RATE))
    notes.forEach((midi, i) => {
      const from = Math.floor(i * STEP * RATE)
      pluck(frequencyOf(midi), 1.4, RATE).forEach((sample, j) => { if (from + j < samples.length) samples[from + j] += sample * 0.25 })
    })
    load(samples, RATE, 'Sample take')
  }
}
