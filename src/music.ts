import { getAudioContext } from './audio'
import { MUSIC_KEY } from './config'

// Procedural chiptune background music. Every track is an original loop written below
// as note patterns and synthesized with WebAudio oscillators, so there are no asset files.

export type TrackName = 'title' | 'battle' | 'boss' | 'shop'

interface Track {
  readonly bpm: number
  // One chord per bar. The first note is the bass root.
  readonly chords: readonly string[]
  // 16 steps per bar. Digits index into the chord; indexes past its end go up an octave.
  readonly arp: string
  // 16 steps per bar. 'x' plays the root an octave down, 'o' plays the root.
  readonly bass: string
  readonly kick: string
  readonly snare: string
  readonly hat: string
  // One string per bar, 8 tokens (eighth notes): a note name, '-' to hold, '.' to rest.
  readonly lead: readonly string[]
  readonly arpWave: OscillatorType
  readonly bassWave: OscillatorType
  readonly leadWave: OscillatorType
}

const REST = '. . . . . . . .'

const TRACKS: Record<TrackName, Track> = {
  title: {
    bpm: 92,
    chords: ['A3 C4 E4 B4', 'F3 A3 C4 E4', 'C4 E4 G4 B4', 'G3 B3 D4 A4'],
    arp: '0.1.2.3.4.3.2.1.',
    bass: 'x.......x.......',
    kick: '................',
    snare: '................',
    hat: '....x.......x...',
    lead: [
      'E5 - - - D5 - C5 -',
      'A4 - - - - - . .',
      'G4 - C5 - E5 - G5 -',
      'D5 - - - B4 - - -',
      REST,
      REST,
      REST,
      REST,
    ],
    arpWave: 'triangle',
    bassWave: 'triangle',
    leadWave: 'sine',
  },
  battle: {
    bpm: 128,
    chords: ['E3 G3 B3', 'C3 E3 G3', 'D3 F#3 A3', 'B2 D#3 F#3'],
    arp: '0120120120120123',
    bass: 'x.x.x.x.x.x.o.x.',
    kick: 'x.......x.......',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    lead: [
      'B4 - E5 - G5 - F#5 E5',
      'G5 - - - E5 - C5 -',
      'D5 - F#5 - A5 - G5 F#5',
      'D#5 - - - B4 - - -',
      'E5 - - B4 E5 - G5 -',
      'A5 - G5 - E5 - - -',
      'F#5 - A5 - D6 - - -',
      'B5 - A5 - F#5 - D#5 -',
    ],
    arpWave: 'square',
    bassWave: 'sawtooth',
    leadWave: 'square',
  },
  boss: {
    bpm: 146,
    chords: ['D3 F3 A3', 'D#3 G3 A#3', 'A#2 D3 F3', 'A2 C#3 E3'],
    arp: '0102010201020103',
    bass: 'xxoxxxoxxxoxxxox',
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    lead: [
      'A5 - - - D6 - C6 A5',
      'A#5 - - - G5 - - -',
      'F5 - A#5 - D6 - F6 -',
      'E6 - C#6 - A5 - - -',
      REST,
      REST,
      REST,
      REST,
    ],
    arpWave: 'square',
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
  },
  shop: {
    bpm: 100,
    chords: ['F3 A3 C4 E4', 'D3 F3 A3 C4', 'G3 A#3 D4 F4', 'C3 E3 G3 A#3'],
    arp: '0.2.1.3.2.0.3.1.',
    bass: 'x.....x.x.......',
    kick: 'x.......x.......',
    snare: '................',
    hat: '..x...x...x...x.',
    lead: ['C5 - A4 - C5 - E5 -', 'D5 - - - A4 - - -', 'A#4 - D5 - F5 - E5 D5', 'E5 - - - C5 - - -'],
    arpWave: 'triangle',
    bassWave: 'triangle',
    leadWave: 'triangle',
  },
}

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const toMidi = (name: string): number => {
  const match = /^([A-G])(#?)(-?\d)$/.exec(name)
  if (!match) throw new Error(`Bad note ${name}`)
  return 12 * (Number(match[3]) + 1) + NOTE_INDEX[match[1]] + (match[2] ? 1 : 0)
}

const toHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

interface LeadNote {
  readonly midi: number
  readonly eighths: number
}

// Parse each lead bar into 8 slots: a note with its length in eighths, or null.
const parseLead = (bars: readonly string[]): (LeadNote | null)[][] =>
  bars.map((bar) => {
    const tokens = bar.split(/\s+/)
    if (tokens.length !== 8) throw new Error(`Lead bar needs 8 tokens: ${bar}`)
    return tokens.map((token, i) => {
      if (token === '-' || token === '.') return null
      let eighths = 1
      while (tokens[i + eighths] === '-') eighths++
      return { midi: toMidi(token), eighths }
    })
  })

const STEPS_PER_BAR = 16
const LOOKAHEAD_SEC = 0.12
const SCHEDULE_MS = 25
const MASTER_VOLUME = 0.5
const MAX_TEMPO_BOOST = 1.25
const TEMPO_PER_ENRAGE = 0.04
const OPEN_CUTOFF_HZ = 18000
const SLOWMO_CUTOFF_HZ = 700

const VOLUME = { arp: 0.03, bass: 0.06, lead: 0.045, kick: 0.3, snare: 0.08, hat: 0.03 }

const loadEnabled = (): boolean => {
  try {
    return localStorage.getItem(MUSIC_KEY) !== 'off'
  } catch {
    return true
  }
}

const saveEnabled = (enabled: boolean): void => {
  try {
    localStorage.setItem(MUSIC_KEY, enabled ? 'on' : 'off')
  } catch {
    // Storage can be blocked. The setting just won't persist.
  }
}

interface Graph {
  readonly audio: AudioContext
  readonly master: GainNode
  readonly filter: BiquadFilterNode
  readonly noise: AudioBuffer
}

export class Music {
  enabled = loadEnabled()
  private graph: Graph | null = null
  private track: TrackName | null = null
  private parsedLead: (LeadNote | null)[][] = []
  private step = 0
  private nextTime = 0
  private timer: number | null = null
  private tempo = 1
  private cutoff = OPEN_CUTOFF_HZ

  // Build the audio graph. Call from a user gesture so the browser allows playback.
  unlock(): void {
    if (this.graph) return
    const audio = getAudioContext()
    if (!audio) return
    const master = audio.createGain()
    master.gain.value = this.enabled ? MASTER_VOLUME : 0
    const filter = audio.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = this.cutoff
    master.connect(filter).connect(audio.destination)
    const noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.graph = { audio, master, filter, noise }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void audio.suspend().catch(() => undefined)
      else void audio.resume().catch(() => undefined)
    })
    this.restart()
  }

  toggle(): void {
    this.enabled = !this.enabled
    saveEnabled(this.enabled)
    if (this.graph) {
      const { audio, master } = this.graph
      master.gain.setTargetAtTime(this.enabled ? MASTER_VOLUME : 0, audio.currentTime, 0.05)
    }
    this.restart()
  }

  play(track: TrackName | null): void {
    if (track === this.track) return
    this.track = track
    this.parsedLead = track ? parseLead(TRACKS[track].lead) : []
    this.restart()
  }

  // Speed up as the enemy enrages.
  setIntensity(enrage: number): void {
    this.tempo = Math.min(MAX_TEMPO_BOOST, 1 + enrage * TEMPO_PER_ENRAGE)
  }

  // Muffle the music while the kill-shot slow motion runs. timeScale is 1 at normal speed.
  setTimeScale(timeScale: number): void {
    const t = Math.max(0, Math.min(1, (timeScale - 0.3) / 0.7))
    const cutoff = SLOWMO_CUTOFF_HZ * (OPEN_CUTOFF_HZ / SLOWMO_CUTOFF_HZ) ** t
    if (Math.abs(cutoff - this.cutoff) < this.cutoff * 0.02) return
    this.cutoff = cutoff
    if (this.graph) this.graph.filter.frequency.setTargetAtTime(cutoff, this.graph.audio.currentTime, 0.05)
  }

  private restart(): void {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    if (!this.graph || !this.track || !this.enabled) return
    this.step = 0
    this.nextTime = this.graph.audio.currentTime + 0.05
    this.timer = window.setInterval(() => this.schedule(), SCHEDULE_MS)
  }

  private schedule(): void {
    if (!this.graph || !this.track) return
    const { audio } = this.graph
    if (audio.state !== 'running') return
    // Skip ahead after a stall rather than playing a burst of late notes.
    if (this.nextTime < audio.currentTime) this.nextTime = audio.currentTime + 0.02
    const track = TRACKS[this.track]
    while (this.nextTime < audio.currentTime + LOOKAHEAD_SEC) {
      const stepSec = 60 / (track.bpm * this.tempo) / 4
      this.playStep(track, this.step, this.nextTime, stepSec)
      this.nextTime += stepSec
      this.step++
    }
  }

  private playStep(track: Track, step: number, time: number, stepSec: number): void {
    const s = step % STEPS_PER_BAR
    const bar = Math.floor(step / STEPS_PER_BAR)
    const chord = track.chords[bar % track.chords.length].split(' ').map(toMidi)

    const arp = track.arp[s]
    if (arp !== '.') {
      const index = Number(arp)
      const midi = chord[index % chord.length] + 12 * Math.floor(index / chord.length) + 12
      this.tone(track.arpWave, midi, time, stepSec * 0.9, VOLUME.arp)
    }

    const bass = track.bass[s]
    if (bass !== '.') {
      const midi = chord[0] - (bass === 'x' ? 12 : 0)
      this.tone(track.bassWave, midi, time, stepSec * 1.6, VOLUME.bass)
    }

    if (s % 2 === 0) {
      const note = this.parsedLead[bar % this.parsedLead.length][s / 2]
      if (note) this.tone(track.leadWave, note.midi, time, stepSec * 2 * note.eighths * 0.95, VOLUME.lead)
    }

    if (track.kick[s] === 'x') this.kick(time)
    if (track.snare[s] === 'x') this.noiseHit(time, 0.12, 'bandpass', 1800, VOLUME.snare)
    if (track.hat[s] === 'x') this.noiseHit(time, 0.03, 'highpass', 7000, VOLUME.hat)
  }

  private tone(wave: OscillatorType, midi: number, time: number, duration: number, volume: number): void {
    if (!this.graph) return
    const { audio, master } = this.graph
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = wave
    osc.frequency.value = toHz(midi)
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(volume, time + 0.008)
    gain.gain.setTargetAtTime(volume * 0.6, time + 0.008, duration * 0.3)
    gain.gain.setTargetAtTime(0, time + duration, 0.02)
    osc.connect(gain).connect(master)
    osc.start(time)
    osc.stop(time + duration + 0.12)
  }

  private kick(time: number): void {
    if (!this.graph) return
    const { audio, master } = this.graph
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(150, time)
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.12)
    gain.gain.setValueAtTime(VOLUME.kick, time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15)
    osc.connect(gain).connect(master)
    osc.start(time)
    osc.stop(time + 0.16)
  }

  private noiseHit(time: number, duration: number, type: BiquadFilterType, hz: number, volume: number): void {
    if (!this.graph) return
    const { audio, master, noise } = this.graph
    const source = audio.createBufferSource()
    source.buffer = noise
    const filter = audio.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    const gain = audio.createGain()
    gain.gain.setValueAtTime(volume, time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    source.connect(filter).connect(gain).connect(master)
    source.start(time, Math.random() * 0.5)
    source.stop(time + duration + 0.01)
  }
}
